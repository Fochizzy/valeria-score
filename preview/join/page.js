{
  // The address of this page once published. A framed page cannot read it.
  const PAGE_URL = 'https://claude.ai/artifact/LR388UZ3VQK3T99DHX4565'
  const $ = (id) => document.getElementById(id)
  const store = {
    get(key) { try { return localStorage.getItem(key) } catch { return null } },
    set(key, value) { try { localStorage.setItem(key, value) } catch {} },
  }
  const openedAt = performance.now()
  const myId = store.get('phone') ?? crypto.randomUUID()
  store.set('phone', myId)
  const ready = Promise.resolve(globalThis.claude?.use('db')).catch(() => null)
  let stopSeats = null

  const say = (text, bad = false) => { $('msg').textContent = text; $('msg').classList.toggle('err', bad) }
  const codeFromHash = () => (/^#join-([A-Z0-9]{6})(?:-[a-z0-9]{8})?$/.exec(location.hash) ?? [])[1] ?? null
  const guestFromHash = () => (/^#join-[A-Z0-9]{6}-([a-z0-9]{8})$/.exec(location.hash) ?? [])[1] ?? null
  const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[n % 31]).join('')
  const NO_DB = 'Tables do not work in this view. Open the page on claude.ai, signed in.'

  function watch(db, code) {
    stopSeats?.()
    $('table').hidden = false
    stopSeats = db.collection(`tables/${code}/seats`).onSnapshot((snap) => {
      const seats = snap.docs.map((d) => d.data()).sort((a, b) => a.at - b.at)
      $('seats').replaceChildren(...(seats.length ? seats : [{ name: 'Nobody seated yet' }]).map((seat) => {
        const li = document.createElement('li')
        const name = document.createElement('span')
        name.textContent = seat.name
        li.append(name)
        if (seat.score != null || seat.guest || seat.took) {
          const took = document.createElement('span')
          took.className = 'note'
          took.textContent = seat.score != null ? `${seat.score} points` : seat.guest ? 'Guest, no score yet' : `${seat.took} s`
          li.append(took)
        }
        return li
      }))
    }, () => say('Lost the connection to the table. Reload to try again.', true))
  }

  function show() {
    const code = codeFromHash()
    stopSeats?.()
    say('')
    $('table').hidden = true
    $('main').classList.toggle('host', !code)
    $('player').hidden = !code || Boolean(guestFromHash())
    $('scoreForm').hidden = true
    $('qr').hidden = $('share').hidden = $('guestForm').hidden = true
    $('host').hidden = Boolean(code)
    $('sub').textContent = code ? `Table ${code}` : 'Preview of the join link'
    if (guestFromHash()) openGuest(code, guestFromHash())
  }

  // A guest's own link: no name to type, straight to that guest's score.
  async function openGuest(code, id) {
    say('Opening the guest score...')
    try {
      const db = await ready
      if (!db) return say(NO_DB, true)
      const ref = db.doc(`tables/${code}/seats/guest-${id}`)
      const seat = await ref.get()
      if (!seat.exists) return say('This guest code no longer works. Ask the host for a new one.', true)
      say('')
      $('guestName').textContent = seat.data().name
      $('score').value = seat.data().score ?? ''
      $('scoreForm').hidden = false
      $('scoreForm').onsubmit = async (event) => {
        event.preventDefault()
        try {
          await ref.update({ score: Math.min(999, Math.max(0, Math.floor(Number($('score').value) || 0))) })
          say(`Saved to ${seat.data().name}.`)
        } catch { say('Not saved. Check your connection and try again.', true) }
      }
      watch(db, code)
    } catch { say('The guest score could not be opened. Reload to try again.', true) }
  }

  function showLink(url, title) {
    $('qr').innerHTML = VS.qrSvg(url)
    $('qr').hidden = false
    $('share').hidden = false
    $('linkFor').textContent = title
    $('link').href = url
    $('link').textContent = url
    $('copy').onclick = () => navigator.clipboard.writeText(url).then(() => say('Link copied.'), () => say('Copying is blocked here. Hold the link to copy it.', true))
  }

  $('pname').value = store.get('name') ?? ''
  $('pname').oninput = () => store.set('name', $('pname').value)

  $('open').onclick = async () => {
    $('open').disabled = true
    try {
      const db = await ready
      if (!db) return say(NO_DB, true)
      const code = newCode()
      await db.doc(`tables/${code}`).set({ at: Date.now() })
      const url = `${PAGE_URL}#join-${code}`
      showLink(url, 'Link for the table')
      $('guestForm').hidden = false
      $('guestForm').onsubmit = async (event) => {
        event.preventDefault()
        try {
          const id = crypto.randomUUID().slice(0, 8)
          const name = $('gname').value.trim().slice(0, 24) || 'Guest Player'
          await db.doc(`tables/${code}/seats/guest-${id}`).set({ name, guest: true, at: Date.now() })
          showLink(`${url}-${id}`, `Link for ${name}`)
          $('gname').value = ''
        } catch { say('The guest was not added. Try again.', true) }
      }
      say(`Table ${code} is open.`)
      watch(db, code)
    } catch {
      say('The table could not be opened. Try again.', true)
    } finally {
      $('open').disabled = false
    }
  }

  $('seatForm').onsubmit = async (event) => {
    event.preventDefault()
    const code = codeFromHash()
    const button = event.target.querySelector('button')
    button.disabled = true
    say('Joining the table...')
    try {
      const db = await ready
      if (!db) return say(NO_DB, true)
      const found = await db.doc(`tables/${code}`).get()
      if (!found.exists) return say('No table has that code. Ask the host for a new link.', true)
      const took = Math.round((performance.now() - openedAt) / 100) / 10
      const name = $('pname').value.trim().slice(0, 24) || `Guest ${10 + Math.floor(Math.random() * 90)}`
      await db.doc(`tables/${code}/seats/${myId}`).set({ name, at: Date.now(), took })
      $('player').hidden = true
      say(`You are seated, ${took} seconds after the page opened.`)
      watch(db, code)
    } catch {
      say('You were not seated. Check your connection and try again.', true)
    } finally {
      button.disabled = false
    }
  }

  addEventListener('hashchange', show)
  show()
}
