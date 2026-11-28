import { StyleSheet } from 'react-native'

import { theme } from '../constants/theme'

export const manageDataSharedStyles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },

  content: {
    padding: 12,
    paddingBottom: 28,
  },

  heroCard: {
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 16,
    marginBottom: 12,
    ...theme.shadow.card,
  },

  kicker: {
    color: theme.colors.textMuted,
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 6,
  },

  title: {
    color: theme.colors.text,
    fontSize: 28,
    fontWeight: '900',
    marginBottom: 6,
  },

  subtitle: {
    color: theme.colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
  },

  sectionCard: {
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 12,
    marginBottom: 12,
    ...theme.shadow.card,
  },

  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },

  sectionTitle: {
    color: theme.colors.text,
    fontSize: 17,
    fontWeight: '900',
    marginBottom: 10,
  },

  sectionCount: {
    color: theme.colors.accent,
    fontSize: 13,
    fontWeight: '900',
  },

  actionButton: {
    backgroundColor: theme.colors.surfaceRaised,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 12,
    marginBottom: 10,
  },

  actionButtonText: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '900',
    textAlign: 'center',
  },

  dangerButton: {
    backgroundColor: 'rgba(240, 138, 126, 0.14)',
    borderWidth: 1,
    borderColor: theme.colors.error,
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 12,
    marginBottom: 10,
  },

  dangerButtonText: {
    color: theme.colors.error,
    fontSize: 14,
    fontWeight: '900',
    textAlign: 'center',
  },

  helperText: {
    color: theme.colors.textMuted,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '700',
  },

  emptyText: {
    color: theme.colors.textMuted,
    fontSize: 13,
    fontWeight: '700',
  },

  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.colors.surfaceRaised,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 12,
    marginBottom: 8,
    gap: 10,
  },

  rowMeta: {
    flex: 1,
    minWidth: 0,
  },

  rowTitle: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: '900',
    marginBottom: 2,
  },

  rowSub: {
    color: theme.colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
  },

  smallDangerButton: {
    backgroundColor: 'rgba(240, 138, 126, 0.14)',
    borderWidth: 1,
    borderColor: theme.colors.error,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },

  smallDangerButtonText: {
    color: theme.colors.error,
    fontSize: 12,
    fontWeight: '900',
  },

  buttonPressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.92,
  },

  buttonDisabled: {
    opacity: 0.5,
  },
})
