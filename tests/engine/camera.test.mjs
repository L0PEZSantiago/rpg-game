import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cameraSize, cameraOffset, worldCell } from '../../src/ui/cave/camera.js'
import { chartBounds, chartPaths, chartPins, partyBearing } from '../../src/ui/cave/atlas.js'

test('caméra : le héros reste au centre, aux bords et entre deux parties de carte', () => {
  for (const [w, h] of [[360, 640], [390, 844], [390, 664], [844, 390], [1366, 768], [2560, 1440]]) {
    for (const dpr of [1, 1.25, 2]) {
      const { width, height, tile } = cameraSize(w, h, dpr)
      assert.ok(Math.abs(width / height - w / h) < 0.005)
      assert.ok(tile * w / width >= 43)
      for (const x of [0, 15, 15.4, 16, 47.8, 63]) {
        const hero = { x, y: 11 }
        const offset = cameraOffset(width, height, tile, hero)
        assert.ok(Math.abs((x + 0.5) * tile + offset.x - width / 2) <= 0.5)
        assert.ok(Math.abs(11.5 * tile + offset.y - height / 2) <= 0.5)
      }
    }
  }
})

test('caméra : le clic suit la case et ignore le décor extérieur', () => {
  const offset = cameraOffset(390, 844, 65, { x: 16, y: 0 })
  const at = (x, y) => worldCell(x, y, offset, 65, 32, 12)
  assert.deepEqual(at(195, 422), { x: 16, y: 0 })
  assert.deepEqual(at(130, 422), { x: 15, y: 0 })
  assert.deepEqual(at(195, 487), { x: 16, y: 1 })
  assert.equal(at(195, 389), null)
  assert.equal(worldCell(10, 10, { x: 11, y: 0 }, 64, 16, 12), null)
})

test('mini-carte : le brouillard masque aussi les points d’intérêt et les pièges restent secrets', () => {
  const cell = { x: 3, y: 5, tile: '.', discovered: true }
  const paths = chartPaths([cell])
  assert.ok(paths.floor)
  for (const key of ['enemy', 'npc', 'chest', 'isExit', 'hasPortal', 'lootBag']) {
    assert.deepEqual(chartPaths([{ ...cell, discovered: false, [key]: true }]), chartPaths([]))
    assert.notDeepEqual(chartPaths([{ ...cell, [key]: true }]), paths)
  }
  assert.deepEqual(chartPaths([{ ...cell, trap: {}, crack: true, resource: {} }]), paths)
})

test('groupe : la flèche est relative au joueur local, disparaît au camp et suit les corps', () => {
  const a = { mapId: 'cave', position: { x: 1, y: 2 } }
  const b = { ...a, position: { x: 16, y: 1 }, dead: true }
  assert.equal(partyBearing(a, b, 0).angle, Math.atan2(-1, 15))
  assert.equal(partyBearing(b, a, 0).angle, Math.atan2(1, -15))
  assert.equal(partyBearing(b, a, 0).distance, 16)
  assert.equal(partyBearing(a, a, 0).angle, null)
  for (const change of [{ phase: 'hub' }, { away: true }, { mapId: 'crypt' }]) {
    assert.equal(partyBearing(a, { ...b, ...change }, 0).x, undefined)
  }
})

test('mini-carte : les flèches du même bord restent distinctes et le plan déplié situe tout le monde', () => {
  const party = [25, 42, 63].map(x => ({ x, y: 10 }))
  const pins = chartPins(party, chartBounds(64, 12, 0, false), 12)
  assert.equal(pins.length, 3)
  assert.ok(pins.slice(1).every((p, i) => p.cy - pins[i].cy >= 2))
  assert.ok(pins.every(p => p.side === 1 && p.cy <= 11))
  assert.equal(chartBounds(64, 12, 63, false).right, 64)
  const full = chartPins(party, chartBounds(64, 12, 0, true), 12)
  assert.deepEqual(full.map(p => p.cx), [25.5, 42.5, 63.5])
  assert.ok(full.every(p => p.side === 0 && p.cy === 10.5))
})
