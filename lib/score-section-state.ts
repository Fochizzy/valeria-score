export type ScoreSectionTitle = 'Resources' | 'Equipment' | 'Counts' | 'Points'

type ScoreSectionKey = 'resources' | 'equipment' | 'counts' | 'points'

type ScoreSectionItem = {
  section: ScoreSectionKey
}

export function getScoreSectionAccent(title: ScoreSectionTitle) {
  switch (title) {
    case 'Resources':
      return {
        borderColor: '#6D5AE6',
        pillBg: 'rgba(109, 90, 230, 0.16)',
        glow: '#8B5CF6',
      }
    case 'Equipment':
      return {
        borderColor: '#E7C768',
        pillBg: 'rgba(231, 199, 104, 0.14)',
        glow: '#E7C768',
      }
    case 'Counts':
      return {
        borderColor: '#59B7FF',
        pillBg: 'rgba(89, 183, 255, 0.14)',
        glow: '#59B7FF',
      }
    case 'Points':
      return {
        borderColor: '#C084FC',
        pillBg: 'rgba(192, 132, 252, 0.14)',
        glow: '#C084FC',
      }
  }
}

export function groupVisibleScoreStats<T extends ScoreSectionItem>(items: T[]) {
  return {
    resources: items.filter((item) => item.section === 'resources'),
    equipment: items.filter((item) => item.section === 'equipment'),
    counts: items.filter((item) => item.section === 'counts'),
    points: items.filter((item) => item.section === 'points'),
  }
}
