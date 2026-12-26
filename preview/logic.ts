// What the preview page takes from the app, unchanged: scoring, the photo
// prompt, validation, merging and checks. Only the way of asking differs: the
// page asks through the viewer's own Claude, the app through read-tableau.
import QRCode from 'qrcode/lib/core/qrcode'
import SvgRenderer from 'qrcode/lib/renderer/svg-tag'

import { KNOWN_CARD_NAMES } from '../supabase/functions/_shared/tableau/catalog.ts'
import { buildSystemPrompt, TABLEAU_SCHEMA } from '../supabase/functions/_shared/tableau/prompt.ts'
import { SYMBOL_SHEET_JPEG } from '../supabase/functions/_shared/tableau/symbol-sheet.ts'

export { cards } from '../data/cards.ts'
export { getStatsForCard } from '../data/statMeta.ts'
export { calculateLineItems, calculateTotalScore, createEmptyInputs, getResourceGroups, getRuleText } from '../lib/scoring.ts'
export { addReading, applyCheckAnswer, changeDuke, removeReading, toScoreSuggestion } from '../lib/scan/index.ts'
export { validateReading } from '../supabase/functions/_shared/tableau/validate.ts'

export function symbolSheet(): Blob {
  const bytes = Uint8Array.from(atob(SYMBOL_SHEET_JPEG), (c) => c.charCodeAt(0))
  return new Blob([bytes], { type: 'image/jpeg' })
}

/** The app's prompt plus how the pictures are laid out on this page. */
export function previewPrompt(size: { width: number; height: number }, closeUps: number) {
  const extra = closeUps
    ? ` Images 3 to ${closeUps + 2} are overlapping close-ups of that same photo (top left, top right, bottom left, bottom right). Use them only to see small symbols and card edges clearly. They show no additional cards, so never count a card from a close-up again.`
    : ''
  return `${buildSystemPrompt(KNOWN_CARD_NAMES)}

The first image is the reference strip of symbols. Image 2 is the player's whole photo, ${size.width} x ${size.height} pixels; give every box in those pixels.${extra}

Report every card and token in the photo. Reply with only one JSON object that follows this JSON schema:
${JSON.stringify(TABLEAU_SCHEMA)}`
}

export function qrSvg(text: string): string {
  return SvgRenderer.render(QRCode.create(text, { errorCorrectionLevel: 'M' }), { margin: 0 })
}
