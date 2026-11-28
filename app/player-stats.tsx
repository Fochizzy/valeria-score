import { useEffect, useMemo, useState } from 'react'
import { RefreshControl, ScrollView, StyleSheet } from 'react-native'

import { PlayerStatsFiltersCard } from '../components/PlayerStatsFiltersCard'
import { PlayerStatsLeaderboardCard } from '../components/PlayerStatsLeaderboardCard'
import { PlayerStatsSelectedCard } from '../components/PlayerStatsSelectedCard'
import { theme } from '../constants/theme'
import { cards } from '../data/cards'
import {
  buildPlayerAggregates,
  buildPlayerDukeAggregates,
  filterPlayers,
  type PlayerAggregate,
  type PlayerStatsGuestProfileRow,
  type PlayerStatsProfileRow,
  type PlayerStatsScoreRow,
} from '../lib/player-stats-aggregates'
import {
  buildPlayerStatsCutoff,
  resolveNextSelectedPlayerKey,
  type PlayerStatsTimeWindow,
} from '../lib/player-stats-screen-state'
import { supabase } from '../lib/supabase'

type PlayerStatsScreenData = {
  scoreRows: PlayerStatsScoreRow[]
  players: PlayerAggregate[]
}

async function fetchPlayerStatsScreenData(
  timeWindow: PlayerStatsTimeWindow,
  dukeFilter: string
): Promise<PlayerStatsScreenData> {
  const cutoff = buildPlayerStatsCutoff(timeWindow)

  let scoresQuery = supabase
    .from('player_scores')
    .select(
      'user_id, owner_user_id, guest_name, guest_profile_id, is_guest, duke_slug, total_score, placement, is_winner, included_in_stats, updated_at'
    )
    .eq('included_in_stats', true)

  if (cutoff) {
    scoresQuery = scoresQuery.gte('updated_at', cutoff)
  }

  if (dukeFilter !== 'all') {
    scoresQuery = scoresQuery.eq('duke_slug', dukeFilter)
  }

  const [
    { data: nextScoreRows, error: scoreError },
    { data: profileRows, error: profileError },
    { data: guestRows, error: guestError },
  ] = await Promise.all([
    scoresQuery,
    supabase.from('profiles').select('id, display_name, public_player_id'),
    supabase.from('guest_profiles').select('id, display_name, public_player_id'),
  ])

  if (scoreError) throw scoreError
  if (profileError) throw profileError
  if (guestError) throw guestError

  const scoreRows = (nextScoreRows ?? []) as PlayerStatsScoreRow[]
  const safeProfiles = (profileRows ?? []) as PlayerStatsProfileRow[]
  const safeGuests = (guestRows ?? []) as PlayerStatsGuestProfileRow[]

  return {
    scoreRows,
    players: buildPlayerAggregates(scoreRows, safeProfiles, safeGuests),
  }
}

export default function PlayerStatsScreen() {
  const [query, setQuery] = useState('')
  const [timeWindow, setTimeWindow] = useState<PlayerStatsTimeWindow>('all')
  const [dukeFilter, setDukeFilter] = useState<string>('all')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  const [allPlayers, setAllPlayers] = useState<PlayerAggregate[]>([])
  const [scoreRows, setScoreRows] = useState<PlayerStatsScoreRow[]>([])
  const [selectedPlayerKey, setSelectedPlayerKey] = useState<string | null>(null)

  const dukeOptions = useMemo(() => cards.map((card) => card.slug), [])
  const players = useMemo(() => filterPlayers(allPlayers, query), [allPlayers, query])
  const leaderboard = useMemo(() => players.slice(0, 30), [players])
  const selectedPlayer = useMemo(
    () => allPlayers.find((player) => player.player_key === selectedPlayerKey) ?? null,
    [allPlayers, selectedPlayerKey]
  )
  const playerDukeStats = useMemo(
    () => buildPlayerDukeAggregates(scoreRows, selectedPlayerKey),
    [scoreRows, selectedPlayerKey]
  )

  useEffect(() => {
    let cancelled = false

    async function run() {
      setLoading(true)

      try {
        const nextData = await fetchPlayerStatsScreenData(timeWindow, dukeFilter)
        if (cancelled) return

        setScoreRows(nextData.scoreRows)
        setAllPlayers(nextData.players)
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    run().catch((err) => {
      console.error(err)
      if (!cancelled) {
        setLoading(false)
      }
    })

    return () => {
      cancelled = true
    }
  }, [timeWindow, dukeFilter])

  useEffect(() => {
    setSelectedPlayerKey((current) => resolveNextSelectedPlayerKey(allPlayers, current))
  }, [allPlayers])

  async function onRefresh() {
    try {
      setRefreshing(true)
      setLoading(true)

      const nextData = await fetchPlayerStatsScreenData(timeWindow, dukeFilter)
      setScoreRows(nextData.scoreRows)
      setAllPlayers(nextData.players)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={theme.colors.accent}
        />
      }
      showsVerticalScrollIndicator={false}
    >
      <PlayerStatsFiltersCard
        query={query}
        timeWindow={timeWindow}
        dukeFilter={dukeFilter}
        dukeOptions={dukeOptions}
        onQueryChange={(text) => setQuery(text.toUpperCase())}
        onTimeWindowChange={setTimeWindow}
        onDukeFilterChange={setDukeFilter}
      />

      <PlayerStatsLeaderboardCard
        leaderboard={leaderboard}
        loading={loading}
        selectedPlayerKey={selectedPlayerKey}
        onSelect={setSelectedPlayerKey}
      />

      <PlayerStatsSelectedCard player={selectedPlayer} playerDukeStats={playerDukeStats} />
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },

  content: {
    padding: 12,
    paddingBottom: 28,
  },
})
