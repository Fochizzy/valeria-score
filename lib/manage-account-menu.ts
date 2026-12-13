export type ManageAccountMenuActionId =
  | 'newSession'
  | 'manageData'
  | 'dukeStatistics'
  | 'playerStatistics'
  | 'globalTrends'
  | 'soloStatistics'
  | 'logout'
  | 'deleteSession'
  | 'cancel'

export type ManageAccountMenuSection = 'play' | 'stats' | 'table' | 'account'

export type ManageAccountMenuRoute =
  | '/create-session'
  | '/manage-data'
  | '/duke-stats'
  | '/player-stats'
  | '/global-trends'
  | '/solo-stats'

export type ManageAccountMenuAction = {
  id: ManageAccountMenuActionId
  text: string
  style?: 'default' | 'cancel' | 'destructive'
  section?: ManageAccountMenuSection
  // Destination for navigation actions. The modal falls back to pushing this
  // route when a caller did not wire its own onPress, and uses it to mark the
  // page the user is already on.
  route?: ManageAccountMenuRoute
}

export const manageAccountMenuSectionLabels: Record<ManageAccountMenuSection, string> =
  Object.freeze({
    play: 'Play',
    stats: 'Stats',
    table: 'This Table',
    account: 'Account',
  })

export type ManageAccountModalAction = ManageAccountMenuAction & {
  onPress?: () => void
  disabled?: boolean
}

export type BoundManageAccountMenuHandlers = {
  onManageData: () => void
  onNewSession: () => void
  onLogout: () => void
  onDeleteSession?: () => void
  onDukeStatistics?: () => void
  onPlayerStatistics?: () => void
  onGlobalTrends?: () => void
  onSoloStatistics?: () => void
}

export const manageAccountAlertCopy = Object.freeze({
  title: 'Go to',
  message: 'Jump to another part of the app.',
})

// Matches the app's dark surfaces so the menu reads as part of the app,
// with silver accents to match the nav icons.
export const manageAccountModalPalette = Object.freeze({
  backdrop: 'rgba(7, 10, 24, 0.8)',
  surface: 'rgba(25, 18, 43, 0.98)',
  surfaceRaised: 'rgba(38, 27, 63, 0.96)',
  border: 'rgba(201, 205, 216, 0.22)',
  text: '#F8F7FF',
})

export const manageAccountHeaderProps = Object.freeze({
  rightLabel: 'Navigation',
  rightLabelLines: 2,
  rightSlotWidth: 148,
  rightButtonVariant: 'tall' as const,
})

export function isCurrentManageAccountRoute(
  pathname: string | null | undefined,
  route: ManageAccountMenuRoute | undefined
) {
  if (!pathname || !route) return false
  return pathname === route || pathname.startsWith(`${route}/`)
}

export function buildManageAccountMenuActions(
  options: { includeDeleteSession?: boolean } = {}
): ManageAccountMenuAction[] {
  // Grouped so the modal can render a heading per section: where to play,
  // where to read stats, then account-level actions with Logout last so the
  // destructive action sits at the bottom.
  const actions: ManageAccountMenuAction[] = [
    { id: 'newSession', text: 'Game Hub', section: 'play', route: '/create-session' },
    { id: 'playerStatistics', text: 'Player Stats', section: 'stats', route: '/player-stats' },
    { id: 'dukeStatistics', text: 'Duke Stats', section: 'stats', route: '/duke-stats' },
    { id: 'soloStatistics', text: 'Solo Stats', section: 'stats', route: '/solo-stats' },
    { id: 'globalTrends', text: 'Global Trends', section: 'stats', route: '/global-trends' },
  ]

  if (options.includeDeleteSession) {
    actions.push({
      id: 'deleteSession',
      text: 'Delete This Table',
      style: 'destructive',
      section: 'table',
    })
  }

  actions.push(
    {
      id: 'manageData',
      text: 'Game History & Guests',
      section: 'account',
      route: '/manage-data',
    },
    // Logout uses the destructive style so the modal renders it with the red
    // outline treatment defined in the modal component.
    { id: 'logout', text: 'Logout', style: 'destructive', section: 'account' }
  )

  return actions
}

export function buildBoundManageAccountMenuActions(
  handlers: BoundManageAccountMenuHandlers,
  options: { includeDeleteSession?: boolean } = {}
): ManageAccountModalAction[] {
  const actions: ManageAccountModalAction[] = []

  for (const action of buildManageAccountMenuActions(options)) {
    switch (action.id) {
      case 'manageData':
        actions.push({ ...action, onPress: handlers.onManageData })
        break
      case 'newSession':
        actions.push({ ...action, onPress: handlers.onNewSession })
        break
      case 'dukeStatistics':
        actions.push(
          handlers.onDukeStatistics ? { ...action, onPress: handlers.onDukeStatistics } : action
        )
        break
      case 'playerStatistics':
        actions.push(
          handlers.onPlayerStatistics ? { ...action, onPress: handlers.onPlayerStatistics } : action
        )
        break
      case 'globalTrends':
        actions.push(
          handlers.onGlobalTrends ? { ...action, onPress: handlers.onGlobalTrends } : action
        )
        break
      case 'soloStatistics':
        actions.push(
          handlers.onSoloStatistics ? { ...action, onPress: handlers.onSoloStatistics } : action
        )
        break
      case 'logout':
        actions.push({ ...action, onPress: handlers.onLogout })
        break
      case 'deleteSession':
        if (handlers.onDeleteSession) {
          actions.push({ ...action, onPress: handlers.onDeleteSession })
        }
        break
      case 'cancel':
        // Cancel was removed from the modal flow — the X close button in the
        // top-right of the modal replaces it. We keep the case to handle any
        // legacy callers that still emit a 'cancel' action via the union type.
        actions.push({ ...action })
        break
      default:
        actions.push(action)
    }
  }

  return actions
}
