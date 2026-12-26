const fs = require('fs')
const path = require('path')

// Drawn for this app, not taken from the game, so art-free builds keep them.
const ORIGINAL_DIRS = ['nav', 'artfree']

/** The file an art-free build uses in place of an image under assets/. */
function artFreeAssetPath(assetsDir, filePath) {
  const relative = path.relative(assetsDir, filePath)
  const outside = relative.startsWith('..') || path.isAbsolute(relative)

  if (outside || ORIGINAL_DIRS.includes(relative.split(path.sep)[0])) return filePath

  const standIn = path.join(assetsDir, 'artfree', relative)

  if (!fs.existsSync(standIn)) {
    throw new Error(
      `EXPO_PUBLIC_CARD_ART=off, but assets/${relative} has no stand-in at assets/artfree/${relative}. ` +
        'Add one in scripts/store/build-artfree-assets.mjs and run: npm run build:artfree'
    )
  }

  return standIn
}

module.exports = { artFreeAssetPath }
