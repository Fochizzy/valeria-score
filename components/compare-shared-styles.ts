import { StyleSheet } from 'react-native'

import { theme } from '../constants/theme'

export const compareSharedStyles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },

  content: {
    padding: 12,
    paddingBottom: 28,
  },

  headerMenuButton: {
    paddingRight: 12,
  },

  headerMenuText: {
    fontSize: 22,
    color: theme.colors.text,
    fontWeight: '900',
  },

  heroCard: {
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: theme.colors.borderAccent ?? theme.colors.border,
    padding: 14,
    marginBottom: 12,
    ...theme.shadow.card,
  },

  heroCardLive: {
    ...theme.shadow.glow,
  },

  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },

  heroTextWrap: {
    flex: 1,
    minWidth: 0,
  },

  heroKicker: {
    color: theme.colors.textMuted,
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 5,
  },

  heroTitle: {
    color: theme.colors.text,
    fontSize: 28,
    fontWeight: '900',
    marginBottom: 6,
  },

  heroSubtitle: {
    color: theme.colors.textSecondary,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
  },

  joinCodeCard: {
    minWidth: 96,
    alignSelf: 'flex-start',
    backgroundColor: theme.colors.surfaceRaised,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.colors.accent,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },

  joinCodeLabel: {
    color: theme.colors.textMuted,
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
    marginBottom: 2,
  },

  joinCodeValue: {
    color: theme.colors.text,
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 1,
  },

  heroBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },

  heroActions: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },

  liveChip: {
    backgroundColor: 'rgba(220, 203, 255, 0.12)',
    borderWidth: 1,
    borderColor: theme.colors.accent,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },

  liveChipText: {
    color: theme.colors.accent,
    fontSize: 11,
    fontWeight: '900',
  },

  secondaryHeroButton: {
    backgroundColor: theme.colors.surfaceRaised,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },

  secondaryHeroButtonText: {
    color: theme.colors.text,
    fontSize: 13,
    fontWeight: '900',
  },

  finishButton: {
    backgroundColor: theme.colors.accent,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    ...theme.shadow.glow,
  },

  finishButtonText: {
    color: theme.colors.background,
    fontSize: 13,
    fontWeight: '900',
  },

  leaderCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#E7C768',
    padding: 14,
    marginBottom: 12,
    ...theme.shadow.card,
  },

  leaderKicker: {
    color: '#E7C768',
    fontSize: 11,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 8,
  },

  leaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  leaderThumbWrap: {
    width: 56,
    height: 56,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: theme.colors.backgroundAlt,
    borderWidth: 1,
    borderColor: '#E7C768',
    marginRight: 10,
  },

  leaderThumb: {
    width: '100%',
    height: '100%',
  },

  leaderThumbFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
  },

  leaderThumbFallbackText: {
    color: theme.colors.textMuted,
    fontSize: 9,
    fontWeight: '800',
    textAlign: 'center',
  },

  leaderMetaWrap: {
    flex: 1,
    minWidth: 0,
  },

  leaderName: {
    color: theme.colors.text,
    fontSize: 20,
    fontWeight: '900',
    marginBottom: 2,
  },

  leaderMeta: {
    color: theme.colors.textSecondary,
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 2,
  },

  leaderDuke: {
    color: theme.colors.accent,
    fontSize: 12,
    fontWeight: '800',
  },

  leaderScoreWrap: {
    alignItems: 'flex-end',
    marginLeft: 10,
  },

  leaderScore: {
    color: theme.colors.text,
    fontSize: 32,
    fontWeight: '900',
    marginTop: 4,
  },

  sectionCard: {
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 10,
    marginBottom: 12,
    ...theme.shadow.card,
  },

  actionsCard: {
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
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },

  sectionTitle: {
    color: theme.colors.text,
    fontSize: 17,
    fontWeight: '900',
    marginBottom: 10,
  },

  sectionBadge: {
    minWidth: 28,
    height: 28,
    borderRadius: 999,
    backgroundColor: 'rgba(220, 203, 255, 0.12)',
    borderWidth: 1,
    borderColor: theme.colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },

  sectionBadgeText: {
    color: theme.colors.accent,
    fontSize: 12,
    fontWeight: '900',
  },

  emptyState: {
    backgroundColor: theme.colors.surfaceRaised,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 16,
  },

  emptyTitle: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: '900',
    marginBottom: 4,
  },

  emptyText: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '700',
  },

  scoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceRaised,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 10,
    paddingVertical: 10,
    marginBottom: 8,
  },

  scoreRowWinner: {
    borderColor: '#E7C768',
    ...theme.shadow.card,
  },

  rankWrap: {
    width: 34,
    alignItems: 'center',
    marginRight: 10,
  },

  tinyCrown: {
    fontSize: 12,
    marginBottom: 2,
  },

  rankBubble: {
    width: 30,
    height: 30,
    borderRadius: 999,
    backgroundColor: theme.colors.backgroundAlt,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },

  rankBubbleWinner: {
    backgroundColor: 'rgba(231, 199, 104, 0.16)',
    borderColor: '#E7C768',
  },

  rankBubbleText: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: '900',
  },

  thumbWrap: {
    width: 52,
    height: 52,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: theme.colors.backgroundAlt,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginRight: 10,
  },

  thumb: {
    width: '100%',
    height: '100%',
  },

  thumbFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
  },

  thumbFallbackText: {
    color: theme.colors.textMuted,
    fontSize: 8,
    fontWeight: '800',
    textAlign: 'center',
  },

  scoreMeta: {
    flex: 1,
    minWidth: 0,
    paddingRight: 8,
  },

  scoreName: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: '900',
    marginBottom: 2,
  },

  scoreDuke: {
    color: theme.colors.accent,
    fontSize: 11,
    fontWeight: '800',
    marginBottom: 4,
  },

  scoreStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  scoreSubtext: {
    color: theme.colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
  },

  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 999,
    marginRight: 6,
  },

  statusDotLocked: {
    backgroundColor: theme.colors.success,
  },

  statusDotOpen: {
    backgroundColor: theme.colors.error,
  },

  scoreValue: {
    color: theme.colors.text,
    fontSize: 28,
    fontWeight: '900',
  },

  actionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
  },

  primaryGridButton: {
    width: '48%',
    backgroundColor: theme.colors.accent,
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 12,
    ...theme.shadow.glow,
  },

  primaryGridButtonText: {
    color: theme.colors.background,
    fontSize: 13,
    fontWeight: '900',
    textAlign: 'center',
  },

  finishGridButton: {
    width: '48%',
    backgroundColor: 'rgba(231, 199, 104, 0.14)',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E7C768',
    paddingVertical: 14,
    paddingHorizontal: 12,
  },

  finishGridButtonText: {
    color: '#E7C768',
    fontSize: 13,
    fontWeight: '900',
    textAlign: 'center',
  },

  gridButton: {
    width: '48%',
    backgroundColor: theme.colors.surfaceRaised,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingVertical: 14,
    paddingHorizontal: 12,
  },

  gridButtonText: {
    color: theme.colors.text,
    fontSize: 13,
    fontWeight: '900',
    textAlign: 'center',
  },

  logoutButton: {
    width: '48%',
    backgroundColor: 'rgba(240, 138, 126, 0.12)',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: theme.colors.error,
    paddingVertical: 14,
    paddingHorizontal: 12,
  },

  logoutButtonText: {
    color: theme.colors.error,
    fontSize: 13,
    fontWeight: '900',
    textAlign: 'center',
  },

  statusCard: {
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.colors.error,
    padding: 14,
    marginBottom: 8,
  },

  statusTitle: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: '900',
    marginBottom: 4,
  },

  statusText: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '700',
  },

  ghostedButton: {
    opacity: 0.38,
  },

  ghostedButtonText: {
    opacity: 0.75,
  },

  buttonPressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.92,
  },

  buttonDisabled: {
    opacity: 0.5,
  },
})
