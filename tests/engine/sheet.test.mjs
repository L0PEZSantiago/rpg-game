/**
 * Venir dans une campagne avec son propre personnage : la fiche qu'on emporte (characterSheet), ce que
 * le moteur en accepte (sheetProblems) et ce qu'il en fait (addPlayer avec `sheet`). La fiche vient d'un
 * autre appareil : tout ce qui n'a pas de sens est refusé ou nettoyé, rien ne casse la campagne.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { campaignProblems, farness, saved, seeded, useGame } from './lib/harness.mjs'

const game = useGame()

function home(engine, { name = 'Bo', classId = 'mage' } = {}) {
  const run = engine.createRun({ name, classId, difficulty: 'normal' })
  const hero = run.players.p1
  hero.level = 6
  hero.xp = 77
  hero.gold = 950
  hero.deaths = 2
  hero.inventory.push({ id: 'a', kind: 'equipment', slot: 'armor', name: 'Cuirasse de garde', rarity: 'rare', quality: 'good', attack: 0, defense: 12, value: 80, sockets: [null, { id: 's', kind: 'spirit_stone', name: 'Pierre', bonusStats: { attackFlat: 2 } }] })
  hero.shrineBlessing = { attackFlat: 3 }
  hero.lunarBlessingReceived = true
  return { run, hero }
}

test('fiche : on emporte ce qui fait le personnage, pas sa place dans sa campagne', () => {
  const { engine } = game
  seeded(71, () => {
    const { hero } = home(engine)
    const sheet = engine.characterSheet(hero)
    assert.deepEqual(Object.keys(sheet).sort(), ['classId', 'deaths', 'equipment', 'gold', 'inventory', 'level', 'lunarBlessingReceived', 'materials', 'name', 'passivePoints', 'passiveResetsUsed', 'quests', 'shrineBlessing', 'shrineFound', 'tools', 'unlockedPassives', 'xp'])
    for (const left of ['id', 'mapId', 'position', 'eventLog', 'device', 'phase', 'discoveredSecretRooms', 'hp']) assert.equal(left in sheet, false, `${left} reste chez soi`)
    // une copie : la modifier ne touche pas au personnage d'origine
    sheet.inventory.length = 0
    sheet.equipment.weapon.name = 'Autre'
    assert.ok(hero.inventory.length > 0)
    assert.notEqual(hero.equipment.weapon.name, 'Autre')
    assert.deepEqual(engine.sheetProblems(engine.characterSheet(hero)), [])
    assert.equal(engine.characterSheet(null), null)
  })
})

test('fiche : le personnage entre tel quel dans une autre campagne, qui reste saine et enregistrable', () => {
  const { engine, data } = game
  seeded(72, () => {
    const { hero } = home(engine)
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    engine.navigateToMap(run, 'p1', data.MAP_ORDER[1])
    const mine = engine.addPlayer(run, { join: 'p1', sheet: engine.characterSheet(hero), device: null })
    assert.ok(mine)
    assert.equal(mine.id, 'p2')
    assert.deepEqual([mine.name, mine.classId, mine.level, mine.xp, mine.gold, mine.deaths], ['Bo', 'mage', 6, 77, 950, 2])
    assert.ok(mine.xp < mine.nextXp && mine.nextXp > 1000, 'le seuil du niveau suivant est recalculé pour son niveau')
    assert.deepEqual(mine.shrineBlessing, { attackFlat: 3 })
    assert.equal(mine.lunarBlessingReceived, true)
    assert.equal(mine.equipment.weapon.name, hero.equipment.weapon.name)
    const armor = mine.inventory.find((item) => item.slot === 'armor')
    assert.equal(game.data.GEAR_BY_ID[armor.gearId].rarity, 'rare')
    assert.equal(armor.defense, 12)
    assert.equal(armor.sockets[1].bonusStats.attackFlat, 2, 'les pierres serties suivent')
    assert.notEqual(armor.id, 'a', 'identifiant neuf')
    // il est dans la campagne de l'autre : sa carte, loin de lui, en pleine forme, sans rien de sa campagne à lui
    assert.equal(mine.mapId, run.players.p1.mapId)
    // (la case libre la plus lointaine : des monstres tiennent parfois le fond des couloirs — la règle « à l'autre bout » a ses tests dans party.test.mjs)
    assert.ok(farness(game, run, mine.mapId, run.players.p1.position, mine.position).share >= 0.5)
    assert.equal(mine.hp, engine.derivedStats(run, 'p2').maxHp)
    assert.deepEqual(mine.discoveredSecretRooms, [])
    assert.match(mine.eventLog.join(' '), /rejoint la campagne avec son personnage/)
    assert.deepEqual(campaignProblems(engine, run), [])
    // la campagne se recharge sans rien perdre
    const again = engine.hydrateRun(saved(run))
    assert.deepEqual(engine.runProblems(again), [])
    assert.equal(again.players.p2.gold, 950)
    assert.equal(again.players.p2.level, 6)
    // et il joue : équiper son armure change sa défense
    const before = engine.derivedStats(run, 'p2').defense
    engine.equipItem(run, 'p2', armor.id)
    assert.ok(engine.derivedStats(run, 'p2').defense > before)
  })
})

test('fiche refusée : pas de nom, classe inconnue, niveau ou sac absurdes — la campagne ne bouge pas', () => {
  const { engine } = game
  seeded(73, () => {
    const { hero } = home(engine)
    const good = engine.characterSheet(hero)
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    const before = JSON.stringify(run)
    const bad = [
      null, 'texte', 42, [], { ...good, name: '   ' }, { ...good, name: 'x'.repeat(41) }, { ...good, name: 7 },
      { ...good, classId: 'dieu' }, { ...good, classId: '__proto__' }, { ...good, classId: 'constructor' }, { ...good, classId: null },
      { ...good, level: 0 }, { ...good, level: Number.NaN }, { ...good, level: '6' }, { ...good, level: Infinity },
      { ...good, inventory: {} }, { ...good, inventory: new Array(401).fill({ kind: 'material', name: 'Bois' }) }, { ...good, equipment: [] }, { ...good, equipment: 'épée' },
    ]
    for (const sheet of bad) {
      if (sheet && typeof sheet === 'object' && !Array.isArray(sheet)) assert.ok(engine.sheetProblems(sheet).length > 0, JSON.stringify(sheet).slice(0, 60))
      // une fiche fausse n'est pas « pas de fiche » : rien n'est créé à sa place
      if (sheet) assert.equal(engine.addPlayer(run, { name: 'Intrus', classId: 'mage', sheet }), null)
    }
    assert.equal(JSON.stringify(run), before, 'ni personnage, ni numéro consommé')
  })
})

test('fiche abîmée mais acceptable : tout ce qui n’a pas de sens est nettoyé', () => {
  const { engine, data } = game
  seeded(74, () => {
    const { hero } = home(engine)
    const passives = data.CLASS_DEFINITIONS.find((entry) => entry.id === 'mage').passives
    const dirty = {
      ...engine.characterSheet(hero),
      level: 1e9,
      xp: -50,
      gold: -3,
      passivePoints: 1e12,
      passiveResetsUsed: 'jamais',
      deaths: Number.NaN,
      unlockedPassives: [passives[0].id, passives[0].id, 'passif-inventé', 12, null],
      inventory: [
        null, 'une chaîne', 7, [], { name: 'sans genre' }, { kind: 'consumable' },
        JSON.parse('{"kind":"consumable","name":"Potion","quantity":3,"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}}}'),
        { kind: 'equipment', slot: 'weapon', name: 'Lame', attack: Infinity, defense: Number.NaN, weaponType: 'staff', deep: { a: { b: { c: { d: { e: { f: { g: { h: { i: { j: 1 } } } } } } } } } } },
      ],
      equipment: { weapon: { kind: 'equipment', slot: 'armor', name: 'Cuirasse au mauvais endroit' }, armor: 'une chaîne', trinket: { kind: 'consumable', slot: 'trinket', name: 'Potion portée' }, casque: { kind: 'equipment', slot: 'casque', name: 'Emplacement inventé' } },
      materials: { matière_inventée: 99, [Object.keys(hero.materials)[0]]: -4, [Object.keys(hero.materials)[1]]: 12.9 },
      quests: { active: 'aucune', completed: ['q1'], killCounts: [], perfectForges: -2, baselines: null },
      shrineBlessing: JSON.parse('{"attackFlat":3,"maxHpFlat":"beaucoup","__proto__":{"polluted":true}}'),
      lunarBlessingReceived: 'oui',
    }
    assert.deepEqual(engine.sheetProblems(dirty), [])
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    const mine = engine.addPlayer(run, { join: 'p1', sheet: dirty })
    assert.ok(mine)
    assert.equal(mine.level, 99)
    assert.ok(mine.xp >= 0 && mine.xp < mine.nextXp)
    assert.equal(mine.gold, 0)
    assert.equal(mine.passivePoints, 300)
    assert.equal(mine.passiveResetsUsed, 0)
    assert.equal(mine.deaths, 0)
    assert.deepEqual(mine.unlockedPassives, [passives[0].id])
    assert.deepEqual(mine.inventory.map((item) => item.name), ['Potion', 'Lame'])
    assert.equal(Object.hasOwn(mine.inventory[0], '__proto__'), false)
    assert.equal(Object.hasOwn(mine.inventory[0], 'constructor'), false)
    assert.equal(mine.inventory[1].attack, 0, 'un nombre infini devient zéro')
    assert.equal(mine.inventory[1].defense, 0)
    assert.deepEqual(mine.equipment, { weapon: null, armor: null, trinket: null })
    assert.equal('matière_inventée' in mine.materials, false)
    assert.equal(mine.materials[Object.keys(hero.materials)[0]], 0)
    assert.equal(mine.materials[Object.keys(hero.materials)[1]], 12)
    assert.deepEqual(mine.quests, { active: [], completed: ['q1'], killCounts: {}, perfectForges: 0, baselines: {} })
    assert.deepEqual(mine.shrineBlessing, { attackFlat: 3 })
    assert.equal(mine.lunarBlessingReceived, false)
    assert.equal(({}).polluted, undefined, 'rien n’a touché aux prototypes')
    assert.deepEqual(campaignProblems(engine, run), [])
    assert.deepEqual(engine.runProblems(engine.hydrateRun(saved(run))), [])
    // ses caractéristiques se calculent, le monde tourne
    assert.ok(Number.isFinite(engine.derivedStats(run, mine.id).maxHp))
    for (let i = 0; i < 20; i += 1) engine.tickWorld(run, 500)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('sans fiche, rien ne change : un personnage neuf, avec son équipement de départ', () => {
  const { engine } = game
  seeded(75, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    const fresh = engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
    assert.deepEqual([fresh.level, fresh.gold, fresh.xp], [1, 75, 0])
    assert.ok(fresh.equipment.weapon)
    assert.match(fresh.eventLog.join(' '), /Debut de campagne/)
  })
})
