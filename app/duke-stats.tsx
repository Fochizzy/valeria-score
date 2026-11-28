import { useEffect, useMemo, useState } from 'react'
import { RefreshControl, ScrollView, StyleSheet } from 'react-native'

import DukeLeaderboardSection from '../components/DukeLeaderboardSection'
import DukeStatsHeroCard from '../components/DukeStatsHeroCard'
import { theme } from '../constants/theme'
import {
  collectDukeStatsPlayerKeys,
  resolveDukeStatsRows,
  type DukeStatsGuestProfileRow,
  type DukeStatsProfileRow,
  type DukeStatsRow,
  type ResolvedDukeStatsRow,
} from '../lib/duke-stats-data'
import { buildDukeStatsScreenState } from '../lib/duke-stats-screen-state'
import { supabase } from '../lib/supabase'

async function fetchDukeStatsScreenData(): Promise<ResolvedDukeStatsRow[]> {
  const { data, error } = await supabase
    .from('duke_global_stats')
    .select('*')
    .order('win_percentage', { ascending: false })

  if (error) {
    throw error
  }

  const safeRows = (data ?? []) as DukeStatsRow[]
  const { userIds, guestIds } = collectDukeStatsPlayerKeys(safeRows)

  let profileRows: DukeStatsProfileRow[] = []
  let guestRows: DukeStatsGuestProfileRow[] = []

  if (userIds.length > 0) {
    const { data: profiles, error: profileError } = await supabase
      .from('profiles')
      .select('id, display_name')
      .in('id', userIds)

    if (profileError) {
      throw profileError
    }

    profileRows = (profiles ?? []) as DukeStatsProfileRow[]
  }

  if (guestIds.length > 0) {
    const { data: guests, error: guestError } = await supabase
      .from('guest_profiles')
      .select('id, display_name, public_player_id')
      .in('id', guestIds)

    if (guestError) {
      throw guestError
    }

    guestRows = (guests ?? []) as DukeStatsGuestProfileRow[]
  }

  return resolveDukeStatsRows(safeRows, profileRows, guestRows)
}

export default function DukeStatsScreen() {
  const [rows, setRows] = useState<ResolvedDukeStatsRow[]>([])
  const [refreshing, setRefreshing] = useState(false)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')

  const screenState = useMemo(() => buildDukeStatsScreenState(rows, search), [rows, search])

  useEffect(() => {
    let cancelled = false

    async function run() {
      setLoading(true)

      try {
        const nextRows = await fetchDukeStatsScreenData()
        if (cancelled) return

        setRows(nextRows)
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
  }, [])

  async function onRefresh() {
    try {
      setRefreshing(true)
      setLoading(true)
      setRows(await fetchDukeStatsScreenData())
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
      <DukeStatsHeroCard
        visibleCount={screenState.filteredRows.length}
        search={search}
        summary={screenState.summary}
        onSearchChange={setSearch}
      />

      <DukeLeaderboardSection rows={screenState.filteredRows} loading={loading} />
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },

  content: {
    padding: 10,
    paddingBottom: 24,
  },
})
