#!/usr/bin/env node
/**
 * A real Supabase backend on this machine, for end-to-end tests.
 *
 *   node scripts/e2e/local-stack/stack.mjs up      [--stack=main]
 *   node scripts/e2e/local-stack/stack.mjs status  [--stack=main]
 *   node scripts/e2e/local-stack/stack.mjs serve   [--stack=main] [--port=8099]
 *   node scripts/e2e/local-stack/stack.mjs reset   [--stack=main]
 *   node scripts/e2e/local-stack/stack.mjs down    [--stack=main] [--daemon]
 *
 * It runs the published Postgres, GoTrue, PostgREST and Realtime images and
 * replays every file in supabase/migrations as the `postgres` role. Nothing
 * here knows the production address.
 */
import { createHash, createHmac } from 'node:crypto'
import { execFile, spawn } from 'node:child_process'
import { closeSync, existsSync, openSync, rmSync } from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'

import {
  applyMigration,
  productionOrder,
  replayScoreMigrations,
} from '../../../supabase/tests/replay-score-migrations.js'

const require = createRequire(import.meta.url)
const { Client } = require('pg')
const run = promisify(execFile)

export const repoRoot = fileURLToPath(new URL('../../../', import.meta.url))
export const stateDir =
  process.env.VALERIA_E2E_DIR || path.join(os.tmpdir(), 'valeria-e2e')

// The versions the installed Supabase CLI (2.93.0) pins. Docker Hub, because
// the CLI's default registry serves its layers from a CDN that some sandboxes
// block.
const images = {
  db: 'supabase/postgres:17.6.1.106',
  auth: 'supabase/gotrue:v2.188.1',
  rest: 'postgrest/postgrest:v14.8',
  realtime: 'supabase/realtime:v2.82.0',
}

// Throwaway values for a database that only listens on 127.0.0.1.
const password = 'local-e2e-only'
const jwtSecret = 'local-e2e-only-jwt-secret-with-at-least-32-characters'
export const publishableKey = 'sb_publishable_local_e2e_only'

// Production's publication was set up outside the migrations. These are the
// tables lib/session-activity.ts subscribes to.
const REALTIME_TABLES = ['session_scores', 'session_players', 'game_sessions']

const base64url = (value) => Buffer.from(value).toString('base64url')

export function signJwt(claims) {
  const now = Math.floor(Date.now() / 1000)
  const head = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  const body = base64url(
    JSON.stringify({ iss: 'supabase-local-e2e', iat: now, exp: now + 86400 * 30, ...claims })
  )
  const signature = createHmac('sha256', jwtSecret).update(`${head}.${body}`).digest('base64url')
  return `${head}.${body}.${signature}`
}

// The state folder is part of the name: two people (or agents) with their own
// folders on one machine must not replace each other's containers.
const owner = createHash('sha256').update(path.resolve(stateDir)).digest('hex').slice(0, 6)
const container = (stack, service) => `valeria-e2e-${owner}-${stack}-${service}`

async function docker(...args) {
  const { stdout } = await run('docker', args, { maxBuffer: 1 << 26 })
  return stdout.trim()
}

async function waitFor(label, check, timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs
  let lastError
  while (Date.now() < deadline) {
    try {
      const value = await check()
      if (value) return value
    } catch (error) {
      lastError = error
    }
    await sleep(250)
  }
  throw new Error(`${label} was not ready after ${timeoutMs / 1000} s`, { cause: lastError })
}

const dockerAnswers = () => docker('info', '--format', '{{.ServerVersion}}').then(Boolean, () => false)

async function ensureDocker() {
  if (await dockerAnswers()) return
  if (process.platform !== 'linux' || process.getuid?.() !== 0) {
    throw new Error('Docker is not running. Start it, then run this again.')
  }
  const log = openSync(path.join(stateDir, 'dockerd.log'), 'a')
  const daemon = spawn('dockerd', [], { detached: true, stdio: ['ignore', log, log] })
  daemon.unref()
  closeSync(log)
  await writeFile(path.join(stateDir, 'dockerd.pid'), String(daemon.pid))
  await waitFor('dockerd', dockerAnswers, 30_000)
}

/** Serialises setup when several test parts start at the same moment. */
async function withLock(name, work) {
  await mkdir(stateDir, { recursive: true })
  const lock = path.join(stateDir, `${name}.lock`)
  await waitFor(`lock ${lock}`, async () => {
    try {
      await writeFile(lock, String(process.pid), { flag: 'wx' })
      return true
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
      const owner = Number(await readFile(lock, 'utf8').catch(() => 0))
      if (owner) {
        try {
          process.kill(owner, 0)
        } catch {
          await rm(lock, { force: true })
        }
      }
      return false
    }
  }, 300_000)
  const release = () => rmSync(lock, { force: true })
  process.once('exit', release)
  try {
    return await work()
  } finally {
    process.off('exit', release)
    release()
  }
}
export { withLock }

