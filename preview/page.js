{
  const C = window.CONTENT
  const $ = (id) => document.getElementById(id)
  const el = (tag, props = {}, ...kids) => {
    const node = Object.assign(document.createElement(tag), props)
    node.append(...kids.filter((kid) => kid != null))
    return node
  }
  const store = {
    get(key) { try { return JSON.parse(localStorage.getItem(key)) } catch { return null } },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)) } catch {} },
  }

  // ---------- Photo score ----------
  let photos = [] // { url, blob }
  let suggestion = null
  let manual = {} // numbers the player typed; these win
  let taps = 0
  let busy = false
  const duke = $('duke')
  for (const card of VS.cards) duke.append(new Option(card.name, card.slug))
  duke.value = store.get('duke') ?? VS.cards[0].slug
  if (!duke.value) duke.selectedIndex = 0

  const card = () => VS.cards.find((c) => c.slug === duke.value)
  // A number typed below also settles the question about it.
  const openChecks = () => (suggestion?.checks ?? []).filter((check) => !check.affects.length || check.affects.some((key) => manual[key] == null))
  const inputs = () => ({ ...VS.createEmptyInputs(), ...(suggestion?.inputs ?? {}), ...manual })
  const say = (id, text, bad = false) => { $(id).textContent = text; $(id).classList.toggle('err', bad) }

  function renderTotals() {
    const values = inputs()
    const done = !openChecks().length
    const total = VS.calculateTotalScore(card(), values)
    $('total').textContent = $('live').textContent = total + (done ? '' : '?')
    $('taps').textContent = `${total} ${total === 1 ? 'pt' : 'pts'}${done ? '' : ' · checks open'}${taps ? ` · ${taps} taps so far` : ''}`
  }

  // Same sections, colors, icons and steppers as the app's Score screen.
  const ICON = { gold: 'gold', magic: 'mana', fight: 'fight', vp: 'vp1', hammer: 'hammer', helmet: 'helmet', key: 'key', holy: 'holy', citizenCount: 'citizen', monstersCount: 'monsters', monsterPoints: 'monsters_points', domainPoints: 'domain_points', bossCount: 'boss', lieutenantCount: 'second', beastCount: 'claw', minionCount: 'minion', domainCount: 'domain' }
  const icon = (key) => el('img', { src: `icons/${ICON[key]}.png`, alt: '' })
  const SECTIONS = [['resources', 'Resources', '#6D5AE6'], ['equipment', 'Symbols', '#E7C768'], ['monsterSymbols', 'Monster Symbols', '#F59E0B'], ['counts', 'Counts', '#59B7FF'], ['points', 'Points on Cards', '#C084FC']]
  const TONE = { vp: '#C084FC', monsterPoints: '#A3A9B8', domainCount: '#70D7A5', domainPoints: '#70D7A5', bossCount: '#FF8D7A', lieutenantCount: '#FF8D7A', beastCount: '#FF8D7A', minionCount: '#FF8D7A', citizenCount: '#7CC5FF' }

  function scoreRow(stat, values) {
    const status = manual[stat.key] != null ? 'sure' : suggestion?.fields[stat.key] ?? 'missing'
    const missing = status === 'missing' && suggestion
    const box = el('input', { type: 'text', inputMode: 'numeric', id: 'in-' + stat.key, value: missing ? '' : values[stat.key], placeholder: '?' })
    box.setAttribute('aria-label', stat.label)
    const put = (n) => { manual[stat.key] = Math.min(999, Math.max(0, n)) }
    box.onfocus = () => { taps++; box.select() }
    box.oninput = () => {
      const n = parseInt(box.value, 10)
      if (box.value.trim() === '') delete manual[stat.key]
      else put(Number.isFinite(n) ? n : 0)
      renderTotals()
    }
    box.onchange = () => { if (suggestion) setTimeout(renderScan, 0) }
    const step = (delta, sign, word) => {
      const button = el('button', { type: 'button', textContent: sign })
      button.setAttribute('aria-label', `${word} ${stat.label}`)
      button.onclick = () => {
        taps++
        put(inputs()[stat.key] + delta)
        box.value = manual[stat.key]
        box.closest('.scoreRow').classList.remove('miss')
        renderTotals()
      }
      return button
    }
    const text = missing ? 'Not seen, add it' : status === 'check' ? 'Check above' : null
    const chip = stat.section === 'resources' ? null : el('span', { className: 'chip', textContent: VS.getRuleText(stat.key, card().multipliers[stat.key]) })
    chip?.style.setProperty('--tone', TONE[stat.key] ?? '#8E72FF')
    return el('div', { className: 'scoreRow' + (missing ? ' miss' : '') }, icon(stat.key),
      el('div', { className: 'rowMeta' }, el('strong', { textContent: stat.label }), chip, text ? el('small', { textContent: text }) : null),
      el('div', { className: 'stepper' }, step(-1, '−', 'Less'), box, step(1, '+', 'More')))
  }

  function renderLines() {
    const values = inputs()
    const stats = VS.getStatsForCard(card().multipliers)
    $('dukeName').textContent = card().name
    $('dukeImg').src = `cards/${card().slug}.webp`
    $('lines').replaceChildren(...SECTIONS.flatMap(([id, title, color]) => {
      const items = stats.filter((stat) => stat.section === id)
      if (!items.length) return []
      const box = el('div', { className: 'card' }, el('div', { className: 'cardHead' }, el('h3', { textContent: title })))
      box.style.borderColor = color
      if (id === 'resources') {
        box.append(el('div', { className: 'formula' }, el('span', { className: 'over', textContent: 'Points' }), ...VS.getResourceGroups(card()).map((group) => {
          const chip = el('span', { className: 'chip' })
          group.keys.forEach((key, i) => chip.append(...(i ? [' + '] : []), icon(key)))
          chip.append(` ÷ ${group.divisor}`)
          return chip
        })))
      }
      box.append(...items.map((stat) => scoreRow(stat, values)))
      return [box]
    }))
    renderTotals()
  }

  function crop(photo, area) {
    const canvas = el('canvas')
    createImageBitmap(photo.blob).then((bitmap) => {
      const pad = 0.04
      const x = Math.max(0, area.x - pad) * bitmap.width
      const y = Math.max(0, area.y - pad) * bitmap.height
      const w = Math.min(bitmap.width - x, (area.w + pad * 2) * bitmap.width)
      const h = Math.min(bitmap.height - y, (area.h + pad * 2) * bitmap.height)
      if (w < 2 || h < 2) return canvas.remove()
      const scale = Math.min(1, 520 / w)
      canvas.width = w * scale
      canvas.height = h * scale
      canvas.getContext('2d').drawImage(bitmap, x, y, w, h, 0, 0, canvas.width, canvas.height)
    }).catch(() => canvas.remove())
    return canvas
  }

  function answer(check, value) {
    taps++
    suggestion = VS.applyCheckAnswer(suggestion, check.id, value)
    renderScan()
  }

  function renderScan() {
    $('clear').hidden = !photos.length
    $('fileLabel').textContent = photos.length ? 'Add another photo' : 'Take or choose a photo'
    $('thumbs').replaceChildren(...photos.map((photo, index) => {
      const remove = el('button', { type: 'button', textContent: 'Remove', disabled: busy })
      remove.onclick = () => {
        taps++
        URL.revokeObjectURL(photo.url)
        photos.splice(index, 1)
        suggestion = photos.length ? VS.removeReading(suggestion, index) : null
        renderScan()
      }
      return el('figure', {}, el('img', { src: photo.url, alt: `Photo ${index + 1}` }), remove)
    }))
    $('checks').replaceChildren(...openChecks().map((check) => {
      const buttons = check.options.map((option) => {
        const button = el('button', { type: 'button', className: 'btn' + (option.id === check.suggestedOptionId ? ' sug' : ''), textContent: option.label })
        button.onclick = () => (option.action ? (taps++, $('file').click()) : answer(check, { optionId: option.id }))
        return button
      })
      if (check.allowNumber) {
        const other = el('button', { type: 'button', className: 'btn', textContent: 'Other number' })
        other.onclick = () => {
          taps++
          const box = el('input', { type: 'text', inputMode: 'numeric', value: check.currentNumber ?? '' })
          box.style.cssText = 'width:90px;flex:none'
          box.setAttribute('aria-label', check.title)
          const set = el('button', { type: 'button', className: 'btn', textContent: 'Set' })
          set.onclick = () => { const n = parseInt(box.value, 10); if (n >= 0) answer(check, { value: n }) }
          other.replaceWith(box, set)
          box.focus()
        }
        buttons.push(other)
      }
      const photo = check.photoIndex != null ? photos[check.photoIndex] : null
      return el('div', { className: 'check' }, el('h3', { textContent: check.title }), el('p', { textContent: check.reason }),
        photo && check.box ? crop(photo, check.box) : null, el('div', { className: 'row' }, ...buttons))
    }))
    renderLines()
  }

  duke.onchange = () => {
    taps++
    store.set('duke', duke.value)
    if (suggestion) suggestion = VS.changeDuke(suggestion, duke.value)
    renderScan()
  }

  $('clear').onclick = () => {
    photos.forEach((photo) => URL.revokeObjectURL(photo.url))
    photos = []; suggestion = null; manual = {}; taps = 0
    say('scanMsg', 'Cleared.')
    renderScan()
  }

  // Claude shrinks each picture here, so send the whole photo plus four
  // overlapping close-ups to keep small symbols readable.
  async function views(blob, room) {
    const bitmap = await createImageBitmap(blob)
    const cut = (x, y, w, h) => new Promise((resolve) => {
      const scale = Math.min(1, 1568 / Math.max(w, h))
      const canvas = el('canvas', { width: Math.round(w * scale), height: Math.round(h * scale) })
      canvas.getContext('2d').drawImage(bitmap, x, y, w, h, 0, 0, canvas.width, canvas.height)
      canvas.toBlob(resolve, 'image/jpeg', 0.88)
    })
    const { width: W, height: H } = bitmap
    const list = [await cut(0, 0, W, H)]
    if (room >= 5 && Math.max(W, H) > 1400) {
      for (const y of [0, 0.42]) for (const x of [0, 0.42]) list.push(await cut(x * W, y * H, 0.58 * W, 0.58 * H))
    }
    const scale = Math.min(1, 1568 / Math.max(W, H))
    return { list, size: { width: Math.round(W * scale), height: Math.round(H * scale) } }
  }

  const readErrors = {
    not_granted: 'You chose not to let this page use Claude, so it cannot read photos. You can still type the numbers.',
    rate_limited: 'Claude is busy or your limit is reached. Try again in a few minutes, or type the numbers.',
    image_rejected: 'That picture could not be opened. Try a JPEG or PNG.',
    invalid_json: 'The reading came back incomplete. Try the photo again.',
    refused: 'Claude would not read that picture. Try one of just the cards.',
  }

  $('file').onchange = async () => {
    const files = [...$('file').files]
    $('file').value = ''
    if (!files.length || busy) return
    taps += 2 // open the camera or picker, choose or shoot
    busy = true
    $('fileLabel').classList.add('busy')
    const started = performance.now()
    let tick
    try {
      const sample = await claude.use('sample')
      const limits = await sample?.limits().catch(() => null)
      if (!limits?.images) throw { code: 'no_images' }
      for (const [index, file] of files.entries()) {
        const label = files.length > 1 ? `Reading photo ${index + 1} of ${files.length}` : 'Reading your photo'
        const show = () => say('scanMsg', `${label}: ${Math.round((performance.now() - started) / 1000)} seconds. It often takes 20 to 60 here.`)
        show(); clearInterval(tick); tick = setInterval(show, 1000)
        const images = await views(file, limits.images.maxCount - 1)
        const raw = await sample.json(VS.previewPrompt(images.size, images.list.length - 1), { images: [VS.symbolSheet(), ...images.list], modelTier: 'complex', cache: false })
        const reading = VS.validateReading(raw, images.size)
        photos.push({ blob: file, url: URL.createObjectURL(file) })
        suggestion = suggestion ? VS.addReading(suggestion, reading) : VS.toScoreSuggestion([reading], duke.value)
        renderScan()
      }
      const n = suggestion.checks.length
      const seen = suggestion.counts
      say('scanMsg', `Read ${seen.citizens} citizens, ${seen.monsters} monsters, ${seen.domains} domains in ${Math.round((performance.now() - started) / 1000)} seconds. ${n ? `${n} to check.` : 'Nothing to check.'}`)
    } catch (error) {
      say('scanMsg', readErrors[error?.code] ?? (error?.code === 'no_images' ? 'Photo reading is not available in this view. Open the page on claude.ai or in the Claude app, signed in. You can still type the numbers.' : 'The photo could not be read. Try again, or type the numbers.'), true)
    } finally {
      clearInterval(tick)
      busy = false
      $('fileLabel').classList.remove('busy')
      renderScan()
    }
  }
  renderScan()

  // ---------- Fixed words ----------
  $('updated').textContent = C.updated
  $('progRows').replaceChildren(...C.progress.map(([goal, now, left]) => {
    const row = el('tr', {}, el('td', { textContent: goal }), el('td', { textContent: now }), el('td', { textContent: left }))
    row.children[1].dataset.l = 'Now'
    row.children[2].dataset.l = 'Still to prove'
    return row
  }))

  // ---------- Saved answers ----------
  let db = null
  const save = async (path, data) => {
    if (!db) return say('saveState', 'Not saved: this view cannot save. Open the page signed in, or tell Claude in chat.', true)
    try { await db.doc(path).set(data); say('saveState', 'Saved.') }
    catch { say('saveState', 'That did not save. Check your connection and try again.', true) }
  }

  $('dukeList').replaceChildren(...C.dukes.map((item) => {
    const row = el('div', { className: 'row' }, ...item.options.map((text) => {
      const button = el('button', { type: 'button', className: 'btn', textContent: text })
      button.dataset.answer = text
      button.setAttribute('aria-pressed', 'false')
      button.onclick = () => { mark(row, text); save('answers/duke-' + item.id, { answer: text, at: new Date().toISOString() }) }
      return button
    }))
    row.id = 'duke-' + item.id
    return el('div', {}, el('h3', { textContent: item.name }), el('p', { textContent: item.ask }),
      el('div', { className: 'pair' }, ...[['before', 'Before'], ['cards', 'After']].map(([dir, word]) =>
        el('figure', {}, el('img', { src: `${dir}/${item.slug}.webp`, alt: `${item.name}, ${word.toLowerCase()}`, loading: 'lazy' }), el('figcaption', { textContent: word })))), row)
  }))
  function mark(row, text) {
    for (const button of row.children) button.setAttribute('aria-pressed', String(button.dataset.answer === text))
  }

  $('needList').replaceChildren(...C.needs.map((need) => {
    const tick = el('input', { type: 'checkbox', id: 'need-' + need.id })
    const note = el('textarea', { id: 'note-' + need.id, placeholder: 'Answer or note' })
    note.setAttribute('aria-label', 'Note: ' + need.title)
    const send = () => save('answers/need-' + need.id, { done: tick.checked, note: note.value.slice(0, 4000), at: new Date().toISOString() })
    tick.onchange = send
    note.onchange = send
    return el('div', { className: 'need' }, tick, el('div', {},
      el('label', { htmlFor: tick.id, textContent: need.title }), el('p', { textContent: need.why }),
      need.steps ? el('ol', {}, ...need.steps.map((step) => el('li', { textContent: step }))) : null, note))
  }))

  // ---------- Join ----------
  const loadedAt = performance.now()
  let stopSeats = null
  let table = null
  const codeFromHash = () => (/^#join-([A-Z0-9]{6})$/.exec(location.hash) ?? [])[1] ?? null
  const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[n % 31]).join('')
  const myId = store.get('phone') ?? crypto.randomUUID()
  store.set('phone', myId)

  function watch(code) {
    stopSeats?.()
    table = code
    stopSeats = db.collection(`tables/${code}/seats`).onSnapshot((snap) => {
      const seats = snap.docs.map((d) => d.data()).sort((a, b) => a.at - b.at)
      $('seats').replaceChildren(...(seats.length ? seats.map((seat) => el('li', {}, el('span', { textContent: seat.name }), el('span', { className: 'note', textContent: seat.took ? `${seat.took} s to sit down` : 'host' }))) : [el('li', { textContent: 'Nobody seated yet' })]))
    }, () => say('joinMsg', 'Lost the connection to the table. Reload to try again.', true))
  }

  $('open').onclick = async () => {
    if (!db) return say('joinMsg', 'Tables are not available in this view. Open the page on claude.ai, signed in.', true)
    const code = newCode()
    try {
      await db.doc(`tables/${code}`).set({ at: Date.now() })
      const url = `${C.pageUrl}#join-${code}`
      $('qr').innerHTML = VS.qrSvg(url)
      $('copyLink').hidden = false
      $('copyLink').onclick = () => navigator.clipboard.writeText(url).then(() => say('joinMsg', 'Link copied.'), () => say('joinMsg', url))
      say('joinMsg', `Table ${code} is open. Scan with your phone camera.`)
      watch(code)
    } catch { say('joinMsg', 'The table could not be opened. Try again.', true) }
  }

  function offerSeat() {
    const code = codeFromHash()
    if (!code) return
    $('seatForm').hidden = false
    say('joinMsg', `You scanned table ${code}. One tap to sit down.`)
    $('join').scrollIntoView()
    if (db) watch(code)
  }
  $('seatForm').onsubmit = async (event) => {
    event.preventDefault()
    const code = codeFromHash()
    if (!db || !code) return say('joinMsg', 'Still connecting. Try again in a moment.', true)
    try {
      const found = await db.doc(`tables/${code}`).get()
      if (!found.exists) return say('joinMsg', 'No table has that code. Ask the host to open a new one.', true)
      const took = Math.round((performance.now() - loadedAt) / 100) / 10
      await db.doc(`tables/${code}/seats/${myId}`).set({ name: $('pname').value.trim().slice(0, 24) || 'Player', at: Date.now(), took })
      $('seatForm').hidden = true
      say('joinMsg', `You are seated at table ${code}, ${took} seconds after this page opened.`)
    } catch { say('joinMsg', 'You were not seated. Check your connection and try again.', true) }
  }
  addEventListener('hashchange', offerSeat)

  async function start() {
    offerSeat()
    db = await globalThis.claude?.use('db') ?? null
    if (!db) return say('saveState', 'This view cannot save answers. Open the page signed in, or tell Claude in chat.', true)
    db.collection('answers').onSnapshot((snap) => {
      for (const d of snap.docs) {
        const data = d.data()
        const row = $(d.id)
        if (d.id.startsWith('duke-') && row) mark(row, data.answer)
        if (d.id.startsWith('need-')) {
          const id = d.id.slice(5)
          const tick = $('need-' + id)
          const note = $('note-' + id)
          if (tick) tick.checked = Boolean(data.done)
          if (note && document.activeElement !== note) note.value = data.note ?? ''
        }
      }
    }, () => say('saveState', 'Saved answers could not be loaded. Reload to try again.', true))
    if (codeFromHash()) watch(codeFromHash())
  }
  start()
}
