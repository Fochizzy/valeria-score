/**
 * Runs after `expo export --platform web` (the web:export npm script) to
 * ready ./dist for Cloudflare (wrangler.jsonc).
 *
 * Expo names a dynamic route's page after its file, e.g. join/[code].html.
 * Cloudflare's static-asset router cannot serve a name with brackets: it
 * answers /join/[code] with a redirect to itself. So copy each such page to
 * a bracket-free name, which public/_redirects rewrites the real URLs to.
 *
 * Then check every rewrite in dist/_redirects lands on a page that exists,
 * so a renamed route fails the build instead of breaking the live site.
 *
 * Finally check the Android App Links file made it into the export: without
 * it, Android stops opening table QR links in the app, and nothing else
 * would notice.
 */
const fs = require('fs');
const path = require('path');

const distDir = path.join(process.cwd(), 'dist');

// Exported page -> bracket-free copy that public/_redirects points at.
const DYNAMIC_ROUTE_COPIES = [['join/[code].html', 'join/code-link.html']];

function fail(message) {
  console.error(`\n[web-dist] ${message}\n`);
  process.exit(1);
}

for (const [from, to] of DYNAMIC_ROUTE_COPIES) {
  const source = path.join(distDir, from);

  if (!fs.existsSync(source)) {
    fail(`dist/${from} is missing. Was the route renamed? Update DYNAMIC_ROUTE_COPIES and public/_redirects.`);
  }

  fs.copyFileSync(source, path.join(distDir, to));
}

const redirectsPath = path.join(distDir, '_redirects');

if (!fs.existsSync(redirectsPath)) {
  fail('dist/_redirects is missing. It is copied from public/_redirects by the export.');
}

const rules = fs
  .readFileSync(redirectsPath, 'utf8')
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith('#'));

for (const rule of rules) {
  const [source, destination, status] = rule.split(/\s+/);

  if (status !== '200') continue;

  const page = `${destination.replace(/^\//, '')}.html`;

  if (!fs.existsSync(path.join(distDir, page))) {
    fail(`_redirects rewrites ${source} to ${destination}, but dist/${page} does not exist.`);
  }
}

// Android verifies App Links against https://<site>/.well-known/assetlinks.json
// (app.json intentFilters). It comes from public/.well-known/.
if (!fs.existsSync(path.join(distDir, '.well-known', 'assetlinks.json'))) {
  fail('dist/.well-known/assetlinks.json is missing. It is copied from public/.well-known/ by the export.');
}

console.log('[web-dist] dynamic routes and App Links file ready for Cloudflare');
