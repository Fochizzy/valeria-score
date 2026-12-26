// "import { MaterialCommunityIcons } from '@expo/vector-icons'" loads the
// glyph tables of all fifteen icon sets, about 450 KB of script. Import just
// the named set instead: '@expo/vector-icons/MaterialCommunityIcons'.
function importIconSetsDirectly({ types: t }) {
  return {
    name: 'import-icon-sets-directly',
    visitor: {
      ImportDeclaration(path) {
        if (path.node.source.value !== '@expo/vector-icons') return

        const sets = path.node.specifiers
        const canSplit = sets.every(
          (set) => t.isImportSpecifier(set) && /^[A-Z]/.test(set.imported.name) && set.imported.name !== 'IconSet'
        )
        if (!canSplit || path.node.importKind === 'type') return

        path.replaceWithMultiple(
          sets.map((set) =>
            t.importDeclaration(
              [t.importDefaultSpecifier(t.identifier(set.local.name))],
              t.stringLiteral(`@expo/vector-icons/${set.imported.name}`)
            )
          )
        )
      },
    },
  }
}

module.exports = function (api) {
  api.cache(true)

  return {
    presets: ['babel-preset-expo'],
    plugins: [importIconSetsDirectly],
  }
}
