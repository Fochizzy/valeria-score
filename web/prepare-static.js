// Finishes a web export (default folder: dist) before it is uploaded.
//
//   node web/prepare-static.js [folder]
//
// Static export: copies the join page to join-table/index.html, a plain path
// that a host can serve for /join/<any code> (see public/_redirects).
// Both outputs: stops when the export would not work for guests, and warns
// about app-link values that still have to be filled in.
const fs = require('node:fs')
const path = require('node:path')

const PLACEHOLDERS = [
  ['.well-known/apple-app-site-association', 'APPLE_TEAM_ID', 'the Apple team ID'],
  ['.well-known/assetlinks.json', 'PLAY_APP_SIGNING_SHA256', 'the Play app signing SHA-256'],
]

function findText(folder, text) {
  return fs.readdirSync(folder, { withFileTypes: true }).some((entry) => {
    const fullPath = path.join(folder, entry.name)
    if (entry.isDirectory()) return findText(fullPath, text)
    return entry.name.endsWith('.js') && fs.readFileSync(fullPath, 'utf8').includes(text)
  })
}

function prepareStatic(folder, webOrigin) {
  const isServerOutput = fs.existsSync(path.join(folder, 'server', '_expo', 'routes.json'))
  const publicFolder = isServerOutput ? path.join(folder, 'client') : folder
  const joinPage = path.join(isServerOutput ? path.join(folder, 'server') : folder, 'join', '[code].html')

  if (!fs.existsSync(joinPage)) {
    throw new Error(`No join page at ${joinPage}. Run "npx expo export --platform web" first.`)
  }

  let host
  try {
    host = new URL(webOrigin.includes('://') ? webOrigin : `https://${webOrigin}`).host
  } catch {
    throw new Error('Set EXPO_PUBLIC_WEB_ORIGIN to the web address, e.g. https://play.example.com.')
  }

  // The address is compiled into the QR code, so a build made without it
  // (or a stale Metro cache) shows codes that only the installed app opens.
  if (!findText(path.join(publicFolder, '_expo'), host)) {
    throw new Error(`The export does not contain ${host}. Export again with EXPO_PUBLIC_WEB_ORIGIN set and --clear.`)
  }

  if (!isServerOutput) {
    const target = path.join(folder, 'join-table')
    fs.mkdirSync(target, { recursive: true })
    fs.copyFileSync(joinPage, path.join(target, 'index.html'))
  }

  // A page with blanks like {{SUPPORT_EMAIL}} must not go public.
  const leftOut = ['privacy.html', 'support.html'].filter((name) => {
    const pages = [path.join(folder, name), path.join(publicFolder, name)].filter((file) => fs.existsSync(file))
    const unfilled = pages.some((file) => fs.readFileSync(file, 'utf8').includes('{{'))
    if (unfilled) pages.forEach((file) => fs.rmSync(file, { force: true }))
    return unfilled
  })

  const missing = PLACEHOLDERS.filter(([file, placeholder]) => {
    const fullPath = path.join(publicFolder, file)
    return !fs.existsSync(fullPath) || fs.readFileSync(fullPath, 'utf8').includes(placeholder)
  }).map(([file, , label]) => `${file} still needs ${label}`)

  return { missing, leftOut }
}

module.exports = { prepareStatic }

if (require.main === module) {
  try {
    const folder = path.resolve(process.argv[2] ?? 'dist')
    const { missing, leftOut } = prepareStatic(folder, process.env.EXPO_PUBLIC_WEB_ORIGIN ?? '')

    for (const line of missing) {
      console.warn(`Note: ${line}. Until then links open the browser, not the installed app.`)
    }
    for (const name of leftOut) {
      console.warn(`Note: ${name} is left out because its details are not filled in (npm run store:fill).`)
    }
    console.log(`Ready to upload: ${folder}`)
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
