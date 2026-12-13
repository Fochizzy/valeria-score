import { Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { MaterialCommunityIcons } from '@expo/vector-icons'

import { theme } from '../constants/theme'
import {
  manageAccountModalPalette,
  type ManageAccountMenuActionId,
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

// Navigation menu: a dark list of destinations, each with an icon and a
// chevron, with destructive actions (Logout, Delete) set apart at the bottom.
export default function ManageAccountModal({
  visible,
  title,
  message,
  actions,
  onRequestClose,
}: Props) {
  const handleAction = (action: ManageAccountModalAction) => {
    onRequestClose()
    action.onPress?.()
  }

  const navActions = actions.filter((action) => action.style !== 'destructive')
  const destructiveActions = actions.filter((action) => action.style === 'destructive')

  function renderRow(action: ManageAccountModalAction, withDivider: boolean) {
    const isDestructive = action.style === 'destructive'
    const iconColor = isDestructive ? theme.colors.error : theme.colors.silver

    return (
      <Pressable
        key={action.id}
        style={({ pressed }) => [
          styles.row,
          withDivider && styles.rowDivider,
          pressed && !action.disabled && styles.rowPressed,
          action.disabled && styles.disabled,
        ]}
        onPress={() => handleAction(action)}
        disabled={action.disabled}
        accessibilityRole="button"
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
        {!isDestructive ? (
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

            <View style={styles.list}>
              {navActions.map((action, index) => renderRow(action, index > 0))}
            </View>

            {destructiveActions.length ? (
              <View style={styles.destructiveGroup}>
                {destructiveActions.map((action) => renderRow(action, false))}
              </View>
            ) : null}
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
  },

  dialog: {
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

  destructiveGroup: {
    marginTop: 12,
    backgroundColor: manageAccountModalPalette.surfaceRaised,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(255, 126, 138, 0.35)',
    overflow: 'hidden',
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
