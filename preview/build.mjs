// Bundles the shared logic and copies the page. Usage: node preview/build.mjs <outdir>
import { cpSync, mkdirSync, readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const out = path.resolve(process.argv[2] ?? 'preview-dist')
const esbuild = process.env.ESBUILD ?? path.join(here, '../node_modules/.bin/esbuild')

mkdirSync(out, { recursive: true })
execFileSync(
  esbuild,
  [path.join(here, 'logic.ts'), '--bundle', '--format=iife', '--global-name=VS', '--platform=browser', '--target=es2022', '--charset=utf8', '--loader:.png=empty', '--loader:.jpg=empty', '--loader:.webp=empty', `--outfile=${path.join(out, 'logic.js')}`],
  { stdio: 'inherit' }
)
for (const file of ['index.html', 'style.css', 'content.js', 'page.js']) {
  cpSync(path.join(here, file), path.join(out, file))
}

// The app's own icons and duke pictures, so the page looks like the app.
const root = path.join(here, '..')
mkdirSync(path.join(out, 'icons'), { recursive: true })
for (const file of readdirSync(path.join(root, 'assets/icons'))) {
  cpSync(path.join(root, 'assets/icons', file), path.join(out, 'icons', file.replace('icons.', '')))
}
cpSync(path.join(root, 'assets/cards'), path.join(out, 'cards'), { recursive: true })
