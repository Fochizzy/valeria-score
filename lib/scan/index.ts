// Photo scoring without any UI or network. Import `readTableau` from
// './client.ts': it needs the Supabase client, which this file must not.
export * from './types.ts'
export { PHOTO_LIMITS, targetPhotoSize } from './photo-size.ts'
export { detectDuke } from './duke.ts'
export { resolveCard } from './resolve-card.ts'
export { mergeReadings } from './merge.ts'
export {
  acceptAllChecks,
  addReading,
  applyCheckAnswer,
  changeDuke,
  removeReading,
  replaceReading,
  setRemainingTokensToZero,
  toScoreSuggestion,
  undoCheckAnswer,
} from './suggestion.ts'
