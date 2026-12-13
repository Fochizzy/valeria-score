import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

import { extractExpoPathFromURL } from 'expo-router/build/fork/extractPathFromURL.js'

import { buildJoinUrl, COMPANION_SITE_ORIGIN, joinQrOrigin } from './join-links.ts'

// Android App Links: the table QR code holds https://<site>/join/ABC123, and
// an Android phone with the app installed opens it in the app instead of the
// browser. That needs three pieces to agree, none of which can see the
// others: the intent filter in app.json (built into the app), the site
// origin in lib/join-links.ts (in the QR) and the assetlinks.json the site
// serves (which proves the site trusts this app).

const root = process.cwd()
const appJson = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8')).expo
const assetLinksPath = path.join(root, 'public', '.well-known', 'assetlinks.json')

// Play App Signing re-signs every install from Google Play with Google's key,
// so this is the certificate on phones. Read from the Play Developer API
// (generatedapks.list for versionCode 51) on 2026-12-13.
const PLAY_APP_SIGNING_SHA256 =
  '09:D4:47:2F:1B:51:30:06:75:30:FD:31:54:5F:CB:D3:DB:31:6D:B9:F2:F1:C2:A5:7A:79:B5:34:B3:3A:A3:ED'

// The upload key (alias valeriascoreupload) signs EAS production builds
// before upload, so it is on any such build installed outside Play.
const UPLOAD_KEY_SHA256 =
  '2E:A2:FE:DF:19:BC:18:81:39:4B:AB:A0:2A:DD:C3:78:C7:F4:02:5F:79:D1:35:15:1D:37:FF:9D:72:35:66:4B'

function verifiedHttpsFilters() {
  return (appJson.android.intentFilters ?? []).filter(
    (filter) =>
      filter.autoVerify === true &&
      (filter.data ?? []).some((data) => data.scheme === 'https')
  )
}

test('app.json claims the companion site join links with a verified intent filter', () => {
  const siteHost = new URL(COMPANION_SITE_ORIGIN).host
  const filters = verifiedHttpsFilters()

  assert.equal(filters.length, 1, 'expected exactly one autoVerify https intent filter')

  const [filter] = filters

  assert.equal(filter.action, 'VIEW')
  assert.deepEqual([...filter.category].sort(), ['BROWSABLE', 'DEFAULT'])
  assert.deepEqual(filter.data, [{ scheme: 'https', host: siteHost, pathPrefix: '/join/' }])
})

test('the app QR link falls inside the intent filter', () => {
  const [filter] = verifiedHttpsFilters()
  const { scheme, host, pathPrefix } = filter.data[0]
  const url = new URL(buildJoinUrl('ABC123', joinQrOrigin(null)))

  assert.equal(url.protocol, `${scheme}:`)
  assert.equal(url.host, host)
  assert.ok(url.pathname.startsWith(pathPrefix), `${url.pathname} is outside ${pathPrefix}`)
})

test('the app keeps opening the old valeriascore:// QR codes', () => {
  assert.equal(appJson.scheme, 'valeriascore')
})

test('assetlinks.json lets this app handle the site links', () => {
  const statements = JSON.parse(fs.readFileSync(assetLinksPath, 'utf8'))

  assert.ok(Array.isArray(statements))
  assert.equal(statements.length, 1)

  const [statement] = statements

  assert.deepEqual(statement.relation, ['delegate_permission/common.handle_all_urls'])
  assert.equal(statement.target.namespace, 'android_app')
  assert.equal(statement.target.package_name, appJson.android.package)
})

test('assetlinks.json lists the Play App Signing and upload key certificates', () => {
  const [statement] = JSON.parse(fs.readFileSync(assetLinksPath, 'utf8'))
  const fingerprints = statement.target.sha256_cert_fingerprints

  for (const fingerprint of fingerprints) {
    assert.match(fingerprint, /^[0-9A-F]{2}(?::[0-9A-F]{2}){31}$/, `malformed: ${fingerprint}`)
  }

  assert.deepEqual([...fingerprints].sort(), [PLAY_APP_SIGNING_SHA256, UPLOAD_KEY_SHA256].sort())
})

test('expo-router routes an incoming App Link to the join screen', () => {
  // On Android the app receives the full https URL. expo-router strips the
  // origin and matches the rest against app/, so it must land on join/[code].
  const appLink = buildJoinUrl('ABC123', COMPANION_SITE_ORIGIN)

  assert.equal(extractExpoPathFromURL([], appLink), 'join/ABC123')
  assert.equal(extractExpoPathFromURL([], 'valeriascore://join/ABC123'), 'join/ABC123')
  assert.ok(fs.existsSync(path.join(root, 'app', 'join', '[code].tsx')))
})
