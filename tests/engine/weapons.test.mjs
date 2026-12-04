/**
 * Armes par classe : chaque classe ne manie que certains types d'armes.
 *
 * La table attendue est écrite ici à la main (celle que l'utilisateur a validée), pour que le
 * test ne se contente pas de relire les données du jeu.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { campaignProblems, saved, seeded, useGame } from './lib/harness.mjs'

const game = useGame()

const TABLE = {
  warrior: ['sword', 'axe'],
  assassin: ['dagger'],
  archer: ['bow'],
  mage: ['staff'],
  druid: ['staff', 'sickle'],
  necromancer: ['scepter'],
  bard: ['instrument'],
  // le guérisseur, venu avec le jeu à plusieurs : la ligne « masse, bâton » de la table validée
  healer: ['mace', 'staff'],
}
const CLASSES = Object.keys(TABLE)
const TYPES_IN_PLAY = ['sword', 'axe', 'dagger', 'bow', 'staff', 'sickle', 'scepter', 'instrument', 'mace']

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'))
const newRun = (engine, classId, seed = 1) => seeded(seed, () => engine.createRun({ name: 'Essai', classId, difficulty: 'normal' }))
const weapon = (weaponType, id = `arme_${weaponType}`) => ({
  id,
  kind: 'equipment',
  slot: 'weapon',
  name: `Arme d'essai (${weaponType})`,
  rarity: 'common',
  quality: 'good',
  attack: 9,
  defense: 0,
  value: 10,
  weaponType,
})

/** Tire `rounds` étals de marchand ambulant (six équipements chacun) et renvoie leurs armes. */
function merchantWeapons(engine, run, pid, rounds) {
  const state = engine.currentMapState(run, pid)
  const npc = { id: 'marchand_essai', role: 'wandering_merchant', name: 'Marchand', x: 0, y: 0 }
  state.npcs.push(npc)
  const weapons = []
  for (let round = 0; round < rounds; round += 1) {
    npc.stock = null
    weapons.push(...engine.getWanderingMerchantStock(run, pid, npc.id).filter((item) => item.slot === 'weapon'))
  }
  state.npcs.splice(state.npcs.indexOf(npc), 1)
  return weapons
}

test('la table des armes par classe est celle qui a été validée', () => {
  const { data } = game
  assert.deepEqual(data.CLASS_WEAPON_TYPES, TABLE)
  assert.deepEqual(data.CLASS_DEFINITIONS.map((entry) => entry.id).sort(), [...CLASSES].sort(), 'chaque classe du jeu a sa ligne')
  assert.deepEqual([...data.DROPPABLE_WEAPON_TYPES].sort(), [...TYPES_IN_PLAY].sort())
  for (const type of TYPES_IN_PLAY) {
    const entry = data.WEAPON_TYPES[type]
    assert.ok(entry?.label && entry.plural && entry.icon, `type ${type} : nom, pluriel et icône`)
  }
  assert.deepEqual(data.weaponWielders('staff'), ['mage', 'druid', 'healer'])
  assert.deepEqual(data.weaponWielders('mace'), ['healer'], 'la masse est au guérisseur')
})

test('chaque type en jeu a ses armes à trouver, à tous les paliers (masses comprises)', () => {
  const { data } = game
  const bases = data.LOOT_BASES.weapon
  for (const base of bases) {
    assert.ok(TYPES_IN_PLAY.includes(base.weaponType), `${base.name} : type ${base.weaponType}`)
  }
  assert.equal(new Set(bases.map((base) => base.name)).size, bases.length, 'pas deux armes du même nom')
  for (const type of TYPES_IN_PLAY) {
    const mine = bases.filter((base) => base.weaponType === type)
    assert.ok(mine.length >= 3, `${type} : ${mine.length} armes de base`)
  }
})

