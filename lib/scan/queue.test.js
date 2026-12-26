import assert from 'node:assert/strict'
import test from 'node:test'
import {
  KEEP_PHOTOS_MS,
  createEmptyScanSession,
  createPhotoQueue,
  getUnreadPhotos,
} from './queue.ts'

function createDevice() {
  const data = new Map()
  const pictures = new Map()
  const device = { data, pictures, full: false, now: 1_700_000_000_000 }
  device.open = () =>
    createPhotoQueue({
      now: () => device.now,
      storage: {
        getItem: async (key) => data.get(key) ?? null,
        setItem: async (key, value) => {
          if (device.full) throw new Error('QuotaExceededError')
          data.set(key, value)
        },
        removeItem: async (key) => void data.delete(key),
        getAllKeys: async () => [...data.keys()],
      },
      files: {
        save: async (id, base64) => {
          if (device.full) throw new Error('QuotaExceededError')
          pictures.set(id, base64)
          return `file:///${id}`
        },
        load: async (id) =>
          pictures.has(id) ? { base64: pictures.get(id), uri: `file:///${id}` } : null,
        remove: async (id) => void pictures.delete(id),
      },
    })
  return device
}

const picture = { base64: 'AAAA', width: 10, height: 20 }

test('a photo taken offline is there after a restart, still unread', async () => {
  const device = createDevice()
  const queue = device.open()
  const photo = await queue.addPhoto(picture)
  await queue.save('seat', { ...createEmptyScanSession('duke'), photos: [photo] })
  assert.ok(!device.data.get('scan-session/v1:seat').includes('AAAA'))

  const restored = await device.open().load('seat')
  assert.equal(restored.photos[0].base64, 'AAAA')
  assert.equal(restored.session.dukeSlug, 'duke')
  assert.equal(getUnreadPhotos(restored.session).length, 1)
})

test('only photos after the last reading wait', () => {
  const photos = [{ id: 'a' }, { id: 'b' }]
  assert.deepEqual(getUnreadPhotos({ photos, readings: [{}] }), [{ id: 'b' }])
})

test('a full device still hands the photo back', async () => {
  const device = createDevice()
  device.full = true
  const queue = device.open()
  const photo = await queue.addPhoto(picture)
  assert.equal(photo.stored, false)
  assert.equal(photo.base64, 'AAAA')
  assert.equal(await queue.save('seat', createEmptyScanSession()), false)
})

test('a missing picture drops an unread photo but keeps a reading aligned', async () => {
  const device = createDevice()
  const queue = device.open()
  const read = await queue.addPhoto(picture)
  const unread = await queue.addPhoto(picture)
  await queue.save('seat', {
    ...createEmptyScanSession(),
    photos: [read, unread],
    readings: [{}],
  })
  device.pictures.clear()
  const restored = await queue.load('seat')
  assert.deepEqual(restored.photos.map((photo) => photo.id), [read.id])
})

test('saving the score or two weeks of silence deletes the photos', async () => {
  const device = createDevice()
  const queue = device.open()
  for (const seat of ['done', 'old', 'new']) {
    if (seat === 'new') device.now += KEEP_PHOTOS_MS
    await queue.save(seat, { ...createEmptyScanSession(), photos: [await queue.addPhoto(picture)] })
  }
  await queue.clear('done')
  await queue.prune()
  assert.equal(await queue.hasPhotos('done'), false)
  assert.equal(await queue.hasPhotos('old'), false)
  assert.equal(await queue.hasPhotos('new'), true)
  assert.equal(device.pictures.size, 1)
})

test('a damaged record reads as no photos', async () => {
  const device = createDevice()
  device.data.set('scan-session/v1:seat', '{')
  assert.equal(await device.open().load('seat'), null)
})
