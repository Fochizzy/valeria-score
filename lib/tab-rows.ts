// Explicit pairs keep both columns equal and let each row grow with the text.
export function tabRows<T>(tabs: readonly T[]): T[][] {
  const rows: T[][] = []
  for (let i = 0; i < tabs.length; i += 2) {
    rows.push(tabs.slice(i, i + 2))
  }
  return rows
}
