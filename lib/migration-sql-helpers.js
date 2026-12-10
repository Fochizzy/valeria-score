// Helpers for tests that read supabase/migrations as text.

const fs = require('fs')
const path = require('path')
const process = require('node:process')
const assert = require('node:assert/strict')

const migrationsDir = path.join(process.cwd(), 'supabase', 'migrations')

function listMigrationNames() {
  return fs
    .readdirSync(migrationsDir)
    .filter((name) => name.endsWith('.sql'))
    .sort()
}

function readMigrationText(name) {
  return fs.readFileSync(path.join(migrationsDir, name), 'utf8')
}

// Executable SQL only: header comments often quote the code they replace.
// None of the migrations these helpers read has `--` inside a string literal.
function stripSqlComments(sql) {
  return sql.replace(/\r\n/g, '\n').replace(/--[^\n]*/g, '')
}

function readMigration(basenamePattern) {
  const matches = listMigrationNames().filter((name) => basenamePattern.test(name))
  assert.equal(
    matches.length,
    1,
    `Expected exactly one migration matching ${basenamePattern}, found ${matches.length}: ${matches.join(', ')}`
  )
  return { name: matches[0], sql: stripSqlComments(readMigrationText(matches[0])) }
}

function latestMigrationMatching(pattern) {
  let latest = null
  for (const name of listMigrationNames()) {
    if (pattern.test(readMigrationText(name))) latest = name
  }
  return latest
}

// The text of one `create ... function` statement, up to its closing `$$;`.
function functionStatement(sql, headerPattern) {
  const match = headerPattern.exec(sql)
  assert.ok(match, `Expected a function header matching ${headerPattern}`)
  const end = sql.indexOf('\n$$;', match.index)
  assert.ok(end > match.index, `Expected ${headerPattern} to end with $$;`)
  return sql.slice(match.index, end + 4)
}

// ---------- Function overloads ----------

const TYPE_ALIASES = {
  int: 'integer',
  int4: 'integer',
  int8: 'bigint',
  bool: 'boolean',
  'timestamp with time zone': 'timestamptz',
  'character varying': 'varchar',
}

function splitTopLevelCommas(text) {
  const parts = []
  let depth = 0
  let current = ''
  for (const ch of text) {
    if (ch === '(') depth += 1
    if (ch === ')') depth -= 1
    if (ch === ',' && depth === 0) {
      parts.push(current)
      current = ''
    } else {
      current += ch
    }
  }
  if (current.trim()) parts.push(current)
  return parts
}

// `p_name text default null` -> `text`; `uuid` -> `uuid`.
function argumentType(argument) {
  let text = argument.replace(/\s+(default|=)\s[\s\S]*$/i, '').trim().toLowerCase()
  text = text.replace(/^(in|out|inout|variadic)\s+/, '')
  const tokens = text.split(/\s+/)
  if (tokens.length > 1 && !/^(double|character|timestamp|time|bit)$/.test(tokens[0])) {
    tokens.shift()
  }
  const type = tokens.join(' ')
  return TYPE_ALIASES[type] ?? type
}

function parenthesizedText(sql, openIndex) {
  let depth = 0
  for (let i = openIndex; i < sql.length; i += 1) {
    if (sql[i] === '(') depth += 1
    if (sql[i] === ')') {
      depth -= 1
      if (depth === 0) return sql.slice(openIndex + 1, i)
    }
  }
  throw new Error(`Unbalanced parentheses at ${openIndex}`)
}

// Replays every `create function` / `drop function` for the public schema in
// filename order. Returns Map(functionName -> Map(signature -> file that last
// defined it)). A signature is the comma-joined argument types.
function liveFunctionOverloads(names = listMigrationNames()) {
  const live = new Map()
  const statement =
    /\b(create\s+(?:or\s+replace\s+)?function|drop\s+function(?:\s+if\s+exists)?)\s+((?:[a-z_]+\.)?"?[a-z_][a-z0-9_]*"?)\s*(\()?/gi

  for (const name of names) {
    const sql = stripSqlComments(readMigrationText(name))
    statement.lastIndex = 0
    let match
    while ((match = statement.exec(sql))) {
      const qualified = match[2].replace(/"/g, '').toLowerCase()
      if (qualified.includes('.') && !qualified.startsWith('public.')) continue
      const functionName = qualified.replace(/^public\./, '')
      const signature = match[3]
        ? splitTopLevelCommas(parenthesizedText(sql, statement.lastIndex - 1))
            .map(argumentType)
            .filter(Boolean)
            .join(',')
        : null

      if (!live.has(functionName)) live.set(functionName, new Map())
      const signatures = live.get(functionName)

      if (/^drop/i.test(match[1])) {
        if (signature === null) signatures.clear()
        else signatures.delete(signature)
      } else {
        signatures.set(signature, name)
      }
    }
  }

  return live
}

// Overloads that an earlier migration created and no later migration either
// redefined or dropped, while a later migration redefined another overload of
// the same function. Those keep whatever behaviour the old body had.
function staleFunctionOverloads(names = listMigrationNames()) {
  const stale = []
  for (const [functionName, signatures] of liveFunctionOverloads(names)) {
    if (signatures.size < 2) continue
    const latestFile = [...signatures.values()].sort().at(-1)
    for (const [signature, file] of signatures) {
      if (file !== latestFile) stale.push({ functionName, signature, file, latestFile })
    }
  }
  return stale
}

module.exports = {
  functionStatement,
  latestMigrationMatching,
  listMigrationNames,
  liveFunctionOverloads,
  readMigration,
  staleFunctionOverloads,
  stripSqlComments,
}
