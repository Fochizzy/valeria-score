import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const createUserSource = fs.readFileSync(
  path.join(process.cwd(), 'app', 'create-user.tsx'),
  'utf8'
)
const loginSource = fs.readFileSync(path.join(process.cwd(), 'app', 'login.tsx'), 'utf8')
const authCallbackSource = fs.readFileSync(
  path.join(process.cwd(), 'app', 'auth-callback.tsx'),
  'utf8'
)

test('create-user guest-claim UI asks for the guest player id and claim code', () => {
  assert.doesNotMatch(createUserSource, /Guest Display Name/)
  assert.doesNotMatch(createUserSource, /guestDisplayName/)
  assert.match(createUserSource, /Guest Player ID/)
  assert.match(createUserSource, />Claim Code</)
  assert.match(
    createUserSource,
    /normalizeClaimGuestInput\(\s*{\s*publicPlayerId:\s*guestPlayerId,\s*claimCode:\s*guestClaimCode,\s*}\s*\)/s
  )
})

for (const [label, source] of [
  ['login', loginSource],
  ['auth-callback', authCallbackSource],
]) {
  test(`${label} redeems pending guest claims with the player id and claim code`, () => {
    assert.doesNotMatch(source, /CLAIM_GUEST_DISPLAY_NAME_KEY/)
    assert.doesNotMatch(source, /p_display_name/)
    assert.match(
      source,
      /rpc\('claim_guest_profile', {\s*p_public_player_id:\s*input\.publicPlayerId,\s*p_claim_code:\s*input\.claimCode,\s*}\)/
    )
    // Both pending keys are cleared after a successful claim.
    assert.match(source, /data:\s*buildClearedClaimMetadata\(\)/)
  })
}
