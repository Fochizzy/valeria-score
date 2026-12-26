import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

import {
  GUEST_NAME_MAX_LENGTH,
  classifySeatError,
  cleanGuestName,
  fallbackGuestName,
  rememberPendingJoinCode,
  seatAtTable,
  singleFlight,
  takePendingJoinCode,
} from './no-account.ts'

const session = { id: 'session-1', join_code: 'ABC123', created_by: 'host' }

function setup(overrides = {}) {
  const calls = []
  const deps = {
    getIdentity: async () => null,
    signInAsGuest: async (name) => {
      calls.push(['signIn', name])
      return { name }
    },
    seat: async (code, name) => {
      calls.push(['seat', code, name])
      return { session, joined: true }
    },
    isFinished: async () => {
      calls.push(['isFinished'])
      return false
    },
    isNetworkError: (error) => /fetch/.test(error?.message ?? ''),
    ...overrides,
  }

  return { calls, deps }
}

const join = (deps, guestName = null, joinCode = 'ABC123') =>
  seatAtTable({ joinCode, guestName }, deps)

test('a signed-out player is asked for a name before anything is created', async () => {
  const { calls, deps } = setup()

  assert.deepEqual(await join(deps), { status: 'needs-name' })
  assert.deepEqual(calls, [])
})

test('a named guest is seated in two requests', async () => {
  const { calls, deps } = setup()

  assert.deepEqual(await join(deps, '  Maya '), { status: 'seated', session })
  assert.deepEqual(calls, [
    ['signIn', 'Maya'],
    ['seat', 'ABC123', 'Maya'],
  ])
})

test('a blank name still joins, under a numbered guest name', async () => {
  const { calls, deps } = setup()

  await join(deps, '   ')
  assert.match(calls[0][1], /^Guest \d\d$/)
})

test('an existing session is used as it is and never replaced by a guest', async () => {
  const { calls, deps } = setup({ getIdentity: async () => ({ name: 'Ann' }) })

  assert.equal((await join(deps, 'Maya')).status, 'seated')
  assert.deepEqual(calls, [['seat', 'ABC123', 'Ann']])
})

test('a stored session that cannot be checked never leads to a guest sign-in', async () => {
  const offline = setup({
    getIdentity: async () => {
      throw new Error('Failed to fetch')
    },
  })
  const refused = setup({
    getIdentity: async () => {
      throw new Error('Invalid Refresh Token')
    },
  })

  assert.equal((await join(offline.deps, 'Maya')).problem, 'offline')
  assert.deepEqual(await join(refused.deps, 'Maya'), { status: 'needs-name' })
  assert.deepEqual([...offline.calls, ...refused.calls], [])
})

test('an incomplete code makes no request', async () => {
  const { calls, deps } = setup()

  assert.equal((await join(deps, 'Maya', 'ABC12')).problem, 'bad-code')
  assert.deepEqual(calls, [])
})

test('an unknown code is reported', async () => {
  const { deps } = setup({ seat: async () => null })

  assert.equal((await join(deps, 'Maya')).problem, 'not-found')
})

test('returning to a finished game says so, and a failed check does not block', async () => {
  const seat = async () => ({ session, joined: false })
  const identity = { getIdentity: async () => ({ name: null }), seat }

  assert.deepEqual(await join(setup({ ...identity, isFinished: async () => true }).deps), {
    status: 'finished',
    session,
  })
  assert.equal(
    (
      await join(
        setup({
          ...identity,
          isFinished: async () => {
            throw new Error('Failed to fetch')
          },
        }).deps
      )
    ).status,
    'seated'
  )
})

test('a finished game refuses new players without a results link', async () => {
  const { deps } = setup({
    seat: async () => {
      throw Object.assign(new Error('nobody else can join it.'), { code: 'VSFIN' })
    },
  })

  assert.deepEqual(await join(deps, 'Maya'), { status: 'finished', session: null })
})

test('classifySeatError names each problem', () => {
  const classify = (error) => classifySeatError(error, (e) => /fetch/.test(e?.message ?? ''))

  assert.equal(classify({ code: 'anonymous_provider_disabled' }), 'guests-off')
  assert.equal(classify({ message: 'Anonymous sign-ins are disabled' }), 'guests-off')
  assert.equal(classify({ code: 'over_request_rate_limit' }), 'busy')
  assert.equal(classify({ status: 429, message: '' }), 'busy')
  assert.equal(classify({ code: 'VSLIM' }), 'busy')
  assert.equal(classify({ code: 'VSFUL' }), 'full')
  assert.equal(classify({ message: 'Failed to fetch' }), 'offline')
  assert.equal(classify({ code: '42501', message: 'denied' }), 'failed')
  assert.equal(classify(undefined), 'failed')
})

test('cleanGuestName tidies what was typed', () => {
  assert.equal(cleanGuestName('  Ana \n  Maria '), 'Ana Maria')
  assert.equal(cleanGuestName('Zoë\u202e'), 'Zoë')
  assert.equal(cleanGuestName('x'.repeat(60)).length, GUEST_NAME_MAX_LENGTH)
  assert.equal(cleanGuestName(null), '')
})

