import { StyleSheet } from 'react-native'

import { theme } from '../constants/theme'

export const createSessionSharedStyles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },

  content: {
    padding: 16,
    paddingBottom: 28,
  },

  heroCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.xxl,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 20,
    marginBottom: 14,
    ...theme.shadow.glow,
  },

  kicker: {
    color: theme.colors.primaryLight,
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 1.2,
    marginBottom: 6,
  },

  title: {
    color: theme.colors.text,
    fontSize: 30,
    fontWeight: '900',
    marginBottom: 8,
  },

  subtitle: {
    color: theme.colors.textSecondary,
    fontSize: 14,
    lineHeight: 22,
    marginBottom: 18,
  },

  heroButtons: {
    flexDirection: 'row',
    gap: 10,
  },

  primaryButton: {
    flex: 1,
    backgroundColor: theme.colors.primary,
    borderRadius: theme.radius.lg,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
    ...theme.shadow.glow,
  },

  primaryButtonText: {
    color: theme.colors.text,
    fontWeight: '900',
    fontSize: 15,
  },

  secondaryButton: {
    minWidth: 112,
    backgroundColor: theme.colors.surfaceRaised,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingVertical: 15,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },

  secondaryButtonText: {
    color: theme.colors.text,
    fontWeight: '800',
    fontSize: 14,
  },

  sectionCard: {
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: theme.radius.xl,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 14,
    ...theme.shadow.card,
  },

  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },

  sectionTitle: {
    color: theme.colors.text,
    fontSize: 18,
    fontWeight: '900',
  },

  sectionMeta: {
    color: theme.colors.textMuted,
    fontSize: 12,
    fontWeight: '800',
  },

  loadingWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 20,
    gap: 10,
  },

  loadingText: {
    color: theme.colors.textSecondary,
    fontSize: 13,
  },

  emptyCard: {
    backgroundColor: theme.colors.surfaceRaised,
    borderRadius: theme.radius.lg,
    padding: 18,
    alignItems: 'center',
  },

  emptyTitle: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '900',
    marginBottom: 6,
  },

  emptyText: {
    color: theme.colors.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },

  sessionCard: {
    backgroundColor: theme.colors.surfaceRaised,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 14,
    marginBottom: 10,
  },

  sessionTop: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    gap: 12,
  },

  sessionMeta: {
    flex: 1,
  },

  sessionCode: {
    color: theme.colors.text,
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 1.2,
  },

  sessionTime: {
    color: theme.colors.textMuted,
    fontSize: 12,
    marginTop: 4,
  },

  sessionPill: {
    backgroundColor: 'rgba(112, 215, 165, 0.14)',
    borderColor: 'rgba(112, 215, 165, 0.45)',
    borderWidth: 1,
    borderRadius: theme.radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },

  sessionPillText: {
    color: theme.colors.success,
    fontSize: 12,
    fontWeight: '900',
  },

  sessionActions: {
    flexDirection: 'row',
    gap: 10,
  },

  resumeButton: {
    flex: 1,
    backgroundColor: theme.colors.primary,
    borderRadius: theme.radius.lg,
    paddingVertical: 13,
    alignItems: 'center',
  },

  resumeButtonText: {
    color: theme.colors.text,
    fontSize: 14,
    fontWeight: '900',
  },

  deleteButton: {
    minWidth: 108,
    backgroundColor: theme.colors.backgroundAlt,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.borderSoft,
    paddingVertical: 13,
    paddingHorizontal: 14,
    alignItems: 'center',
  },

  deleteButtonText: {
    color: theme.colors.textSecondary,
    fontSize: 14,
    fontWeight: '800',
  },

  pressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.94,
  },

  disabled: {
    opacity: 0.6,
  },
})
