import type { DukeCard, StatKey } from '../../data/cards.ts'
import { calculateLineItems, calculateTotalScore, normalizeScoreInputs } from '../scoring.ts'
import type { Check, DukeSuggestion, FieldStatus, ScoreSuggestion } from './types.ts'

const TOKEN_KEYS: StatKey[] = ['gold', 'fight', 'magic', 'vp']

export type ReviewLine = {
  key: StatKey
  value: number
  multiplier: number
  points: number
  status: FieldStatus
}

/** The one thing the player is asked now. */
export type ReviewStep =
  | { type: 'duke'; suggested: DukeSuggestion | null }
  | { type: 'check'; check: Check }
  | { type: 'number'; key: StatKey }
  /** A photo still has to be read. */
  | { type: 'wait' }
  | { type: 'save' }

/** The numbers every duke scores, so they can be entered before the photo is read. */
export const ALWAYS_SCORED_TOKENS: readonly StatKey[] = TOKEN_KEYS

/**
 * What the player sees and still has to answer. Numbers they entered replace
 * the photo's. Nothing with an open question counts as settled, and the score
 * can only be saved once nothing is open.
 */
export function buildScanReview({
  duke,
  dukeConfirmed,
  detectedDuke,
  suggestion,
  entered,
  isWaiting = false,
  isTyping = false,
}: {
  duke: DukeCard | null
  dukeConfirmed: boolean
  detectedDuke: DukeSuggestion | null
  suggestion: ScoreSuggestion | null
  entered: Partial<Record<StatKey, number>>
  /** Photos are not read yet, so card counts are not asked for. */
  isWaiting?: boolean
  /** The player chose to type everything. */
  isTyping?: boolean
}) {
  const inputs = normalizeScoreInputs({ ...suggestion?.inputs, ...entered })
  const isEntered = (key: StatKey) => entered[key] !== undefined
  const statusOf = (key: StatKey): FieldStatus =>
    isEntered(key) ? 'sure' : suggestion?.fields[key] ?? 'missing'

  const lines: ReviewLine[] = duke
    ? calculateLineItems(duke, inputs)
        .filter((item) => item.multiplier > 0)
        .map((item) => ({
          key: item.key,
          value: item.input,
          multiplier: item.multiplier,
          points: item.total,
          status: statusOf(item.key),
        }))
    : []
  const scored = duke ? lines.map((line) => line.key) : TOKEN_KEYS

  // Answering "how much gold?" from nothing is a number to enter, not a
  // question with likely answers.
  const checks = (suggestion?.checks ?? []).filter(
    (check) =>
      !(check.kind === 'token' && check.suggestedOptionId === null) &&
      (check.affects.length === 0 ||
        check.affects.some((key) => scored.includes(key) && !isEntered(key)))
  )
  const coveredByCheck = new Set(checks.flatMap((check) => check.affects))
  const missing = [
    ...TOKEN_KEYS,
    ...lines.map((line) => line.key).filter((key) => !TOKEN_KEYS.includes(key)),
  ].filter(
    (key) => scored.includes(key) && statusOf(key) !== 'sure' && !coveredByCheck.has(key)
  )
  const asked = isWaiting && !isTyping ? missing.filter((key) => TOKEN_KEYS.includes(key)) : missing
  // Numbers typed by hand are complete without the photo.
  const isPhotoNeeded = isWaiting && scored.some((key) => !isEntered(key))

  const isOtherDuke = Boolean(duke && detectedDuke && detectedDuke.slug !== duke.slug)
  const step: ReviewStep =
    (!duke && !isWaiting) || (!duke && isTyping) || (isOtherDuke && !dukeConfirmed)
      ? { type: 'duke', suggested: detectedDuke }
      : checks[0]
        ? { type: 'check', check: checks[0] }
        : asked[0]
          ? { type: 'number', key: asked[0] }
          : isPhotoNeeded || !duke
            ? { type: 'wait' }
            : { type: 'save' }

  return {
    inputs,
    lines,
    checks,
    missing,
    step,
    total: duke ? calculateTotalScore(duke, inputs) : 0,
    /** The checks can be accepted together: each one has a likely answer. */
    canAcceptAll:
      checks.length > 2 && checks.every((check) => check.suggestedOptionId !== null),
    unsettled: scored.filter((key) => statusOf(key) !== 'sure'),
  }
}