test('fallbackGuestName always has two digits', () => {
  assert.equal(fallbackGuestName(() => 0), 'Guest 10')
  assert.equal(fallbackGuestName(() => 0.999), 'Guest 99')
})

test('singleFlight shares a running call and allows the next one', async () => {
  let runs = 0
  const run = singleFlight(async () => {
    runs += 1
    await new Promise((resolve) => setTimeout(resolve, 5))
    return runs
  })

  assert.deepEqual(await Promise.all([run(), run()]), [1, 1])
  assert.equal(await run(), 2)
})

test('the pending join code is handed over once', () => {
  rememberPendingJoinCode('ABC123')
  assert.equal(takePendingJoinCode(), 'ABC123')
  assert.equal(takePendingJoinCode(), '')
})

// ---------- Web build ----------

const readSource = (...parts) => fs.readFileSync(path.join(process.cwd(), ...parts), 'utf8')

test('the root layout keeps native-only and heavy packages out of the web bundle', () => {
  const layout = readSource('app', '_layout.tsx')

  assert.doesNotMatch(layout, /from 'expo-notifications'|@sentry|reanimated/)
  for (const file of ['notifications', 'notification-responses', 'monitoring', 'url-polyfill']) {
    const web = readSource('lib', `${file}.web.ts`)
    assert.doesNotMatch(web, /from 'expo-notifications'|import '|import \* as Sentry/, file)
  }
})

test('app.config.js changes nothing until the web address is set', async () => {
  const { default: buildConfig } = await import('../app.config.js')
  const base = JSON.parse(readSource('app.json')).expo
  const saved = { ...process.env }

  try {
    delete process.env.EXPO_PUBLIC_WEB_ORIGIN
    delete process.env.EXPO_WEB_OUTPUT
    process.env.EXPO_PUBLIC_PHOTO_SCORING = 'on'
    assert.deepEqual(buildConfig({ config: structuredClone(base) }), base)

    process.env.EXPO_PUBLIC_WEB_ORIGIN = 'https://play.example.com'
    const config = buildConfig({ config: structuredClone(base) })
    assert.deepEqual(config.ios.associatedDomains, ['applinks:play.example.com'])
    assert.equal(config.android.intentFilters[0].autoVerify, true)
    assert.deepEqual(config.android.intentFilters[0].data, [
      { scheme: 'https', host: 'play.example.com', pathPrefix: '/join/' },
    ])
  } finally {
    process.env = saved
  }
})

test('a build without photo scoring does not ask for the camera', async () => {
  const { default: buildConfig } = await import('../app.config.js')
  const base = JSON.parse(readSource('app.json')).expo
  const saved = process.env.EXPO_PUBLIC_PHOTO_SCORING

  try {
    delete process.env.EXPO_PUBLIC_PHOTO_SCORING
    const { android } = buildConfig({ config: structuredClone(base) })
    assert.ok(android.blockedPermissions.includes('android.permission.CAMERA'))
    for (const kept of base.android.blockedPermissions) {
      assert.ok(android.blockedPermissions.includes(kept), kept)
    }
  } finally {
    if (saved === undefined) delete process.env.EXPO_PUBLIC_PHOTO_SCORING
    else process.env.EXPO_PUBLIC_PHOTO_SCORING = saved
  }
})

test('the app-link files name the app ids from app.json', () => {
  const { ios, android } = JSON.parse(readSource('app.json')).expo
  const apple = JSON.parse(readSource('public', '.well-known', 'apple-app-site-association'))
  const [google] = JSON.parse(readSource('public', '.well-known', 'assetlinks.json'))

  assert.ok(apple.applinks.details[0].appIDs[0].endsWith(`.${ios.bundleIdentifier}`))
  assert.deepEqual(apple.applinks.details[0].components[0]['/'], '/join/*')
  assert.equal(google.target.package_name, android.package)
})

// ---------- The static form ----------

const htmlSource = readSource('app', '+html.tsx')
const screenSource = readSource('app', 'join', '[code].tsx')

test('the page script and the join screen agree on ids and on the hand-over', () => {
  for (const id of ['join-form', 'join-wait', 'join-header', 'join-submit', 'join-login', 'join-app']) {
    assert.ok(htmlSource.includes(`#${id}`), `+html.tsx uses ${id}`)
    assert.match(screenSource, new RegExp(`['"]${id}['"]`), `[code].tsx has ${id}`)
  }
  assert.match(htmlSource, /window\.__joinPage = \{/)
  assert.match(screenSource, /__joinPage/)
})

test('a tap on Join during the silent session check is kept, not dropped', () => {
  assert.match(
    screenSource,
    /if \(busyRef\.current\) \{[\s\S]*?guestNameRef\.current = guestName[\s\S]*?return\s*\}/
  )
  assert.match(screenSource, /void joinRef\.current\(guestNameRef\.current\)/)
})

test('a score field ignores the second focus call of a tap', () => {
  const row = readSource('components', 'ScoreRow.tsx')

  assert.match(row, /if \(!editingRef\.current\) \{\s*editingRef\.current = true/)
  assert.match(row, /if \(!hasTypedRef\.current && document\.activeElement === field\)/)
})
