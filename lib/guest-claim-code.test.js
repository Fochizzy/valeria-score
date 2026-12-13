import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

import {
  ISSUE_GUEST_CLAIM_CODE_RPC,
  buildGuestClaimCodeCopy,
  formatClaimCodeForDisplay,
  parseGuestClaimCode,
} from './guest-claim-code.ts'

const guestProfilesSource = fs.readFileSync(
  path.join(process.cwd(), 'lib', 'guestProfiles.ts'),
  'utf8'
)
const manageDataSource = fs.readFileSync(
  path.join(process.cwd(), 'app', 'manage-data.tsx'),
  'utf8'
)
const profileSource = fs.readFileSync(path.join(process.cwd(), 'lib', 'profile.ts'), 'utf8')

test('parseGuestClaimCode reads the RPC payload', () => {
  assert.deepEqual(
    parseGuestClaimCode({ code: 'ABCDEFGH', expires_at: '2026-12-17T10:00:00Z' }),
    { code: 'ABCDEFGH', expiresAt: '2026-12-17T10:00:00Z' }
  )
  assert.equal(parseGuestClaimCode(null), null)
  assert.equal(parseGuestClaimCode({ code: 'ABCDEFGH' }), null)
})

test('formatClaimCodeForDisplay splits an 8-character code in half', () => {
  assert.equal(formatClaimCodeForDisplay('abcdefgh'), 'ABCD-EFGH')
  assert.equal(formatClaimCodeForDisplay('ABC'), 'ABC')
})

test('buildGuestClaimCodeCopy shows the code, who it is for and when it expires', () => {
  const copy = buildGuestClaimCodeCopy(
    { code: 'ABCDEFGH', expiresAt: '2026-12-17T10:00:00Z', guestLabel: 'Mary' },
    () => '17 Dec'
  )

  assert.equal(copy.title, 'Claim code')
  assert.match(copy.body, /^ABCD-EFGH\n/)
  assert.match(copy.body, /Give this code to Mary\./)
  assert.match(copy.body, /expires on 17 Dec\./)
})

test('issueGuestClaimCode calls the owner-only RPC', () => {
  assert.equal(ISSUE_GUEST_CLAIM_CODE_RPC, 'issue_guest_claim_code')
  assert.match(
    guestProfilesSource,
    /supabase\.rpc\(ISSUE_GUEST_CLAIM_CODE_RPC, {\s*p_guest_profile_id: guestProfileId,\s*}\)/
  )
})

test('Manage Data offers a claim code next to each guest it lists', () => {
  assert.match(
    manageDataSource,
    /onPress={\(\) => handleCreateGuestClaimCode\(guest\.id, labels\.title\)}/
  )
  assert.match(manageDataSource, /<Text style={styles\.utilityHintText}>Claim Code<\/Text>/)
})

test('choosing a Player ID never claims a guest that is not linked to the account', () => {
  // The claim helper bails out before the RPC unless the guest is linked to
  // the signed-in user; any other guest needs a host-issued claim code.
  assert.match(
    profileSource,
    /if \(safeGuest\.linked_user_id !== user\.id\) {\s*return null\s*}\s*const { data, error } = await supabase\.rpc\('claim_guest_profile'/
  )
  assert.doesNotMatch(profileSource, /allowMatchingGuestForClaim/)
})
