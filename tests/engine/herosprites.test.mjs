/**
 * Les héros : chaque classe a son personnage animé (assets/sprites/heroes/<classe>/), et le jeu le
 * retrouve à partir de la classe. Ces tests ne dessinent rien : ils vérifient les planches sur le
 * disque (présentes, à la bonne taille, différentes d'une classe à l'autre) et la table qui y mène.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { useGame } from './lib/harness.mjs'

const game = useGame()

/** Largeur et hauteur d'un PNG, lues dans son en-tête. */
function pngSize(path) {
  const head = readFileSync(path).subarray(0, 24)
  assert.equal(head.subarray(1, 4).toString('latin1'), 'PNG', `${path} est un PNG`)
  return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) }
}

test('chaque classe a son personnage : dix planches à la bonne taille, différentes des autres classes', () => {
  const { data } = game
  const classes = data.CLASS_DEFINITIONS.map((entry) => entry.id)
  assert.deepEqual([...data.HERO_SPRITE_CLASSES].sort(), [...classes].sort(), 'toutes les classes, et seulement elles')

  const seen = new Map()
  for (const classId of classes) {
    const sprites = data.heroSprites(classId)
    assert.deepEqual(Object.keys(sprites), ['idle', 'attack', 'cast', 'hit', 'death', 'mapIdle', 'mapWalk', 'mapPush', 'mapPull', 'mapHeave'], classId)
    // (pousser, tirer, s'arc-bouter de face : les gestes devant un bloc, six images chacun)
    const frames = { idle: 4, attack: 8, cast: 8, hit: 4, death: 8, mapIdle: 4, mapWalk: 6, mapPush: 6, mapPull: 6, mapHeave: 6 }
    for (const [name, source] of Object.entries(sprites)) {
      assert.match(source, new RegExp(`^/assets/sprites/heroes/${classId}/[a-z-]+\\.png$`), `${classId} ${name}`)
      assert.ok(existsSync(`.${source}`), `${source} est sur le disque`)
      const size = pngSize(`.${source}`)
      assert.deepEqual(size, { width: frames[name] * 64, height: 64 }, `${source} : ${frames[name]} images de 64 × 64`)
      // (le jeu compte les images d'une planche en divisant sa largeur par sa hauteur)
      assert.equal(size.width / size.height, data.HERO_SPRITE_FRAMES[name.replace(/^map([A-Z])/, (_, letter) => `map-${letter.toLowerCase()}`)], `${classId} ${name}`)
      const bytes = readFileSync(`.${source}`).toString('base64')
      assert.ok(!seen.has(bytes), `${source} n’est pas la copie de ${seen.get(bytes)}`)
      seen.set(bytes, source)
    }
  }
  assert.equal(seen.size, classes.length * 10)
})

test('le jeu retrouve le personnage à partir de la classe, ou d’une de ses planches', () => {
  const { data } = game
  for (const entry of data.CLASS_DEFINITIONS) {
    const sprites = data.heroSprites(entry.id)
    assert.equal(entry.portrait, sprites.idle, `${entry.id} : son portrait est son personnage au repos`)
    for (const source of Object.values(sprites)) {
      assert.equal(data.isHeroSprite(source), true)
      assert.deepEqual(data.heroSpritesFromSource(source), sprites, `${entry.id} : toute planche ramène aux autres`)
    }
  }
  // ce qui n'est pas un héros
  assert.equal(data.heroSprites('dragon'), null)
  assert.equal(data.heroSprites(undefined), null)
  for (const other of ['', null, undefined, 42, '/assets/sprites/cerberus/cerberus-idle.png', data.PLAYER_ASSET, 'x/assets/sprites/heroes/mage/idle.png']) {
    assert.equal(data.isHeroSprite(other), false, String(other))
    assert.equal(data.heroSpritesFromSource(other), null, String(other))
  }
  assert.equal(data.heroSpritesFromSource('/assets/sprites/heroes/dragon/idle.png'), null, 'une classe inconnue')
  // la taille de référence : celle de l'ancien corps commun (30 points sur une image de 64)
  assert.deepEqual(data.HERO_SPRITE_BODY, { height: 30, frame: 64 })
})
