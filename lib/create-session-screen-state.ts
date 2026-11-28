import type { InProgressSession } from './create-session'

export function formatCreateSessionDate(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Recently'

  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function buildCreateSessionSectionMeta(sessions: InProgressSession[]) {
  return {
    countLabel: `${sessions.length} open`,
    emptyTitle: 'No active sessions',
    emptyText: 'Create a new session to start scoring.',
  }
}

export function buildCreateSessionTimestampLabel(createdAt: string) {
  return `Created ${formatCreateSessionDate(createdAt)}`
}