async function hostPort(stack, service, port) {
  const mapping = await docker('port', container(stack, service), `${port}/tcp`)
  return Number(mapping.split('\n')[0].split(':').at(-1))
}

async function isRunning(stack, service) {
  try {
    return (
      (await docker('inspect', '-f', '{{.State.Running}}', container(stack, service))) === 'true'
    )
  } catch {
    return false
  }
}

async function startContainer(stack, service, port, env, extra = [], command = []) {
  await docker(
    'run', '-d',
    '--name', container(stack, service),
    '--label', 'valeria-e2e=1',
    '--network', container(stack, 'net'),
    '--network-alias', service,
    '-p', `127.0.0.1::${port}`,
    ...Object.entries(env).flatMap(([key, value]) => ['-e', `${key}=${value}`]),
    ...extra,
    images[service],
    ...command
  )
  return hostPort(stack, service, port)
}

export async function connectDb(stackInfo, user = 'postgres') {
  const client = new Client({
    host: '127.0.0.1',
    port: stackInfo.dbPort,
    user,
    password,
    database: 'postgres',
  })
  client.on('error', () => {})
  await client.connect()
  return client
}

const migrationsDir = path.join(repoRoot, 'supabase/migrations')
const baseSchema = path.join(repoRoot, 'supabase/tests/stand-in-base-schema.sql')
const sha = (value) => createHash('sha256').update(value).digest('hex')

async function readMigrationHashes() {
  const files = {}
  for (const name of await productionOrder()) files[name] = sha(await readFile(path.join(migrationsDir, name)))
  return { base: sha(await readFile(baseSchema)), files }
}

/**
 * The stand-in schema starts with imitations of what a Supabase project
 * already has (roles, auth.users, auth.uid(), default grants). The real ones
 * are here, so only the app's own part is run.
 */
function appPartOfBaseSchema(sql) {
  const marker = 'create function public.set_updated_at() returns trigger'
  const start = sql.indexOf(marker)
  if (start < 0) throw new Error('stand-in-base-schema.sql changed: marker not found')
  return sql.slice(start).replace(/^create publication supabase_realtime\b[^;]*;/m, '')
}

async function applyMigrations(info, applied) {
  const db = await connectDb(info)
  const inTransaction = async (sql) => {
    await db.query('begin')
    try {
      await db.query(sql)
      await db.query('commit')
    } catch (error) {
      await db.query('rollback')
      throw error
    }
  }

  try {
    const wanted = await readMigrationHashes()
    if (!applied) {
      await replayScoreMigrations((sql) => db.query(appPartOfBaseSchema(sql)), inTransaction)
      const { rows } = await db.query(
        `select tablename from pg_publication_tables where pubname = 'supabase_realtime'`
      )
      const published = new Set(rows.map((row) => row.tablename))
      for (const table of REALTIME_TABLES.filter((name) => !published.has(name))) {
        await db.query(`alter publication supabase_realtime add table public.${table}`)
      }
    } else {
      for (const name of Object.keys(wanted.files)) {
        if (!applied.files[name]) await applyMigration(name, inTransaction)
      }
    }
    await db.query(`notify pgrst, 'reload schema'`)
    return wanted
  } finally {
    await db.end()
  }
}

/** True when the migrations already applied are the unchanged start of the list. */
function canApplyIncrementally(applied, wanted) {
  const done = Object.entries(applied.files)
  const start = Object.entries(wanted.files).slice(0, done.length)
  return applied.base === wanted.base && JSON.stringify(done) === JSON.stringify(start)
}

