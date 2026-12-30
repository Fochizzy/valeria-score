const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const pickerPath = path.join(__dirname, '..', 'components', 'DukePicker.tsx')
const pickerSource = fs.readFileSync(pickerPath, 'utf8')
const dukeSelectPath = path.join(__dirname, '..', 'app', 'duke-select.tsx')
const dukeSelectSource = fs.readFileSync(dukeSelectPath, 'utf8')
const logoAssetPath = path.join(__dirname, '..', 'assets', 'Valeria_Only.png')

function runCheck(name, check) {
  try {
    check()
    console.log(`PASS ${name}`)
  } catch (error) {
    console.error(`FAIL ${name}`)
    throw error
  }
}

runCheck('DukePicker uses a footer label instead of overlaying the duke name on the art', () => {
  assert.match(pickerSource, /<View style=\{styles\.cardFooter\}>/)
  assert.ok(
    !pickerSource.includes('styles.scrim'),
    'expected DukePicker to stop rendering an image scrim overlay',
  )
  assert.ok(
    !pickerSource.includes('styles.textWrap'),
    'expected DukePicker to stop rendering an overlay label wrapper',
  )
})

runCheck('DukePicker does not include pasted style objects inside the JSX tree', () => {
  const selectedBadgeMatches = pickerSource.match(/selectedBadge:\s*\{/g) ?? []

  assert.equal(
    selectedBadgeMatches.length,
    1,
    'expected a single selectedBadge style definition',
  )
  assert.match(pickerSource, /<View style=\{styles\.selectedBadge\}>/)
})

runCheck('duke-select keeps the two-step picker and confirm flow', () => {
  assert.match(dukeSelectSource, /const \[selectedSlug, setSelectedSlug\] = useState/)
  assert.match(dukeSelectSource, /const valeriaLogo = require\('\.\.\/assets\/Valeria_Only\.png'\)/)
  assert.match(dukeSelectSource, /<Text style=\{styles\.heroTitle\}>Pick Your Duke<\/Text>/)
  assert.match(dukeSelectSource, /<Image source=\{valeriaLogo\} style=\{styles\.heroLogo\} resizeMode="contain" \/>/)
  assert.match(dukeSelectSource, /<Text style=\{styles\.secondaryButtonText\}>Change<\/Text>/)
  assert.match(dukeSelectSource, /<Text style=\{styles\.primaryButtonText\}>Use Duke<\/Text>/)
  assert.ok(
    !dukeSelectSource.includes('countPill'),
    'expected duke-select to remove the top-right duke count badge',
  )
  assert.match(
    dukeSelectSource,
    /heroLogo:\s*\{[\s\S]*width:\s*'75%'[\s\S]*aspectRatio:\s*1390 \/ 610/,
  )
  assert.match(
    dukeSelectSource,
    /contentContainerStyle=\{\[[\s\S]*styles\.content,[\s\S]*paddingTop:\s*insets\.top \+ 8,[\s\S]*paddingBottom:\s*insets\.bottom \+ 24,/,
  )
})

runCheck('the chosen Valeria logo asset is present in this checkout', () => {
  assert.ok(fs.existsSync(logoAssetPath), 'expected assets/Valeria_Only.png to exist')
})
