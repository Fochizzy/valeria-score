import type { CompareEntry } from './compare-screen-data.ts'

type ResolveCompareActionStateInput = {
  entries: CompareEntry[]
  sharing: boolean
  finishing: boolean
}

export function resolveCompareLeader(entries: CompareEntry[]) {
  return entries[0] ?? null
}

export function resolveCompareActionState({
  entries,
  sharing,
  finishing,
}: ResolveCompareActionStateInput) {
  return {
    canShare: entries.length > 0 && !sharing,
    canFinish: entries.length > 0 && !finishing,
  }
}

export function buildCompareResultsShareMessage(entries: CompareEntry[]) {
  const lines = entries.map((entry, index) => {
    const crown = entry.isWinner || index === 0 ? 'Winner ' : ''
    const idText = entry.playerId ? ` (${entry.playerId})` : ''
    const rankText = entry.placement ? `${entry.placement}. ` : `${index + 1}. `

    return `${rankText}${crown}${entry.label}${idText} - ${entry.totalScore} - ${entry.dukeName}`
  })

  return ['Valeria Results', '', ...lines].join('\n')
}
