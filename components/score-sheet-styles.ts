import { StyleSheet } from 'react-native'
import { theme } from '../constants/theme'

// The look of the score sheet, shared by the Score screen and the photo
// review so that the two always match.

export function getSectionAccent(title: string) {
  switch (title) {
    case 'Resources':
      return {
        borderColor: '#6D5AE6',
        pillBg: 'rgba(109, 90, 230, 0.16)',
        glow: '#8B5CF6',
      }
    case 'Symbols':
      return {
        borderColor: '#E7C768',
        pillBg: 'rgba(231, 199, 104, 0.14)',
        glow: '#E7C768',
      }
    case 'Monster Symbols':
      return {
        borderColor: '#F59E0B',
        pillBg: 'rgba(245, 158, 11, 0.16)',
        glow: '#F59E0B',
      }
    case 'Counts':
      return {
        borderColor: '#59B7FF',
        pillBg: 'rgba(89, 183, 255, 0.14)',
        glow: '#59B7FF',
      }
    case 'Points on Cards':
      return {
        borderColor: '#C084FC',
        pillBg: 'rgba(192, 132, 252, 0.14)',
        glow: '#C084FC',
      }
    default:
      return {
        borderColor: theme.colors.border,
        pillBg: 'rgba(255,255,255,0.04)',
        glow: '#8B5CF6',
      }
  }
}

export const scoreSheetStyles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },

  content: {
    padding: 10,
    paddingBottom: 16,
    // Android 16 ignores the portrait lock on large screens (>=600dp), so
    // this sheet can render in tablet landscape. Cap and center the column
    // instead of smearing rows across the full width.
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },

  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 10,
  },

  titleTextWrap: {
    flex: 1,
    minWidth: 0,
  },

  titleText: {
    ...theme.typography.headline,
    fontSize: 26,
  },

  titleSubtitle: {
    color: theme.colors.textSecondary,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 2,
  },

  // Saved/unsaved chip beside the page title. Replaces the old full-width
  // "SAVED / Not saved yet" banner.
  savedChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    maxWidth: 160,
  },

  savedChipSaved: {
    backgroundColor: 'rgba(112, 215, 165, 0.16)',
    borderColor: theme.colors.success,
  },

  savedChipUnsaved: {
    backgroundColor: 'rgba(231, 199, 104, 0.14)',
    borderColor: theme.colors.gold,
  },

  savedChipText: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.4,
  },

  savedChipTextSaved: {
    color: theme.colors.success,
  },

  savedChipTextUnsaved: {
    color: theme.colors.gold,
  },

  statusCard: {
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 14,
    marginBottom: 12,
  },

  statusTitle: {
    color: theme.colors.text,
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 4,
  },

  statusText: {
    color: theme.colors.textMuted ?? '#B8A8D4',
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 17,
  },

  errorCard: {
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#F59E0B',
    padding: 14,
    marginBottom: 12,
    ...theme.shadow.card,
  },

  errorTitle: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '900',
    marginBottom: 4,
  },

  errorText: {
    color: theme.colors.textMuted ?? '#B8A8D4',
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 17,
  },

  inlineButtons: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },

  primaryInlineButton: {
    flex: 1,
    backgroundColor: theme.colors.accent,
    borderRadius: 16,
    paddingVertical: 12,
    ...theme.shadow.glow,
  },

  primaryInlineButtonText: {
    color: theme.colors.background,
    fontSize: 13,
    fontWeight: '900',
    textAlign: 'center',
  },

  lockedBlock: {
    opacity: 0.55,
  },

  sectionCard: {
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: 22,
    borderWidth: 1,
    // Tightened to 10/8 (down from earlier 14/12) so the page feels less padded
    // without losing the section grouping.
    padding: 10,
    marginBottom: 8,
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
    fontSize: 16,
    fontWeight: '900',
  },

  sectionRows: {
    gap: 8,
  },

  sectionFormula: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },

  sectionFormulaLabel: {
    color: theme.colors.textMuted,
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },

  selectedDukeCard: {
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: 22,
    padding: 10,
    borderWidth: 1,
    borderColor: theme.colors.borderAccent ?? theme.colors.accent,
    marginBottom: 12,
    ...theme.shadow.card,
  },

  selectedDukeTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginTop: 6,
  },

  // Square (rounded-corner) card thumb — kept square here and matched on the
  // tier list so duke art looks consistent across the app.
  dukeThumbWrap: {
    width: 108,
    height: 108,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: theme.colors.backgroundAlt,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    shadowColor: '#A78BFA',
    shadowOpacity: 0.14,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
    elevation: 3,
  },

  // Live total inlined beside the duke name — no separate Live Total pill.
  selectedNameRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 6,
  },

  selectedNameRowCompact: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 4,
  },

  selectedLiveTotal: {
    alignItems: 'flex-end',
    minWidth: 60,
  },

  selectedLiveTotalCompact: {
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: 6,
  },

  selectedLiveTotalLabel: {
    color: theme.colors.textMuted ?? '#C5B7E2',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },

  selectedLiveTotalValue: {
    color: theme.colors.text,
    fontSize: 24,
    lineHeight: 26,
    fontWeight: '900',
    marginTop: 1,
  },

  dukeThumb: {
    width: '100%',
    height: '100%',
  },

  selectedDukeMeta: {
    flex: 1,
    minWidth: 0,
  },

  selectedLabel: {
    color: theme.colors.textMuted ?? '#A99BC8',
    fontSize: 10,
    fontWeight: '700',
    marginBottom: 4,
    textTransform: 'uppercase',
    letterSpacing: 0.7,
  },

  selectedName: {
    color: theme.colors.text,
    fontSize: 20,
    fontWeight: '900',
    flex: 1,
    minWidth: 0,
  },

  selectedNameCompact: {
    flex: 0,
  },

  changeDukeButton: {
    backgroundColor: theme.colors.surfaceRaised,
    borderRadius: 16,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignSelf: 'stretch',
  },

  changeDukeButtonText: {
    color: theme.colors.text,
    fontSize: 13,
    fontWeight: '900',
    textAlign: 'center',
  },

  totalShell: {
    backgroundColor: theme.colors.surfaceAlt,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: theme.colors.borderAccent ?? theme.colors.border,
    padding: 12,
    marginBottom: 12,
    ...theme.shadow.card,
  },

  // Bordered primary button on top of the Total Score banner background —
  // no white fill so it nests inside the banner instead of competing with it.
  saveCompareButton: {
    marginTop: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.18)',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.55)',
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },

  saveCompareButtonCompact: {
    marginTop: 0,
  },

  saveCompareButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.3,
    textAlign: 'center',
  },

  buttonPressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.92,
  },

  buttonDisabled: {
    opacity: 0.5,
  },
})
