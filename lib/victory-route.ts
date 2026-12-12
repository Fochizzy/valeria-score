// How Victory was opened, when it matters for Back. A "game finished"
// notification opens it on top of whatever the player was doing; every other
// way replaces the finished game's own score sheet or Compare.
export type VictoryOpenedFrom = 'notification'

export function buildVictoryRoute(
  sessionId: string,
  joinCode = '',
  openedFrom?: VictoryOpenedFrom
) {
  return {
    pathname: '/victory' as const,
    params: {
      sessionId,
      joinCode,
      ...(openedFrom ? { openedFrom } : {}),
    },
  }
}
