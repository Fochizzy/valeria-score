import { createRequire } from 'node:module'
import { execSync } from 'node:child_process'
import path from 'node:path'

/**
 * Playwright is not a project dependency (only these occasional store scripts
 * need it), so look for it in the project first and then in the global modules.
 */
export function loadPlaywright() {
  const require = createRequire(import.meta.url)
  const candidates = ['playwright', process.env.PLAYWRIGHT_MODULE].filter(Boolean)

  try {
    candidates.push(path.join(execSync('npm root -g').toString().trim(), 'playwright'))
  } catch {
    // No npm on PATH: the first two candidates are all there is.
  }

  for (const candidate of candidates) {
    try {
      return require(candidate)
    } catch {
      // Try the next place.
    }
  }

  throw new Error(
    'Playwright is not installed. Run: npm install --no-save playwright && npx playwright install chromium'
  )
}
