import {
  buildCompareEntries,
  type CompareProfileRow,
  type CompareScoreRow,
} from './compare-screen-data.ts'
import { supabase } from './supabase.ts'

const SCORE_SELECT =
  'id, session_id, user_id, owner_user_id, guest_name, is_guest, total_score, game_locked, duke_slug, placement, is_winner'

function collectCompareUserIds(rows: CompareScoreRow[]) {
  return [
    ...new Set(rows.map((row) => row.user_id).filter((value): value is string => Boolean(value))),
  ]
}

export async function loadCompareScreenEntries(sessionId: string) {
  const { data: scoreData, error: scoreError } = await supabase
    .from('player_scores')
    .select(SCORE_SELECT)
    .eq('session_id', sessionId)

  if (scoreError) {
    throw scoreError
  }

  const safeScores = (scoreData ?? []) as CompareScoreRow[]
  const userIds = collectCompareUserIds(safeScores)

  let profileRows: CompareProfileRow[] = []

  if (userIds.length > 0) {
    const { data: profileData, error: profileError } = await supabase
      .from('profiles')
      .select('id, display_name, public_player_id')
      .in('id', userIds)

    if (profileError) {
      throw profileError
    }

    profileRows = (profileData ?? []) as CompareProfileRow[]
  }

  return buildCompareEntries(safeScores, profileRows)
}
