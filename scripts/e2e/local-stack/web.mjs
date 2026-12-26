/**
 * Exports the app for the web once per state of the source, and serves the
 * export the way a static host would: compressed, hashed files cached for a
 * year, and /join/ANYTHING answered by the dynamic route's page.
 */
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, rm, stat, utimes } from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'
import { promisify } from 'node:util'
import zlib from 'node:zlib'

import { publishableKey, repoRoot, stateDir, withLock } from './stack.mjs'

const brotli = promisify(zlib.brotliCompress)
const gzip = promisify(zlib.gzip)

// Baked into the bundle and replaced while serving, so one build works with
// any stack. ".invalid" can never resolve, so a missed replacement cannot
// reach a real server.
const PLACEHOLDER_URL = 'http://supabase-e2e.invalid'
// The app accepts plain http only for localhost. Port 1 is never served.
const PLACEHOLDER_WEB_ORIGIN = 'http://localhost:1'

// The tests cover photo scoring unless a run asks for the release without it.
const photoScoring = process.env.EXPO_PUBLIC_PHOTO_SCORING ?? 'on'

const SOURCES = [
  'app', 'assets', 'components', 'constants', 'data', 'hooks', 'lib', 'public',
  'scripts/store', 'supabase/functions/_shared', 'app.config.js', 'app.json', 'babel.config.js', 'index.js', 'metro.config.js', 'package-lock.json', 'tsconfig.json',
]

async function* walk(target) {
  const info = await stat(target).catch(() => null)
  if (!info) return
  if (!info.isDirectory()) return yield target
  for (const name of (await readdir(target)).sort()) yield* walk(path.join(target, name))
}

async function hashSources() {
  const hash = createHash('sha256').update(photoScoring)
  for (const source of SOURCES) {
    for await (const file of walk(path.join(repoRoot, source))) {
      if (/\.test\.[jt]sx?$/.test(file)) continue
      hash.update(path.relative(repoRoot, file)).update('\0').update(await readFile(file))
    }
  }
  return hash.digest('hex').slice(0, 16)
}

async function exportWeb(outputDir) {
  const metroDir = path.join(stateDir, 'metro')
  await mkdir(metroDir, { recursive: true })
  await new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        path.join(repoRoot, 'node_modules/expo/bin/cli'),
        'export', '--platform', 'web', '--output-dir', outputDir,
      ],
      {
        cwd: repoRoot,
        env: {
          ...process.env,
          CI: '1',
          // Metro keeps EXPO_PUBLIC_ values inside its cached modules, so a
          // cache shared with other builds would bring their backend along.
          TMPDIR: metroDir,
          EXPO_NO_TELEMETRY: '1',
          EXPO_PUBLIC_SUPABASE_URL: PLACEHOLDER_URL,
          EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishableKey,
          EXPO_PUBLIC_WEB_ORIGIN: PLACEHOLDER_WEB_ORIGIN,
          EXPO_PUBLIC_SENTRY_DSN: '',
          EXPO_PUBLIC_PHOTO_SCORING: photoScoring,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      }
    )
    let output = ''
    for (const stream of [child.stdout, child.stderr]) {
      stream.on('data', (chunk) => {
        output = (output + chunk).slice(-6000)
      })
    }
    child.on('error', reject)
    child.on('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`expo export failed (${code}):\n${output}`))
    )
  })
  if (!(await containsPlaceholder(path.join(outputDir, '_expo')))) {
    throw new Error('The export does not use the test backend address. Refusing to serve it.')
  }
}

async function containsPlaceholder(dir) {
  for await (const file of walk(dir)) {
    if (file.endsWith('.js') && (await readFile(file)).includes(PLACEHOLDER_URL)) return true
  }
  return false
}

/**
 * Returns a directory with the export of the current source. With
 * `allowStale`, a source that does not build falls back to the last build
 * that did, which is useful while other people are editing the tree.
 */
export async function ensureWebBuild({ allowStale = false, log = console.log } = {}) {
  const builds = path.join(stateDir, 'web')
  await mkdir(builds, { recursive: true })
  return withLock('web-build', async () => {
    const hash = await hashSources()
    const target = path.join(builds, hash)
    if (existsSync(target)) {
      await utimes(target, new Date(), new Date())
      return target
    }
    const started = Date.now()
    log(`Exporting the web app (${hash})...`)
    const temporary = `${target}.partial`
    await rm(temporary, { recursive: true, force: true })
    try {
      await exportWeb(temporary)
    } catch (error) {
      const last = (await listBuilds(builds))[0]
      if (!allowStale || !last) throw error
      log(`WARNING: the current source does not build. Using ${last}.\n${error.message}`)
      return last
    }
    await rename(temporary, target)
    log(`Exported in ${((Date.now() - started) / 1000).toFixed(1)} s.`)
    if ((await hashSources()) !== hash) log('Note: the source changed during the export.')
    for (const old of (await listBuilds(builds)).slice(5)) {
      await rm(old, { recursive: true, force: true })
    }
    return target
  })
}