test('chaque classe peut se forger une arme qu’elle manie', () => {
  const { data } = game
  const craftable = data.RECIPES.filter((recipe) => recipe.result?.slot === 'weapon')
  for (const recipe of craftable) {
    assert.ok(TYPES_IN_PLAY.includes(recipe.result.weaponType), `${recipe.id} : type ${recipe.result.weaponType}`)
  }
  for (const classId of CLASSES) {
    assert.ok(craftable.some((recipe) => TABLE[classId].includes(recipe.result.weaponType)), `${classId} : aucune recette d’arme`)
  }
})

test('chaque classe commence avec une arme qu’elle manie, déjà en main', () => {
  const { engine, data } = game
  for (const classId of CLASSES) {
    const run = newRun(engine, classId)
    const hero = engine.playerOf(run, 'p1')
    assert.ok(hero.equipment.weapon, `${classId} : une arme en main`)
    assert.ok(TABLE[classId].includes(hero.equipment.weapon.weaponType), `${classId} : ${hero.equipment.weapon.name} (${hero.equipment.weapon.weaponType})`)
    assert.equal(hero.equipment.weapon.icon, data.WEAPON_TYPES[hero.equipment.weapon.weaponType].icon)
    assert.deepEqual(campaignProblems(engine, run), [])
  }
})

test('une arme d’une autre classe ne s’équipe pas ; celle de sa classe, oui', () => {
  const { engine } = game
  for (const classId of CLASSES) {
    for (const type of TYPES_IN_PLAY) {
      const run = newRun(engine, classId)
      const hero = engine.playerOf(run, 'p1')
      const starter = hero.equipment.weapon
      const candidate = weapon(type)
      hero.inventory.push(candidate)
      const result = engine.equipItem(run, 'p1', candidate.id)
      if (TABLE[classId].includes(type)) {
        assert.equal(result.ok, true, `${classId} + ${type}`)
        assert.equal(hero.equipment.weapon.id, candidate.id)
        assert.ok(hero.inventory.some((item) => item.id === starter.id), 'l’ancienne arme retourne au sac')
      } else {
        assert.equal(result.ok, false, `${classId} + ${type}`)
        assert.match(result.reason, /ne manie pas les /)
        assert.equal(hero.equipment.weapon.id, starter.id, 'l’arme en main ne bouge pas')
        assert.ok(hero.inventory.some((item) => item.id === candidate.id), 'l’arme refusée reste dans le sac')
      }
    }
  }
})

test('le refus nomme la classe et le type d’arme', () => {
  const { engine } = game
  assert.equal(engine.wieldRefusal('mage', weapon('sword')), 'Mage ne manie pas les épées.')
  assert.equal(engine.wieldRefusal('necromancer', weapon('instrument')), 'Nécromancien ne manie pas les instruments.')
  assert.match(engine.wieldRefusal('mage', weapon('inconnu')), /ne peut pas manier cette arme/)
})

test('armures et bijoux restent ouverts à toutes les classes', () => {
  const { engine } = game
  for (const classId of CLASSES) {
    const run = newRun(engine, classId)
    const hero = engine.playerOf(run, 'p1')
    for (const slot of ['armor', 'trinket']) {
      const item = { id: `essai_${slot}`, kind: 'equipment', slot, name: 'Essai', rarity: 'common', quality: 'good', attack: 1, defense: 1, value: 5 }
      hero.inventory.push(item)
      assert.equal(engine.equipItem(run, 'p1', item.id).ok, true, `${classId} + ${slot}`)
    }
  }
})

test('un type d’arme inconnu ne s’équipe pas et ne casse rien', () => {
  const { engine, data } = game
  const run = newRun(engine, 'warrior')
  const hero = engine.playerOf(run, 'p1')
  for (const type of ['inconnu', '__proto__', 'constructor', undefined]) {
    const candidate = weapon(type, `arme_${String(type)}`)
    hero.inventory.push(candidate)
    assert.equal(engine.equipItem(run, 'p1', candidate.id).ok, false, String(type))
    assert.equal(data.canWield('warrior', candidate), false)
  }
  assert.equal(data.canWield('classe_inconnue', weapon('sword')), false)
})

