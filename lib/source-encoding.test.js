import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

// UTF-8 text that was read as Windows-1252 and saved again turns each
// multi-byte character into two to four junk characters: the arrow U+2192
// becomes U+00E2 U+2020 U+2019, the multiplication sign U+00C3 U+2014, an
// emoji starts U+00F0 U+0178. They render as garbage on screen, so fail fast
// if any source file picks one up. (Every example in this file is an escape,
// so the file never matches itself.)

// How cp1252 shows a UTF-8 continuation byte (0x80-0xBF): U+0080-U+00BF,
// plus exactly the characters cp1252 places at 0x80-0x9F. Listed one by one,
// not as ranges, so real letters such as U+015F (Romanian, Turkish) are not
// mistaken for junk.
const CONTINUATION = String.raw`[\u0080-\u00bf\u0152\u0153\u0160\u0161\u0178\u017d\u017e\u0192\u02c6\u02dc\u2013\u2014\u2018-\u201a\u201c-\u201e\u2020-\u2022\u2026\u2030\u2039\u203a\u20ac\u2122]`

const MOJIBAKE_PATTERN = new RegExp(
  [
    // Two-byte characters: Latin-1 symbols and accents (lead U+00C2/U+00C3),
    // Latin Extended-A such as Polish or Turkish letters (U+00C4/U+00C5),
    // Greek (U+00CE/U+00CF).
    String.raw`[\u00c2-\u00c5\u00ce\u00cf]` + CONTINUATION,
    // Arrows, dashes, smart quotes: lead U+00E2. One continuation is enough,
    // since U+00E2 before any of these is never real text.
    String.raw`\u00e2` + CONTINUATION,
    // Any other three-byte character (CJK, the byte-order mark): two
    // continuations, which keeps an accented letter before a dash clean.
    String.raw`[\u00e0-\u00ef]` + CONTINUATION + CONTINUATION,
    // Four-byte characters, emoji above all.
    String.raw`[\u00f0-\u00f4]` + CONTINUATION + CONTINUATION + CONTINUATION,
    String.raw`\u00f0\u0178`,
  ].join('|')
)

const SOURCE_DIRS = ['app', 'components', 'constants', 'data', 'lib']
const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js'])

function listSourceFiles(dir) {
  const files = []

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const entryPath = path.join(dir, entry.name)

    if (entry.isDirectory()) {
      files.push(...listSourceFiles(entryPath))
    } else if (SOURCE_EXTENSIONS.has(path.extname(entry.name))) {
      files.push(entryPath)
    }
  }

  return files
}

test('source files contain no mis-decoded UTF-8 (mojibake)', () => {
  const offenders = []

  for (const dir of SOURCE_DIRS) {
    for (const filePath of listSourceFiles(path.join(process.cwd(), dir))) {
      const lines = fs.readFileSync(filePath, 'utf8').split('\n')

      lines.forEach((line, index) => {
        const match = line.match(MOJIBAKE_PATTERN)

        if (match) {
          offenders.push(
            `${path.relative(process.cwd(), filePath)}:${index + 1} ${JSON.stringify(match[0])}`
          )
        }
      })
    }
  }

  assert.deepEqual(offenders, [])
})

test('the mojibake check recognises mis-decoded text and leaves real text alone', () => {
  const mangled = [
    'Open \u00e2\u2020\u2019', // arrow
    'it\u00e2\u20ac\u2122s', // curly apostrophe
    '\u00c3\u2014 2', // multiplication sign
    'Caf\u00c3\u00a9', // e acute
    '\u00f0\u0178\u2018\u2018 Winner', // crown emoji
    '\u00cf\u0192 spread', // sigma
    '\u00ce\u201d score', // Delta
    '12\u00c2\u00b0', // degree sign
    'Next \u00e2\u017e\u00a1', // right-arrow emoji (0x9E continuation)
    '\u00c5\u017eahin', // S cedilla (0x9E continuation)
    '\u00c5\u0081ukasz', // L stroke (undefined 0x81 read as a C1 control)
    '\u00ef\u00bb\u00bfimport', // byte-order mark
  ]
  const clean = [
    'Open \u2192',
    'Couldn\u2019t load saved score',
    '\u00d7 2',
    'Caf\u00e9',
    '\u{1F451} Winner',
    '\u03c3 spread',
    '\u0394 score',
    '12\u00b0',
    'Sir Gustavo the Wrathborn',
    'Next \u27a1',
    '\u015eahin',
    '\u0141ukasz',
    'C\u00e2\u015ftig\u0103tor', // Romanian "winner"
    'K\u00e2\u015fif',
    'Caf\u00e9\u2014open',
  ]

  for (const text of mangled) assert.match(text, MOJIBAKE_PATTERN)
  for (const text of clean) assert.doesNotMatch(text, MOJIBAKE_PATTERN)
})