async function listBuilds(builds) {
  const found = []
  for (const name of await readdir(builds)) {
    if (!/^[0-9a-f]{16}$/.test(name)) continue
    const dir = path.join(builds, name)
    found.push({ dir, at: (await stat(dir)).mtimeMs })
  }
  return found.sort((a, b) => b.at - a.at).map(({ dir }) => dir)
}

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
}
const compressible = new Set(['.html', '.js', '.css', '.json', '.svg', '.ttf', '.otf', '.wasm'])

/** /join/ABC123 -> join/[code].html, /score -> score.html, / -> index.html */
async function resolveFile(dir, pathname) {
  const clean = path.posix.normalize(decodeURIComponent(pathname))
  const direct = path.join(dir, clean)
  if (!direct.startsWith(dir)) return null
  const isFile = async (file) => (await stat(file).catch(() => null))?.isFile()
  if (await isFile(direct)) return direct
  const bare = clean.replace(/\/$/, '')
  if (await isFile(path.join(dir, `${bare || '/index'}.html`))) {
    return path.join(dir, `${bare || '/index'}.html`)
  }
  const parent = path.join(dir, path.posix.dirname(bare))
  const dynamic = (await readdir(parent).catch(() => [])).find((name) => /^\[[^\]]+\]\.html$/.test(name))
  return dynamic ? path.join(parent, dynamic) : null
}

export async function startWebServer(dir, { supabaseUrl, port = 0 }) {
  const cache = new Map()
  const requests = []
  let webUrl = ''

  async function load(file, encoding) {
    const key = `${encoding}:${file}`
    if (!cache.has(key)) {
      cache.set(
        key,
        (async () => {
          let body = await readFile(file)
          if (/\.(js|html)$/.test(file)) {
            body = Buffer.from(
              body
                .toString('utf8')
                .replaceAll(PLACEHOLDER_URL, supabaseUrl)
                .replaceAll(PLACEHOLDER_WEB_ORIGIN, webUrl)
            )
          }
          if (encoding === 'br') {
            return brotli(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } })
          }
          return encoding === 'gzip' ? gzip(body) : body
        })()
      )
    }
    return cache.get(key)
  }

  const server = http.createServer(async (request, response) => {
    try {
      const { pathname } = new URL(request.url, 'http://web')
      const file = await resolveFile(dir, pathname)
      if (!file) {
        response.writeHead(404, { 'content-type': 'text/plain' })
        return response.end('Not found')
      }
      const extension = path.extname(file)
      const accepted = request.headers['accept-encoding'] ?? ''
      const encoding = !compressible.has(extension)
        ? 'identity'
        : /\bbr\b/.test(accepted)
          ? 'br'
          : /\bgzip\b/.test(accepted)
            ? 'gzip'
            : 'identity'
      const body = await load(file, encoding)
      requests.push({ url: request.url, bytes: body.length })
      response.writeHead(200, {
        'content-type': types[extension] ?? 'application/octet-stream',
        'content-length': body.length,
        ...(encoding === 'identity' ? {} : { 'content-encoding': encoding }),
        vary: 'accept-encoding',
        'cache-control': /^\/(_expo\/static|assets)\//.test(pathname)
          ? 'public, max-age=31536000, immutable'
          : 'no-cache',
      })
      response.end(request.method === 'HEAD' ? undefined : body)
    } catch (error) {
      if (!response.headersSent) response.writeHead(500)
      response.end(String(error))
    }
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', resolve)
  })
  webUrl = `http://localhost:${server.address().port}`

  // Compress the scripts now, so the first timed visit does not pay for it.
  for await (const file of walk(path.join(dir, '_expo'))) {
    if (compressible.has(path.extname(file))) await Promise.all([load(file, 'br'), load(file, 'gzip')])
  }

  return {
    url: webUrl,
    requests,
    close: () => {
      server.close()
      server.closeAllConnections()
    },
  }
}