async function createStack(stack) {
  await removeStack(stack)
  await docker('network', 'create', container(stack, 'net'))

  const dbPort = await startContainer(
    stack, 'db', 5432,
    { POSTGRES_PASSWORD: password, POSTGRES_HOST: '/var/run/postgresql' },
    ['--shm-size', '256m', '--tmpfs', '/var/lib/postgresql/data:rw,size=2g']
  )
  const info = { stack, dbPort }

  // The image runs a temporary server while it initialises; it only listens
  // on the socket, so the first TCP answer is the real one.
  const admin = await waitFor('Postgres', () => connectDb(info, 'supabase_admin'))
  try {
    await admin.query(`
      alter user supabase_auth_admin with password '${password}';
      alter user authenticator with password '${password}';
      create schema if not exists _realtime;
      alter schema _realtime owner to supabase_admin;
    `)
  } finally {
    await admin.end()
  }

  const url = (user) => `postgres://${user}:${password}@db:5432/postgres`

  info.authPort = await startContainer(stack, 'auth', 9999, {
    GOTRUE_API_HOST: '0.0.0.0',
    GOTRUE_API_PORT: 9999,
    API_EXTERNAL_URL: 'http://127.0.0.1',
    GOTRUE_DB_DRIVER: 'postgres',
    GOTRUE_DB_DATABASE_URL: url('supabase_auth_admin'),
    GOTRUE_SITE_URL: 'http://127.0.0.1',
    GOTRUE_URI_ALLOW_LIST: '*',
    GOTRUE_DISABLE_SIGNUP: false,
    GOTRUE_JWT_ADMIN_ROLES: 'service_role',
    GOTRUE_JWT_AUD: 'authenticated',
    GOTRUE_JWT_DEFAULT_GROUP_NAME: 'authenticated',
    GOTRUE_JWT_EXP: 3600,
    GOTRUE_JWT_SECRET: jwtSecret,
    GOTRUE_EXTERNAL_EMAIL_ENABLED: true,
    GOTRUE_EXTERNAL_ANONYMOUS_USERS_ENABLED: true,
    GOTRUE_MAILER_AUTOCONFIRM: true,
    // Limits only apply when this header is present, and the gateway never
    // sends it: production allows 30 anonymous sign-ins an hour per address.
    GOTRUE_RATE_LIMIT_HEADER: 'X-E2E-Rate-Limit-Key',
  })

  await waitFor('GoTrue', async () => (await fetch(`http://127.0.0.1:${info.authPort}/health`)).ok)

  const realtimeReady = (async () => {
    info.realtimePort = await startContainer(
      stack, 'realtime', 4000,
      {
        PORT: 4000,
        DB_HOST: 'db',
        DB_PORT: 5432,
        DB_USER: 'supabase_admin',
        DB_PASSWORD: password,
        DB_NAME: 'postgres',
        DB_AFTER_CONNECT_QUERY: 'SET search_path TO _realtime',
        DB_ENC_KEY: 'supabaserealtime',
        API_JWT_SECRET: jwtSecret,
        METRICS_JWT_SECRET: jwtSecret,
        SECRET_KEY_BASE: sha('local-e2e-only'),
        APP_NAME: 'realtime',
        ERL_AFLAGS: '-proto_dist inet_tcp',
        DNS_NODES: "''",
        RLIMIT_NOFILE: 10000,
        SEED_SELF_HOST: 'true',
        RUN_JANITOR: 'true',
        MAX_HEADER_LENGTH: 4096,
      },
      ['--entrypoint', 'sh'],
      // The image always listens on IPv6, which some sandboxed kernels lack.
      [
        '-c',
        "sed -i 's/socket_opts: \\[:inet6\\]/socket_opts: [:inet]/' /app/releases/*/runtime.exs && " +
          'exec /usr/bin/tini -s -g -- /app/run.sh /app/bin/server',
      ]
    )
    await waitFor('Realtime', async () => {
      const response = await fetch(
        `http://127.0.0.1:${info.realtimePort}/api/tenants/realtime-dev/health`,
        { headers: { Authorization: `Bearer ${signJwt({ role: 'anon' })}` } }
      )
      return response.status < 500
    })
  })()

  const [migrations] = await Promise.all([applyMigrations(info, null), realtimeReady])
  info.migrations = migrations

  info.restPort = await startContainer(stack, 'rest', 3000, {
    PGRST_DB_URI: url('authenticator'),
    PGRST_DB_SCHEMAS: 'public',
    PGRST_DB_EXTRA_SEARCH_PATH: 'public,extensions',
    PGRST_DB_MAX_ROWS: 1000,
    PGRST_DB_ANON_ROLE: 'anon',
    PGRST_JWT_SECRET: jwtSecret,
  })
  await waitFor('PostgREST', async () => (await fetch(`http://127.0.0.1:${info.restPort}/`)).ok)
  await warmUpRealtime(info)
  return info
}

/**
 * Realtime prepares a tenant on its first connection and rejects channels
 * meanwhile. Do that here, so it does not end up in a test.
 */
async function warmUpRealtime(info) {
  const { startGateway } = await import('./gateway.mjs')
  const { createClient } = require('@supabase/supabase-js')
  const gateway = await startGateway(info)
  const client = createClient(gateway.url, publishableKey, { auth: { persistSession: false } })
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Realtime never confirmed a subscription')), 60_000)
      client
        .channel('warm-up')
        .on('postgres_changes', { event: '*', schema: 'public', table: REALTIME_TABLES[0] }, () => {})
        .on('system', {}, (message) => {
          if (message.extension !== 'postgres_changes' || message.status !== 'ok') return
          clearTimeout(timer)
          resolve()
        })
        .subscribe()
    })
  } finally {
    await client.removeAllChannels()
    gateway.close()
  }
}