test('en solo, l’essentiel des armes trouvées convient à la classe, sans exclure les autres', () => {
  const { engine } = game
  for (const classId of CLASSES) {
    seeded(40, () => {
      const run = engine.createRun({ name: 'Essai', classId, difficulty: 'normal' })
      const weapons = merchantWeapons(engine, run, 'p1', 260)
      assert.ok(weapons.length > 500, `${weapons.length} armes tirées`)
      const usable = weapons.filter((item) => TABLE[classId].includes(item.weaponType)).length / weapons.length
      // trois quarts visés pour la classe, plus sa part du quart tiré au hasard parmi les huit types
      const expected = 0.75 + 0.25 * (TABLE[classId].length / TYPES_IN_PLAY.length)
      assert.ok(Math.abs(usable - expected) < 0.05, `${classId} : ${Math.round(usable * 100)} % d’armes maniables, ${Math.round(expected * 100)} % attendus`)
      const seen = new Set(weapons.map((item) => item.weaponType))
      assert.deepEqual([...seen].sort(), [...TYPES_IN_PLAY].sort(), `${classId} : tous les types se trouvent encore`)
      for (const item of weapons) {
        assert.ok(item.name && item.icon?.includes('/weapons/'), `${item.name} : icône de son type`)
      }
      // au sein de la classe, chaque type qu'elle manie a sa part
      for (const type of TABLE[classId]) {
        const share = weapons.filter((item) => item.weaponType === type).length / weapons.length
        assert.ok(share > 0.3, `${classId} : ${type} = ${Math.round(share * 100)} %`)
      }
    })
  }
})

test('à plusieurs, les armes trouvées se partagent entre les classes du groupe', () => {
  const { engine } = game
  seeded(41, () => {
    const run = engine.createRun({ name: 'Brann', classId: 'warrior', difficulty: 'normal' })
    engine.addPlayer(run, { name: 'Lyre', classId: 'bard' })
    engine.addPlayer(run, { name: 'Os', classId: 'necromancer' })
    const weapons = merchantWeapons(engine, run, 'p1', 300)
    const share = (types) => weapons.filter((item) => types.includes(item.weaponType)).length / weapons.length
    for (const classId of ['warrior', 'bard', 'necromancer']) {
      // un quart du butin visé pour chacun des trois, plus sa part du hasard
      const expected = 0.25 + 0.25 * (TABLE[classId].length / TYPES_IN_PLAY.length)
      assert.ok(Math.abs(share(TABLE[classId]) - expected) < 0.05, `${classId} : ${Math.round(share(TABLE[classId]) * 100)} %, ${Math.round(expected * 100)} % attendus`)
    }
    assert.ok(share(['bow']) < 0.08, 'personne ne manie l’arc : il reste rare')
  })
})

test('l’arme d’une récompense de quête convient toujours à celui qui la reçoit', () => {
  const { engine } = game
  for (const classId of CLASSES) {
    seeded(42, () => {
      const run = engine.createRun({ name: 'Essai', classId, difficulty: 'normal' })
      // un compagnon d'une autre classe ne doit pas détourner la récompense
      engine.addPlayer(run, { name: 'Autre', classId: classId === 'archer' ? 'mage' : 'archer' })
      const hero = engine.playerOf(run, 'p1')
      hero.level = 15
      let weapons = 0
      for (let round = 0; round < 60; round += 1) {
        hero.quests.active = ['quest_onyx_pilgrim']
        hero.quests.completed = []
        const result = engine.turnInQuest(run, 'p1', 'quest_onyx_pilgrim')
        assert.equal(result.ok, true)
        for (const item of result.rewards.items.filter((entry) => entry.slot === 'weapon')) {
          weapons += 1
          assert.ok(TABLE[classId].includes(item.weaponType), `${classId} reçoit ${item.name} (${item.weaponType})`)
        }
      }
      assert.ok(weapons >= 10, `${weapons} armes reçues`)
    })
  }
})

