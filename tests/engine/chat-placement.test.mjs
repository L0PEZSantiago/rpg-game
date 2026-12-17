/**
 * La discussion se déplace (l'utilisateur, le 2026-12-16 : « la fenêtre de chat en mobile surtout j'aimerai
 * pouvoir la déplacer à ma guise car parfois elle gêne et bloque la fermeture d'autres menus »).
 * Les règles de placement de src/ui/screens/chatPlacement.js : où que l'on pose la bulle ou la fenêtre,
 * elle reste entière à l'écran ; la place se garde en parts de l'écran et survit à un changement de taille.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CHAT_DRAG_THRESHOLD, CHAT_EDGE, CHAT_GAP, CHAT_PLACES_KEY, besideOf, clampPlace, fromShare, panelBeside, readPlaces, toShare, writePlaces } from '../../src/ui/screens/chatPlacement.js'

const PHONE = { w: 390, h: 844 }
const PHONE_LANDSCAPE = { w: 844, h: 390 }
const DESKTOP = { w: 1440, h: 900 }
const BUBBLE = { w: 40, h: 40 }
const PANEL = { w: 378, h: 380 }

const inside = (place, size, viewport) => place.x >= CHAT_EDGE && place.y >= CHAT_EDGE && place.x + size.w <= viewport.w - CHAT_EDGE && place.y + size.h <= viewport.h - CHAT_EDGE

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial))
  return { getItem: (key) => (map.has(key) ? map.get(key) : null), setItem: (key, value) => map.set(key, String(value)), map }
}

test('discussion déplacée : la bulle et la fenêtre restent entières à l’écran, où qu’on les lâche', () => {
  for (const viewport of [PHONE, PHONE_LANDSCAPE, DESKTOP]) {
    for (const size of [BUBBLE, { w: Math.min(PANEL.w, viewport.w - 12), h: Math.min(PANEL.h, viewport.h - 12) }]) {
      for (const x of [-500, 0, 3, viewport.w / 2, viewport.w - 1, viewport.w + 900]) {
        for (const y of [-500, 0, 3, viewport.h / 2, viewport.h - 1, viewport.h + 900]) {
          const at = clampPlace({ x, y }, size, viewport)
          assert.ok(inside(at, size, viewport), `${viewport.w}×${viewport.h}, lâché en ${x},${y} : posé en ${at.x},${at.y}`)
        }
      }
    }
    // une bulle déjà entière à l'écran ne bouge pas
    const free = { x: CHAT_EDGE + 10, y: CHAT_EDGE + 20 }
    assert.deepEqual(clampPlace(free, BUBBLE, viewport), free)
  }
  // un écran plus petit que l'élément : il se cale contre le bord haut gauche, sans valeur folle
  assert.deepEqual(clampPlace({ x: 80, y: 80 }, { w: 500, h: 500 }, { w: 300, h: 300 }), { x: CHAT_EDGE, y: CHAT_EDGE })
})

test('discussion déplacée : la place se garde en parts de l’écran, et tient quand l’écran change', () => {
  // aller-retour sur le même écran : au pixel près
  for (const at of [{ x: 6, y: 6 }, { x: 344, y: 798 }, { x: 120, y: 400 }, { x: 201, y: 77 }]) {
    assert.deepEqual(fromShare(toShare(at, BUBBLE, PHONE), BUBBLE, PHONE), at)
  }
  // les coins restent des coins quand on tourne le téléphone, et tout reste à l'écran
  const corner = toShare({ x: 9999, y: 9999 }, BUBBLE, PHONE)
  assert.deepEqual(corner, { fx: 1, fy: 1 })
  assert.deepEqual(fromShare(corner, BUBBLE, PHONE_LANDSCAPE), { x: PHONE_LANDSCAPE.w - BUBBLE.w - CHAT_EDGE, y: PHONE_LANDSCAPE.h - BUBBLE.h - CHAT_EDGE })
  for (const fx of [0, 0.13, 0.5, 0.87, 1]) {
    for (const fy of [0, 0.4, 1]) {
      for (const viewport of [PHONE, PHONE_LANDSCAPE, DESKTOP, { w: 390, h: 480 }]) {
        const size = { w: Math.min(PANEL.w, viewport.w - 12), h: Math.min(PANEL.h, viewport.h - 12) }
        assert.ok(inside(fromShare({ fx, fy }, size, viewport), size, viewport), `part ${fx},${fy} sur ${viewport.w}×${viewport.h}`)
      }
    }
  }
  // le clavier du téléphone monte : la hauteur utile baisse, une fenêtre posée en bas remonte avec lui
  const low = toShare({ x: 6, y: 844 }, PANEL, PHONE)
  const withKeyboard = { w: 390, h: 500 }
  const lifted = fromShare(low, PANEL, withKeyboard)
  assert.ok(lifted.y + PANEL.h <= withKeyboard.h - CHAT_EDGE, `bas de la fenêtre à ${lifted.y + PANEL.h} px pour ${withKeyboard.h} px utiles`)
  // des parts hors bornes (vieille sauvegarde abîmée) ne sortent rien de l'écran
  assert.ok(inside(fromShare({ fx: 7, fy: -3 }, BUBBLE, PHONE), BUBBLE, PHONE))
})

test('discussion déplacée : ce qui accompagne la bulle se range du côté où il y a de la place', () => {
  // bulle à gauche : les messages et la fenêtre partent vers la droite ; à droite : vers la gauche
  const left = besideOf({ x: 20, y: 100 }, BUBBLE, PHONE)
  assert.deepEqual([left.side, left.low], ['left', false])
  assert.equal(left.room, PHONE.w - 60 - CHAT_GAP - CHAT_EDGE)
  const right = besideOf({ x: 330, y: 700 }, BUBBLE, PHONE)
  assert.deepEqual([right.side, right.low], ['right', true])
  assert.equal(right.room, 330 - CHAT_GAP - CHAT_EDGE)
  // la largeur libre n'est jamais plus grande que l'écran, ni négative
  for (let x = CHAT_EDGE; x <= PHONE.w - BUBBLE.w - CHAT_EDGE; x += 7) {
    const { room } = besideOf({ x, y: 300 }, BUBBLE, PHONE)
    assert.ok(room >= PHONE.w / 2 - BUBBLE.w - CHAT_GAP - CHAT_EDGE && room <= PHONE.w, `bulle en x=${x} : ${room} px libres`)
  }

  // grand écran : la fenêtre s'ouvre à côté de la bulle, sans la recouvrir, entière à l'écran
  const panel = { w: 360, h: 430 }
  const bubble = { w: 44, h: 44 }
  for (const at of [{ x: 6, y: 6 }, { x: 14, y: 428 }, { x: 1390, y: 850 }, { x: 1390, y: 6 }, { x: 700, y: 400 }, { x: 760, y: 850 }]) {
    const placed = panelBeside(at, bubble, panel, DESKTOP)
    assert.ok(inside(placed, panel, DESKTOP), `bulle en ${at.x},${at.y} : fenêtre en ${placed.x},${placed.y}`)
    const apart = placed.x >= at.x + bubble.w + CHAT_GAP || placed.x + panel.w <= at.x - CHAT_GAP
    assert.ok(apart, `bulle en ${at.x},${at.y} : la fenêtre (${placed.x}) ne recouvre pas la bulle`)
  }
})

test('discussion déplacée : la place est gardée sur l’appareil, et une sauvegarde abîmée ne casse rien', () => {
  const storage = fakeStorage()
  assert.deepEqual(readPlaces(storage), { launcher: null, panel: null }, 'rien de gardé : places d’origine')
  writePlaces(storage, { launcher: { fx: 0.25, fy: 0.9 }, panel: null })
  assert.deepEqual(readPlaces(storage), { launcher: { fx: 0.25, fy: 0.9 }, panel: null })
  writePlaces(storage, { launcher: { fx: 0.25, fy: 0.9 }, panel: { fx: 0, fy: 1 } })
  assert.deepEqual(readPlaces(storage), { launcher: { fx: 0.25, fy: 0.9 }, panel: { fx: 0, fy: 1 } })
  // rien de personnel n'y entre : deux places, rien d'autre
  assert.deepEqual(Object.keys(JSON.parse(storage.map.get(CHAT_PLACES_KEY))).sort(), ['launcher', 'panel'])

  for (const broken of ['{', '"texte"', '{"launcher":{"fx":"a","fy":1}}', '{"launcher":{"fx":null},"panel":[1,2]}', 'null', '{"launcher":{"fx":1e999,"fy":0}}']) {
    const places = readPlaces(fakeStorage({ [CHAT_PLACES_KEY]: broken }))
    assert.deepEqual(places, { launcher: null, panel: null }, broken)
  }
  assert.deepEqual(readPlaces(fakeStorage({ [CHAT_PLACES_KEY]: '{"launcher":{"fx":4,"fy":-2}}' })).launcher, { fx: 1, fy: 0 }, 'des parts hors bornes sont ramenées dans l’écran')
  // sans stockage (navigation privée) ou stockage qui refuse : pas d'erreur
  assert.deepEqual(readPlaces(null), { launcher: null, panel: null })
  assert.doesNotThrow(() => writePlaces(null, { launcher: null, panel: null }))
  assert.doesNotThrow(() => writePlaces({ setItem() { throw new Error('plein') } }, { launcher: { fx: 0, fy: 0 }, panel: null }))
})

test('discussion déplacée : la bulle et l’en-tête de la fenêtre sont des poignées, un simple appui ouvre toujours', () => {
  const source = readFileSync(new URL('../../src/ui/screens/ChatWidget.vue', import.meta.url), 'utf8')
  // les deux poignées
  assert.match(source, /class="chat__launcher"[\s\S]{0,700}@pointerdown="startDrag\('launcher', \$event\)"/)
  assert.match(source, /class="chat__head"[^>]*@pointerdown="startDrag\('panel', \$event\)"/)
  // le doigt posé sur une poignée ne fait pas défiler la page
  for (const selector of ['.chat__launcher {', '.chat__head {']) {
    const block = source.slice(source.indexOf(selector), source.indexOf('}', source.indexOf(selector)))
    assert.match(block, /touch-action: none/, selector)
  }
  // en dessous du seuil, c'est un appui : la discussion s'ouvre
  assert.ok(CHAT_DRAG_THRESHOLD >= 6 && CHAT_DRAG_THRESHOLD <= 12, `seuil de ${CHAT_DRAG_THRESHOLD} px`)
  assert.match(source, /Math\.hypot\(dx, dy\) < CHAT_DRAG_THRESHOLD\) return/)
})