async function removeStack(stack) {
  for (const service of ['rest', 'realtime', 'auth', 'db']) {
    await docker('rm', '-f', '-v', container(stack, service)).catch(() => {})
  }
  await docker('network', 'rm', container(stack, 'net')).catch(() => {})
  await rm(path.join(stateDir, `${stack}.json`), { force: true })
}

const readInfo = async (stack) => {
  try {
    return JSON.parse(await readFile(path.join(stateDir, `${stack}.json`), 'utf8'))
  } catch {
    return null
  }
}

/**
 * Returns a running stack whose schema matches supabase/migrations. Files
 * added at the end are applied in place; any other change rebuilds it.
 */
export async function ensureStack(stack = 'main', { reset = false, log = console.log } = {}) {
  if (!/^[a-z0-9-]+$/.test(stack)) throw new Error('A stack name is lowercase letters, digits, "-".')
  await mkdir(stateDir, { recursive: true })
  return withLock('docker', ensureDocker).then(() =>
    withLock(`stack-${stack}`, async () => {
      const started = Date.now()
      const save = (value) =>
        writeFile(path.join(stateDir, `${stack}.json`), JSON.stringify(value, null, 2))
      const info = await readInfo(stack)
      const running =
        info &&
        (await Promise.all(Object.keys(images).map((service) => isRunning(stack, service)))).every(Boolean)

      if (running && !reset) {
        const wanted = await readMigrationHashes()
        if (JSON.stringify(wanted) === JSON.stringify(info.migrations)) return info
        if (canApplyIncrementally(info.migrations, wanted)) {
          info.migrations = await applyMigrations(info, info.migrations)
          await save(info)
          // PostgREST reloads its schema cache in the background.
          await sleep(1500)
          log(`Stack "${stack}": new migrations applied.`)
          return info
        }
        log(`Stack "${stack}": a migration changed, rebuilding.`)
      }

      const created = await createStack(stack)
      await save(created)
      log(
        `Stack "${stack}" up in ${((Date.now() - started) / 1000).toFixed(1)} s, ` +
          `${Object.keys(created.migrations.files).length} migrations.`
      )
      return created
    })
  )
}

/** Stops the daemon only when this script started it. */
async function stopDaemon() {
  const file = path.join(stateDir, 'dockerd.pid')
  const pid = Number(await readFile(file, 'utf8').catch(() => 0))
  if (!pid) return console.log('This script did not start a Docker daemon.')
  const command = await readFile(`/proc/${pid}/cmdline`, 'utf8').catch(() => '')
  if (command.startsWith('dockerd')) process.kill(pid, 'SIGTERM')
  await rm(file, { force: true })
}

export function parseArgs(argv) {
  const options = { _: [] }
  for (const arg of argv) {
    const match = /^--([^=]+)(?:=(.*))?$/.exec(arg)
    if (match) options[match[1]] = match[2] ?? true
    else options._.push(arg)
  }
  return options
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  const stack = options.stack || 'main'
  switch (options._[0]) {
    case 'up':
      console.log(JSON.stringify({ ...(await ensureStack(stack)), migrations: undefined }, null, 2))
      break
    case 'reset':
      await ensureStack(stack, { reset: true })
      break
    case 'status': {
      const info = await readInfo(stack)
      if (!info || !existsSync('/var/run/docker.sock')) return console.log('Not running.')
      for (const service of Object.keys(images)) {
        console.log(service.padEnd(10), (await isRunning(stack, service)) ? 'running' : 'stopped')
      }
      break
    }
    case 'serve': {
      const { startGateway } = await import('./gateway.mjs')
      const { ensureWebBuild, startWebServer } = await import('./web.mjs')
      const [info, dir] = await Promise.all([ensureStack(stack), ensureWebBuild()])
      const gateway = await startGateway(info)
      const web = await startWebServer(dir, {
        supabaseUrl: gateway.url,
        port: Number(options.port) || 0,
      })
      console.log(`App:     ${web.url}\nBackend: ${gateway.url}\nCtrl+C to stop both.`)
      break
    }
    case 'down':
      await withLock(`stack-${stack}`, () => removeStack(stack))
      if (options.daemon) await stopDaemon()
      break
    default:
      console.log('Usage: stack.mjs up | status | serve | reset | down [--stack=name] [--daemon]')
      process.exitCode = 1
  }
}

// Not awaited: gateway.mjs and web.mjs import this module, and would wait for it.
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
}