test('une arme forgée a le type annoncé par sa recette', () => {
  const { engine, data } = game
  seeded(43, () => {
    const run = engine.createRun({ name: 'Essai', classId: 'warrior', difficulty: 'normal' })
    const hero = engine.playerOf(run, 'p1')
    for (const recipe of data.RECIPES.filter((entry) => entry.result?.slot === 'weapon')) {
      for (const material of Object.keys(hero.materials)) hero.materials[material] = 99
      const result = engine.craftItem(run, 'p1', recipe.id)
      assert.equal(result.ok, true, recipe.id)
      assert.equal(result.item.weaponType, recipe.result.weaponType, recipe.id)
      assert.equal(result.item.icon, data.WEAPON_TYPES[recipe.result.weaponType].icon, recipe.id)
      assert.equal(engine.equipItem(run, 'p1', result.item.id).ok, TABLE.warrior.includes(recipe.result.weaponType), recipe.id)
    }
  })
})

test('ancienne sauvegarde : les armes reçoivent leur type actuel, et rien ne change au second chargement', () => {
  const { engine, data } = game
  const expected = {
    'v1-camp-with-return': { class: 'warrior', held: ['Glaive du voile', 'sword'] },
    'v1-combat-secret-zone': { class: 'bard', held: ['Luth ferrugineux', 'instrument'] },
    'v1-level-up-window': { class: 'necromancer', held: ["Baton d'os", 'scepter'] },
    'v1-loot-window': { class: 'warrior', held: ['Glaive du voile', 'sword'] },
  }
  for (const [name, want] of Object.entries(expected)) {
    const run = engine.hydrateRun(fixture(name))
    const hero = engine.playerOf(run, 'p1')
    assert.equal(hero.classId, want.class)
    assert.deepEqual([hero.equipment.weapon.name, hero.equipment.weapon.weaponType], want.held, name)
    assert.ok(data.canWield(hero.classId, hero.equipment.weapon), `${name} : l’arme de départ reste maniable`)
    assert.deepEqual(campaignProblems(engine, run), [])
    assert.deepEqual(saved(engine.hydrateRun(saved(run))), saved(run), `${name} : second chargement identique`)
  }
  const loot = engine.playerOf(engine.hydrateRun(fixture('v1-loot-window')), 'p1')
  // la fenêtre de butin ouverte et le sac : les armes qui y attendent sont reprises aussi
  for (const list of [loot.pendingLootModal.items, loot.inventory]) {
    const weapons = list.filter((item) => item.slot === 'weapon')
    assert.ok(weapons.length >= 1)
    for (const item of weapons) assert.deepEqual([item.name, item.weaponType], ['Lame fendue', 'sword'])
  }
})

