type DukeSearchOption = {
  slug: string
  name: string
}

/**
 * Other names that lead to a duke: spellings the app used before, and
 * alternate dukes whose scoring is identical (docs/duke-scoring-check.md).
 */
const DUKE_ALIASES: Record<string, string[]> = {
  aguilar_the_gilded_knight: ['Ho-Kai the Collector'],
  drakkenstrike: ['Jarl Lants Matgar'],
  elysium_the_allsmith: ['Elysium the Allsmith'],
  gurika_the_guardian: ['Gurika the Guardian', 'Maria the Fortunate'],
  pascal_the_gray_hunter: ['Lady Anima'],
  sir_roberts_of_stoneblood: ["Zak'ri the Protector"],
  waybright_the_wise: ['Rhado the Game Master'],
}

// Phones type curly apostrophes, and players leave them and hyphens out.
function normalize(text: string) {
  return text.trim().toLowerCase().replace(/['\u2018\u2019`-]/g, '')
}

/**
 * The other printed name that made a duke match, or null when the duke's own
 * name matches. Lets a list say why "Ho-Kai" finds Aguilar.
 */
export function getMatchedDukeAlias(duke: DukeSearchOption, query: string) {
  const normalizedQuery = normalize(query)
  if (!normalizedQuery || normalize(duke.name).includes(normalizedQuery)) return null

  return (
    DUKE_ALIASES[duke.slug]?.find((alias) => normalize(alias).includes(normalizedQuery)) ?? null
  )
}

export function filterDukesByQuery<T extends DukeSearchOption>(dukes: T[], query: string) {
  const normalizedQuery = normalize(query)

  if (!normalizedQuery) {
    return dukes
  }

  return dukes.filter(
    (duke) =>
      normalize(duke.name).includes(normalizedQuery) || getMatchedDukeAlias(duke, query) !== null
  )
}
