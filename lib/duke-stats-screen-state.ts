import type { ResolvedDukeStatsRow } from './duke-stats-data.ts'

function filterDukeStatsRows(rows: ResolvedDukeStatsRow[], search: string) {
  const query = search.trim().toLowerCase()
  if (!query) {
    return rows
  }

  return rows.filter((row) => {
    return (
      row.duke_name.toLowerCase().includes(query) ||
      row.duke_slug.toLowerCase().includes(query) ||
      row.most_wins_player_name.toLowerCase().includes(query) ||
      row.best_avg_player_name.toLowerCase().includes(query)
    )
  })
}

export function buildDukeStatsScreenState(
  rows: ResolvedDukeStatsRow[],
  search: string
) {
  const filteredRows = filterDukeStatsRows(rows, search)

  return {
    filteredRows,
    summary: filteredRows[0] ?? null,
  }
}