test('ancienne sauvegarde : chaque ancienne arme connue retrouve sa famille, les autres gardent la leur', () => {
  const { data } = game
  const cases = [
    ['Epee de garnison', 'melee', 'sword'],
    ['Dague de nuit', 'melee', 'dagger'],
    ['Arc de frêne', 'bow', 'bow'],
    ['Baton runique', 'staff', 'staff'],
    ['Baton de seve', 'staff', 'staff'],
    ["Baton d'os", 'staff', 'scepter'],
    ['Luth ferrugineux', 'staff', 'instrument'],
    ['Lame fendue', 'melee', 'sword'],
    ['Glaive du voile', 'melee', 'sword'],
    ['Fendoir des catacombes', 'staff', 'axe'],
    ['Arc osseux', 'bow', 'bow'],
    ["Griffe d'os ancien", 'melee', 'dagger'],
    ['Sceptre des ossements', 'staff', 'scepter'],
    ['Arc des ancêtres', 'bow', 'bow'],
    ['Dague de vide', 'melee', 'dagger'],
    ['Arc du traqueur', 'bow', 'bow'],
    ['Dague osseuse', 'melee', 'dagger'],
    ['Bâton rituel', 'staff', 'staff'],
    // reliques renommées : le nom ne dit plus rien, la famille reste
    ['Relique mythique: Coffre', 'melee', 'sword'],
    ['Relique mythique: Coffre', 'staff', 'staff'],
    ['Relique mythique: Coffre', 'bow', 'bow'],
    ['Relique mythique: Coffre', undefined, 'sword'],
  ]
  for (const [name, before, after] of cases) {
    const item = { ...weapon(before), name }
    if (before === undefined) delete item.weaponType
    assert.equal(data.normalizeWeaponType(item).weaponType, after, `${name} (${before})`)
    assert.equal(data.normalizeWeaponType(item).weaponType, after, `${name} : une seconde passe ne change rien`)
  }
  // une arme d'un type apparu avec la règle n'est jamais retouchée, quel que soit son nom
  for (const type of ['sword', 'axe', 'dagger', 'sickle', 'scepter', 'instrument', 'mace']) {
    assert.equal(data.normalizeWeaponType({ ...weapon(type), name: 'Sceptre des ossements' }).weaponType, type)
  }
  // les armes en jeu aujourd'hui passent la reprise sans changer
  for (const base of data.LOOT_BASES.weapon) {
    assert.equal(data.normalizeWeaponType({ ...weapon(base.weaponType), name: base.name }).weaponType, base.weaponType, base.name)
  }
  for (const recipe of data.RECIPES.filter((entry) => entry.result?.slot === 'weapon')) {
    assert.equal(data.normalizeWeaponType({ ...weapon(recipe.result.weaponType), name: recipe.result.baseName }).weaponType, recipe.result.weaponType, recipe.id)
  }
  // armures, bijoux et autres objets ne sont pas touchés
  const armor = { kind: 'equipment', slot: 'armor', name: 'Lame fendue' }
  assert.deepEqual(data.normalizeWeaponType({ ...armor }), armor)
  assert.equal(data.normalizeWeaponType(null), null)
})

test('ancienne sauvegarde : une arme devenue interdite reste en main, mais ne se remet pas', () => {
  const { engine } = game
  const old = fixture('v1-combat-secret-zone') // un barde
  old.combat = null
  old.player.equipment.weapon = { ...weapon('staff', 'vieux_baton'), name: 'Fendoir des catacombes' }
  const run = engine.hydrateRun(old)
  const hero = engine.playerOf(run, 'p1')
  assert.equal(hero.classId, 'bard')
  assert.deepEqual([hero.equipment.weapon.id, hero.equipment.weapon.weaponType], ['vieux_baton', 'axe'], 'toujours en main, devenue une hache')
  const attack = engine.derivedStats(run, 'p1').attack
  assert.equal(engine.unequipItem(run, 'p1', 'weapon').ok, true)
  assert.ok(engine.derivedStats(run, 'p1').attack < attack, 'elle comptait bien dans l’attaque')
  assert.equal(engine.equipItem(run, 'p1', 'vieux_baton').ok, false)
  assert.equal(hero.equipment.weapon, null)
})

test('ancienne sauvegarde : l’étal d’un marchand ambulant est repris lui aussi', () => {
  const { engine } = game
  const old = fixture('v1-camp-with-return')
  const mapId = Object.keys(old.world.maps)[0]
  old.world.maps[mapId].npcs.push({
    id: 'marchand_essai',
    role: 'wandering_merchant',
    name: 'Marchand',
    x: 1,
    y: 1,
    stock: [{ ...weapon('staff', 'etal_1'), name: 'Sceptre des ossements' }, { ...weapon('melee', 'etal_2'), name: 'Relique mythique: Coffre' }, { id: 'etal_3', kind: 'material', name: 'Cœur brumeux' }],
  })
  const run = engine.hydrateRun(old)
  const stock = run.world.maps[mapId].npcs.find((npc) => npc.id === 'marchand_essai').stock
  assert.deepEqual(stock.map((item) => item.weaponType), ['scepter', 'sword', undefined])
})
