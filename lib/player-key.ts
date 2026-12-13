export type PlayerKeyParts =
  | { type: 'user'; userId: string }
  | { type: 'guest'; guestProfileId: string }

export function parsePlayerKey(
  playerKey: string | null | undefined
): PlayerKeyParts | null {
  if (typeof playerKey !== 'string') return null
  if (playerKey.startsWith('user:')) {
    const userId = playerKey.slice(5)
    return userId ? { type: 'user', userId } : null
  }
  if (playerKey.startsWith('guest:')) {
    const guestProfileId = playerKey.slice(6)
    return guestProfileId ? { type: 'guest', guestProfileId } : null
  }
  return null
}

// The key the analytics use for a score row: its guest profile if it has
// one, otherwise its owner. A seat with neither (a player who left) has none,
// and neither has a seat kept out of stats (included_in_stats false), such
// as a guest seat detached when its card's owner deleted their account,
// which still carries the host as owner.
export function playerKeyForRow(row: {
  owner_user_id: string | null
  guest_profile_id: string | null
  included_in_stats?: boolean | null
}): string | null {
  if (row.included_in_stats === false) return null
  if (row.guest_profile_id) return `guest:${row.guest_profile_id}`
  if (row.owner_user_id) return `user:${row.owner_user_id}`
  return null
}
