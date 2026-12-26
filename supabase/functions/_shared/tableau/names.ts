// Comparing card names that were read from photos. Pure.

export function normalizeName(name: string) {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

/** 1 for the same name, 0 for nothing in common. */
export function nameSimilarity(first: string, second: string) {
  const a = normalizeName(first)
  const b = normalizeName(second)
  if (!a || !b) return 0
  if (a === b) return 1

  let previous = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i]
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      )
    }
    previous = current
  }
  return 1 - previous[b.length] / Math.max(a.length, b.length)
}

// Starting cards have no symbol. Citizens you can hire share some of the names.
const STARTERS = ['Peasant', 'Knight', 'Herald', 'Coxswain', 'Margrave']

export function isStarterName(name: string | null) {
  return name !== null && STARTERS.some((starter) => nameSimilarity(starter, name) >= 0.84)
}
