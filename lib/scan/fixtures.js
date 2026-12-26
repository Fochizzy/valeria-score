// Model output for a made-up table, in the shape of TABLEAU_SCHEMA.
export const none = { worker: 0, soldier: 0, shadow: 0, holy: 0 }

export const modelCard = (kind, name, count, extra = {}) => ({
  box: [0, 0, 100, 100],
  kind,
  name,
  count,
  symbols: none,
  points: null,
  monster_type: null,
  unsure: [],
  doubt: null,
  ...extra,
})

const at = (left, top) => ({ box: [left, top, left + 100, top + 140] })
// n cards side by side, each showing a strip of 20% of a card
const fan = (left, top, n) => ({ box: [left, top, left + 80 + 20 * n, top + 140] })

export const tableOutput = () => ({
  problem: null,
  cards: [
    modelCard('citizen', 'Cleric', 4, { ...fan(0, 0, 4), symbols: { ...none, holy: 1 } }),
    modelCard('citizen', 'Rogue', 2, { ...fan(170, 0, 2), symbols: { ...none, shadow: 1 } }),
    modelCard('citizen', 'Peasant', 1, at(300, 0)),
    modelCard('citizen', 'Peasant', 2, { ...fan(410, 0, 2), symbols: { ...none, worker: 1 } }),
    modelCard('citizen', 'Knight', 1, at(540, 0)),
    modelCard('citizen', 'Knight', 5, { ...fan(650, 0, 5), symbols: { ...none, soldier: 1 } }),
    modelCard('monster', 'Goblin King', 1, { ...at(0, 200), points: 4, monster_type: 'boss' }),
    modelCard('monster', 'Goblin Bomber', 1, { ...at(110, 200), points: 3, monster_type: 'warden' }),
    modelCard('domain', 'Foxgrove Palisade', 1, {
      ...at(220, 200),
      points: 3,
      symbols: { ...none, soldier: 1, shadow: 1 },
    }),
    modelCard('domain', 'Halfpenny Hill', 1, {
      ...at(330, 200),
      points: 2,
      symbols: { ...none, worker: 3 },
    }),
    modelCard('duke', 'Waryn, Lord of Rogues', 1, at(440, 200)),
  ],
  tokens: [
    { box: [600, 200, 650, 250], kind: 'gold', total: 5, unsure: false, doubt: null },
    { box: [600, 260, 650, 300], kind: 'magic', total: 2, unsure: false, doubt: null },
    { box: [600, 310, 650, 350], kind: 'fight', total: 0, unsure: false, doubt: null },
    { box: [600, 360, 650, 400], kind: 'vp', total: 7, unsure: false, doubt: null },
  ],
})

export const SIZE = { width: 1000, height: 500 }
