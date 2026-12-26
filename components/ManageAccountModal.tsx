import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { MaterialCommunityIcons } from '@expo/vector-icons'
import { usePathname, useRouter } from 'expo-router'

import { theme } from '../constants/theme'
import {
  isCurrentManageAccountRoute,
  manageAccountMenuSectionLabels,
  manageAccountModalPalette,
  type ManageAccountMenuActionId,
  type ManageAccountMenuSection,
  type ManageAccountModalAction,
} from '../lib/manage-account-menu'

type IconName = keyof typeof MaterialCommunityIcons.glyphMap

const ACTION_ICONS: Partial<Record<ManageAccountMenuActionId, IconName>> = {
  newSession: 'castle',
  manageData: 'history',
  dukeStatistics: 'crown-outline',
  playerStatistics: 'account-group-outline',
  globalTrends: 'chart-line',
  soloStatistics: 'sword-cross',
  deleteSession: 'delete-outline',
  logout: 'logout',
}

type Props = {
  visible: boolean
  title: string
  message: string
  actions: ManageAccountModalAction[]
  onRequestClose: () => void
}

// Navigation menu: destinations grouped into titled sections (Play, Stats,
// This Table, Account), each a dark list of rows with an icon and a chevron.
// The page the user is on is marked and disabled, and actions without their
// own handler fall back to their route so every row works on every screen.
export default function ManageAccountModal({
  visible,
  title,
  message,
  actions,
  onRequestClose,
}: Props) {
  const router = useRouter()
  const pathname = usePathname()

  const handleAction = (action: ManageAccountModalAction) => {
    onRequestClose()
    if (action.onPress) {
      action.onPress()
      return
    }
    if (action.route) {
      if (action.route === '/create-session') router.replace(action.route)
      else router.push(action.route)
    }
  }

  // Consecutive actions that share a section render as one titled card.
  const groups: { section?: ManageAccountMenuSection; actions: ManageAccountModalAction[] }[] = []
  for (const action of actions) {
    const last = groups[groups.length - 1]
    if (last && last.section === action.section) last.actions.push(action)
    else groups.push({ section: action.section, actions: [action] })
  }

  function renderRow(action: ManageAccountModalAction, withDivider: boolean) {
    const isDestructive = action.style === 'destructive'
    const isCurrent = isCurrentManageAccountRoute(pathname, action.route)
    const disabled = action.disabled || isCurrent
    const iconColor = isDestructive
      ? theme.colors.error
      : isCurrent
      ? theme.colors.silverBright
      : theme.colors.silver

    return (
      <Pressable
        key={action.id}
        style={({ pressed }) => [
          styles.row,
          withDivider && styles.rowDivider,
          isCurrent && styles.rowCurrent,
          pressed && !disabled && styles.rowPressed,
          action.disabled && styles.disabled,
        ]}
        onPress={() => handleAction(action)}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityState={{ disabled, selected: isCurrent }}
      >
        <MaterialCommunityIcons
          name={ACTION_ICONS[action.id] ?? 'chevron-right'}
          size={22}
          color={iconColor}
          style={styles.rowIcon}
        />
        <Text style={[styles.rowText, isDestructive && styles.destructiveText]}>
          {action.text}
        </Text>
        {isCurrent ? (
          <Text style={styles.currentTag}>You&apos;re here</Text>
        ) : !isDestructive ? (
          <MaterialCommunityIcons
            name="chevron-right"
            size={22}
            color={theme.colors.textMuted}
          />
        ) : null}
      </Pressable>
    )
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onRequestClose}
    >
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onRequestClose} />

        <View style={styles.dialogWrap}>
          <View style={styles.dialog}>
            <Pressable
              onPress={onRequestClose}
              style={({ pressed }) => [styles.close, pressed && styles.pressed]}
              hitSlop={10}
              accessibilityLabel="Close navigation"
            >
              <Text style={styles.closeIcon}>×</Text>
            </Pressable>

            <Text style={styles.title}>{title}</Text>
            {message ? <Text style={styles.message}>{message}</Text> : null}

            <ScrollView
              style={styles.scroll}
              showsVerticalScrollIndicator={false}
              bounces={false}
            >
              {groups.map((group, groupIndex) => {
                const allDestructive = group.actions.every(
                  (action) => action.style === 'destructive'
                )
                return (
                  <View
                    key={`${group.section ?? 'group'}-${groupIndex}`}
                    style={groupIndex > 0 && styles.groupSpaced}
                  >
                    {group.section ? (
                      <Text style={styles.sectionHeading} accessibilityRole="header">
                        {manageAccountMenuSectionLabels[group.section]}
                      </Text>
                    ) : null}
                    <View style={[styles.list, allDestructive && styles.listDestructive]}>
                      {group.actions.map((action, index) => renderRow(action, index > 0))}
                    </View>
                  </View>
                )
              })}
            </ScrollView>
          </View>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },

  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: manageAccountModalPalette.backdrop,
  },

  dialogWrap: {
    width: '100%',
    maxWidth: 380,
    maxHeight: '90%',
  },

  dialog: {
    flexShrink: 1,
    backgroundColor: manageAccountModalPalette.surface,
    borderRadius: theme.radius.xl,
    borderWidth: 1,
    borderColor: manageAccountModalPalette.border,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 18,
    ...theme.shadow.card,
  },

  close: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },

  closeIcon: {
    color: theme.colors.silver,
    fontSize: 22,
    lineHeight: 24,
    fontWeight: '900',
  },

  title: {
    ...theme.typography.headline,
    color: '#FFFFFF',
    fontSize: 22,
    marginBottom: 6,
    paddingRight: 36,
  },

  message: {
    color: theme.colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 16,
    paddingRight: 36,
  },

  list: {
    backgroundColor: manageAccountModalPalette.surfaceRaised,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: manageAccountModalPalette.border,
    overflow: 'hidden',
  },

  listDestructive: {
    borderColor: 'rgba(255, 126, 138, 0.35)',
  },

  scroll: {
    flexGrow: 0,
  },

  groupSpaced: {
    marginTop: 14,
  },

  sectionHeading: {
    color: theme.colors.textMuted,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginBottom: 6,
    marginLeft: 4,
  },

  rowCurrent: {
    backgroundColor: 'rgba(201, 205, 216, 0.1)',
  },

  currentTag: {
    color: theme.colors.silverBright,
    fontSize: 12,
    fontWeight: '800',
  },

  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
  },

  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: manageAccountModalPalette.border,
  },

  rowPressed: {
    backgroundColor: 'rgba(201, 205, 216, 0.08)',
  },

  rowIcon: {
    marginRight: 12,
  },

  rowText: {
    flex: 1,
    color: manageAccountModalPalette.text,
    fontSize: 16,
    fontWeight: '700',
  },

  destructiveText: {
    color: theme.colors.error,
  },

  pressed: {
    opacity: 0.92,
    transform: [{ scale: 0.98 }],
  },

  disabled: {
    opacity: 0.55,
  },
})
