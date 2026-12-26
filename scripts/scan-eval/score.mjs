// Compares readings with labels. Pure, so that it can be tested without photos.
import {
  isStarterName,
  nameSimilarity,
} from '../../supabase/functions/_shared/tableau/names.ts'
import { resolveCard } from '../../lib/scan/resolve-card.ts'

const KINDS = ['citizen', 'monster', 'domain']
const TOKENS = ['gold', 'magic', 'fight', 'vp']

/** Throws on a labels file that would measure the wrong thing. */
export function checkLabels(labels) {
  if (!Array.isArray(labels?.photos) || labels.photos.length === 0) {
    throw new Error('labels: "photos" must be a list with at least one photo')
  }
  const files = new Set()
  labels.photos.forEach((photo, index) => {
    const where = `labels: photo ${index + 1}`
    if (typeof photo.file !== 'string' || !photo.file) throw new Error(`${where} needs a "file"`)
    if (files.has(photo.file)) throw new Error(`${where} lists a file twice`)
    files.add(photo.file)
    if (!Array.isArray(photo.cards)) throw new Error(`${where} needs a "cards" list`)
    const seen = new Set()
    photo.cards.forEach((card, position) => {
      const which = `${where}, card ${position + 1}`
      if (!KINDS.includes(card.kind)) throw new Error(`${which}: kind must be ${KINDS.join(', ')}`)
      if (typeof card.name !== 'string' || !card.name) throw new Error(`${which} needs a "name"`)
      if (!Number.isInteger(card.count) || card.count < 1) {
        throw new Error(`${which}: count must be 1 or more`)
      }
      const key = `${card.kind}|${card.name.toLowerCase()}|${Boolean(card.starter)}`
      if (seen.has(key)) throw new Error(`${which}: add all copies of one card into one entry`)
      seen.add(key)
    })
    for (const key of TOKENS) {
      const value = photo.tokens?.[key] ?? null
      if (value !== null && (!Number.isInteger(value) || value < 0)) {
        throw new Error(`${where}: ${key} must be a whole number, or null when not in the photo`)
      }
    }
  })
  return labels.photos
}

const isStarter = (card) =>
  card.kind === 'citizen' &&
  isStarterName(card.name) &&
  Object.values(card.symbols).every((value) => value === 0)

/**
 * One result per labeled card name, and one per name that was read but is not
 * there. `silent` means wrong with nothing for the player to check.
 */
export function comparePhoto(label, reading) {
  // The same catalog step as in the app.
  const read = reading.cards
    .filter((card) => card.kind !== 'duke')
    .map((card) => {
      const { card: resolved } = resolveCard(card)
      const asked = ['kind', 'count'].some((field) => resolved.unsure.includes(field))
      // An open symbol on a Peasant or Knight decides whether it is a starter.
      const open = isStarterName(resolved.name) && resolved.unsure.includes('symbols')
      return { ...resolved, starter: isStarter(resolved), asked: asked || open, used: false }
    })
  const photoAsked = reading.problem !== null

  const results = label.cards.map((card) => {
    const mine = read.filter(
      (each) =>
        !each.used &&
        each.name !== null &&
        (each.kind === card.kind || each.kind === 'unknown') &&
        each.starter === Boolean(card.starter) &&
        nameSimilarity(each.name, card.name) >= 0.84
    )
    mine.forEach((each) => (each.used = true))
    const count = mine.reduce((sum, each) => sum + each.count, 0)
    const right = count === card.count && mine.every((each) => each.kind === card.kind)
    const asked = photoAsked || mine.some((each) => each.asked)
    return { kind: card.kind, name: card.name, expected: card.count, count, right, asked }
  })

  for (const card of read) {
    if (card.used) continue
    // A stack whose name could not be read can still have the right count: it
    // stands for a missed label of the same kind and count, once.
    const missed =
      card.name === null &&
      results.find(
        (each) => each.kind === card.kind && each.count === 0 && each.expected === card.count
      )
    if (missed) {
      Object.assign(missed, { count: card.count, right: true, asked: missed.asked || card.asked })
      continue
    }
    results.push({
      kind: card.kind === 'unknown' ? 'citizen' : card.kind,
      name: card.name,
      expected: 0,
      count: card.count,
      right: false,
      asked: photoAsked || card.asked,
    })
  }

  const { tokens } = reading
  const doubtful = (key) =>
    !tokens.certain && (!tokens.unsure?.length || tokens.unsure.includes(key))
  const tokenResults = label.tokens
    ? TOKENS.map((key) => {
        const expected = label.tokens[key] ?? null
        return {
          kind: 'token',
          name: key,
          expected,
          count: tokens[key],
          right: tokens[key] === expected,
          // The app asks for a token it did not see; it never takes it as zero.
          asked: photoAsked || tokens[key] === null || doubtful(key),
        }
      })
    : []

  return [...results, ...tokenResults].map((each) => ({
    ...each,
    silent: !each.right && !each.asked,
  }))
}

/** 95% Wilson score interval for `hits` out of `total`. */
export function wilson(hits, total, z = 1.96) {
  if (total === 0) return [0, 1]
  const share = hits / total
  const scale = 1 + (z * z) / total
  const middle = share + (z * z) / (2 * total)
  const spread = z * Math.sqrt((share * (1 - share)) / total + (z * z) / (4 * total * total))
  return [Math.max(0, (middle - spread) / scale), Math.min(1, (middle + spread) / scale)]
}

export function summarize(results) {
  const summary = (list) => ({
    total: list.length,
    right: list.filter((each) => each.right).length,
    wrong: list.filter((each) => !each.right).length,
    silent: list.filter((each) => each.silent).length,
    asked: list.filter((each) => each.asked).length,
  })
  return {
    cards: summary(results.filter((each) => each.kind !== 'token')),
    kinds: Object.fromEntries(
      [...KINDS, 'token'].map((kind) => [
        kind,
        summary(results.filter((each) => each.kind === kind)),
      ])
    ),
  }
}
