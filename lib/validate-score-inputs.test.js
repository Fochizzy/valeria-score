import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const migrationsDir = path.join(process.cwd(), 'supabase', 'migrations')
const files = fs.readdirSync(migrationsDir).filter((name) => /^\d+_validate_score_inputs\.sql$/.test(name))
assert.equal(files.length, 1, 'expected one migration ending in validate_score_inputs.sql')

const sql = fs.readFileSync(path.join(migrationsDir, files[0]), 'utf8').replace(/\r\n/g, '\n')

test('score input validation runs before each seat insert or update without elevated privileges', () => {
  assert.match(sql, /language plpgsql\s+security invoker\s+set search_path = ''/)
  assert.match(sql, /create trigger session_scores_validate_inputs\s+before insert or update on public\.session_scores\s+for each row\s+execute function private\.validate_session_score_inputs\(\);/)
  assert.doesNotMatch(sql, /session_scores_guard_writes/)
})

test('score input validation requires an object of whole numbers and permits SQL null for drafts', () => {
  assert.match(sql, /if input_column = 'draft_inputs' and score_inputs is null then\s+continue;\s+end if;/)
  assert.match(sql, /when jsonb_typeof\(score_inputs\) = 'object' then exists \(\s+select 1\s+from jsonb_each\(score_inputs\) as entry/)
  assert.match(sql, /where case\s+when jsonb_typeof\(entry\.value\) = 'number' then\s+entry\.value::numeric not between 0 and 999999\s+or entry\.value::numeric <> trunc\(entry\.value::numeric\)\s+else true\s+end\s+\)\s+else true/)
  assert.doesNotMatch(sql, /entry\.key\b/)
  assert.match(sql, /raise exception using\s+errcode = '22023',\s+message = format\('%s must be a JSON object with whole numbers from 0 to 999999', input_column\);/)
})

test('score input validation checks each changed column independently of an unchanged legacy value', () => {
  for (const column of ['inputs', 'draft_inputs']) {
    assert.match(sql, new RegExp(
      "\\('" + column + "', new\\." + column + ",\\s*case when tg_op = 'INSERT' then true else new\\."
      + column + ' is distinct from old\\.' + column + ' end\\)'
    ))
  }
  assert.match(sql, /as candidate\(column_name, score_inputs, changed\)\s+where candidate\.changed/)
  assert.match(sql, /return new;/)
})
