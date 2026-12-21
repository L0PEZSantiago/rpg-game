/**
 * Ce qu'on fabrique depuis le 2026-12-16 : les rations de route (quatre par étage, qui ne valent que sur
 * l'étage où on les a préparées ; depuis le 2026-12-21, seul l'archer les prépare, par son sort de terrain,
 * sans rien dépenser), la loupe de sertisseur (elle identifie une pierre d'esprit sans
 * expérience), et le bonus « +1 PA » des pièces d'équipement.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { campaignProblems, plainFloor, saved, seeded, useGame } from './lib/harness.mjs'

const game = useGame()

/** Ana (archère) et Bo (mage) côte à côte sur la première carte, étage sans règle spéciale, les poches vides. */
function onTheRoad() {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'archer', difficulty: 'normal' })
  engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
  const mapId = data.MAP_ORDER[0]
  plainFloor(run.world.maps[mapId])
  const ana = run.players.p1
  const bo = run.players.p2
  bo.position = { ...ana.position }
  for (const player of [ana, bo]) Object.assign(player.materials, { herb: 0, wood: 0 })
  for (const pid of ['p1', 'p2']) engine.syncVitals(run, pid, true)
  return { run, ana, bo, mapId }
}

const rationsOf = (player) => player.inventory.filter((item) => item.effect === 'ration')
const countOf = (player) => rationsOf(player).reduce((sum, item) => sum + item.quantity, 0)

test('rations de route : seul l’archer les prépare, par son sort de terrain — quatre par étage, d’un coup, sans rien dépenser', async () => {
  const { engine, data } = game
  // (l'utilisateur, le 2026-12-21 : « Les rations, je veux que ce soit l'archer qui puisse les faire
  // (gratuitement), 4 par niveau […] uniquement possible par l'archer à la place de sa compétence »)
  const net = await game.load('/src/net/coop.js')
  assert.equal(net.GUEST_ACTIONS.has('cookRation'), false, 'plus de bouton « ration » pour tout le monde')
  assert.ok(net.GUEST_ACTIONS.has('useFieldSkill'), 'un archer invité les prépare par son sort')
  assert.deepEqual([engine.cookRation, engine.rationState], [undefined, undefined])
  // (soins proposés par Claude le 2026-12-16 : inchangés ; plus aucun coût)
  assert.deepEqual({ ...data.RATIONS }, { perFloor: 4, hp: 0.3, mana: 0.3, name: 'Ration de route', icon: '/assets/Icons/materials/ration.svg', value: 4 })
  assert.ok(existsSync(new URL(`../..${data.RATIONS.icon}`, import.meta.url)), 'son image existe')
  const skill = data.FIELD_SKILLS.archer
  assert.deepEqual([skill.id, skill.kind, skill.name, skill.recharge], ['field_rations', 'rations', 'Rations de route', data.RATIONS_RECHARGE_TEXT])
  for (const words of ['4 rations', '30 %', 'sans rien dépenser', 'se donne']) assert.ok(skill.text.includes(words), `la fiche dit « ${words} »`)
  assert.ok(skill.summary.includes('4 rations par étage'))
  assert.match(data.RATIONS_RECHARGE_TEXT, /Une fois par étage/)
  assert.ok(existsSync(new URL(`../..${skill.icon}`, import.meta.url)), 'l’image du sort existe')
  // aucune autre classe n'en prépare : ni par son sort, ni autrement
  for (const [classId, other] of Object.entries(data.FIELD_SKILLS)) {
    if (classId === 'archer') continue
    assert.notEqual(other.kind, 'rations', classId)
    seeded(60, () => {
      const run = engine.createRun({ name: 'Cy', classId, difficulty: 'normal' })
      plainFloor(run.world.maps[run.players.p1.mapId])
      engine.useFieldSkill(run, 'p1')
      assert.equal(countOf(run.players.p1), 0, `${classId} : pas de ration`)
    })
  }
  seeded(61, () => {
    const { run, ana, bo, mapId } = onTheRoad()
    const ready = engine.fieldSkillState(run, 'p1')
    assert.deepEqual([ready.skill.kind, ready.ready, ready.spent, ready.reason], ['rations', true, false, null])
    // les quatre d'un coup, les poches vides : rien n'est dépensé
    const before = { materials: { ...ana.materials }, gold: ana.gold }
    const cooked = engine.useFieldSkill(run, 'p1')
    assert.deepEqual([cooked.ok, cooked.kind, cooked.skillId, cooked.made], [true, 'rations', 'field_rations', 4])
    assert.deepEqual({ materials: { ...ana.materials }, gold: ana.gold }, before, 'gratuites')
    assert.equal(rationsOf(ana).length, 1, 'une seule pile')
    assert.deepEqual([rationsOf(ana)[0].id, rationsOf(ana)[0].floorMapId, rationsOf(ana)[0].kind, countOf(ana)], [cooked.item, mapId, 'consumable', 4])
    assert.ok(ana.eventLog.some((line) => /Tu prépares 4 rations de route pour cet étage/.test(line)), 'le journal le dit')
    // pas une de plus sur cet étage : le sort n'est pas « en recharge », il est fait
    const again = engine.useFieldSkill(run, 'p1')
    assert.equal(again.ok, false)
    assert.match(again.reason, /déjà préparé tes 4 rations sur cet étage/)
    assert.equal(countOf(ana), 4, 'un refus ne donne rien')
    const done = engine.fieldSkillState(run, 'p1')
    assert.deepEqual([done.ready, done.spent], [false, false])
    // ce qui recharge les autres sorts (un combat, un niveau, le campement) n'y change rien
    for (const flag of [false, true, undefined]) {
      ana.fieldSpent = flag
      assert.equal(engine.useFieldSkill(run, 'p1').ok, false, `fieldSpent ${flag}`)
    }
    delete ana.fieldSpent
    // Bo, mage, n'en prépare pas : son sort est la télékinésie
    assert.equal(engine.fieldSkillState(run, 'p2').skill.kind, 'telekinesis')
    engine.useFieldSkill(run, 'p2')
    assert.equal(countOf(bo), 0)

    // en manger une : 30 % de la vie et du mana, pas plus que le maximum
    const stats = engine.derivedStats(run, 'p1')
    const id = rationsOf(ana)[0].id
    assert.deepEqual(engine.useConsumable(run, 'p1', id), { ok: false, reason: 'PV et mana déjà au maximum.' })
    Object.assign(ana, { hp: 1, mana: 0 })
    assert.equal(engine.useConsumable(run, 'p1', id).ok, true)
    assert.deepEqual([ana.hp, ana.mana, countOf(ana)], [1 + Math.round(stats.maxHp * 0.3), Math.round(stats.maxMana * 0.3), 3])
    Object.assign(ana, { hp: stats.maxHp - 2, mana: stats.maxMana - 1 })
    assert.equal(engine.useConsumable(run, 'p1', id).ok, true)
    assert.deepEqual([ana.hp, ana.mana, countOf(ana)], [stats.maxHp, stats.maxMana, 2])

    // elles se donnent, en partie : c'est ainsi que les autres en ont
    assert.equal(engine.giveToAlly(run, 'p1', 'p2', { itemId: id, quantity: 1 }).ok, true)
    assert.deepEqual([countOf(ana), countOf(bo), rationsOf(bo)[0].floorMapId], [1, 1, mapId])
    bo.hp = 1
    assert.equal(engine.useConsumable(run, 'p2', rationsOf(bo)[0].id).ok, true)
    assert.ok(bo.hp > 1, 'celle qu’on a reçue se mange aussi')
    assert.equal(countOf(bo), 0)

    // en combat : pas de sort de terrain ; la ration, comme tout consommable, deux points d'action, à son tour
    const enemy = run.world.maps[mapId].enemies.find((entry) => entry.alive && !entry.isBoss)
    engine.startCombat(run, 'p1', enemy)
    const fight = engine.combatOf(run, 'p1')
    assert.match(engine.useFieldSkill(run, 'p1').reason, /plein combat/)
    Object.assign(fight, { actor: 'player', playerAp: 1 })
    ana.hp = 1
    assert.equal(engine.useConsumable(run, 'p1', id).ok, false, 'pas avec un seul point d’action')
    fight.playerAp = 4
    assert.equal(engine.useConsumable(run, 'p1', id).ok, true)
    assert.deepEqual([fight.playerAp, countOf(ana)], [2, 0])
    run.combats.length = 0
    assert.deepEqual(campaignProblems(engine, run), [])
  })
  // deux archers : chacun ses quatre ; une partie d'avant, où l'archer en avait déjà préparé deux : les deux qui restent
  seeded(66, () => {
    const { run, ana, bo, mapId } = onTheRoad()
    engine.addPlayer(run, { name: 'Cy', classId: 'archer' })
    const cy = run.players.p3
    assert.deepEqual([engine.useFieldSkill(run, 'p1').made, engine.useFieldSkill(run, 'p3').made], [4, 4])
    assert.deepEqual([countOf(ana), countOf(cy), countOf(bo)], [4, 4, 0])
    const older = engine.createRun({ name: 'Ana', classId: 'archer', difficulty: 'normal' })
    const me = older.players.p1
    plainFloor(older.world.maps[me.mapId])
    Object.assign(me, { rationsMade: { [me.mapId]: 2 }, fieldSpent: true })
    assert.equal(engine.useFieldSkill(older, 'p1').made, 2)
    assert.equal(countOf(me), 2)
    assert.equal(engine.useFieldSkill(older, 'p1').ok, false)
    assert.equal(mapId, me.mapId)
  })
})

test('rations de route : elles ne valent que sur leur étage, et un étage déjà fait n’en redonne pas', () => {
  const { engine, data } = game
  // (l'utilisateur, le 2026-12-16 : « uniquement utilisables dans l'étage dans lequel on les a créées. Une fois
  // passé le portail pour la prochaine map ou une map secrète, les rations disparaissent de l'inventaire » ;
  // le 2026-12-21 : « Ça ne reset pas dans un niveau dans lequel on a déjà été, par exemple je suis dans la
  // prairie des cendres je fais les rations, je vais dans la map secrète je refais des rations, puis je
  // retourne dans la prairie des cendres, je ne peux pas en refaire »)
  seeded(62, () => {
    const { run, ana, bo, mapId } = onTheRoad()
    const next = data.MAP_ORDER[1]
    assert.equal(data.MAPS[mapId].name, 'Prairie des Cendres')
    assert.equal(engine.useFieldSkill(run, 'p1').made, 4)
    const id = rationsOf(ana)[0].id
    engine.giveToAlly(run, 'p1', 'p2', { itemId: id, quantity: 2 })
    assert.deepEqual([countOf(ana), countOf(bo)], [2, 2])

    // un tour au campement, pour revenir sur le même étage : elles restent, mais ne se mangent pas là-bas,
    // on n'en prépare pas non plus, et le compte de l'étage ne repart pas
    assert.equal(engine.enterHub(run, 'p1', mapId).ok, true)
    assert.equal(countOf(ana), 2)
    ana.hp = 1
    assert.deepEqual(engine.useConsumable(run, 'p1', id), { ok: false, reason: 'Une ration ne se mange que sur l’étage où elle a été préparée.' })
    assert.equal(engine.rationBlock(run, 'p1', rationsOf(ana)[0]), 'Une ration ne se mange que sur l’étage où elle a été préparée.')
    assert.match(engine.useFieldSkill(run, 'p1').reason, /Pas au campement/)
    assert.equal(engine.startNextLevel(run, 'p1').mapId, mapId)
    assert.equal(countOf(ana), 2, 'de retour sur l’étage : elles sont toujours là')
    assert.equal(engine.rationBlock(run, 'p1', rationsOf(ana)[0]), '')
    assert.equal(engine.useFieldSkill(run, 'p1').ok, false, 'le campement ne les redonne pas')
    assert.equal(engine.useConsumable(run, 'p1', id).ok, true)
    assert.equal(countOf(ana), 1)

    // une partie enregistrée garde les rations, leur étage et le compte
    const loaded = engine.hydrateRun(saved(run))
    assert.deepEqual([rationsOf(loaded.players.p1)[0].floorMapId, rationsOf(loaded.players.p1)[0].quantity], [mapId, 1])
    assert.equal(loaded.players.p1.rationsMade[mapId], 4)
    assert.equal(engine.fieldSkillState(loaded, 'p1').ready, false)

    // la zone secrète de la prairie est une autre carte : celles de la prairie n'y entrent pas, et l'archer y prépare ses quatre
    const secret = Object.values(data.MAPS).find((map) => map.isSecret && !data.MAP_ORDER.includes(map.id))
    assert.ok(secret, 'une zone secrète')
    engine.navigateToMap(run, 'p1', secret.id)
    assert.equal(countOf(ana), 0, 'disparues en entrant dans la zone secrète')
    assert.ok(ana.eventLog.some((line) => /ration de l’étage passé s’est gâtée/.test(line)), 'le journal le dit')
    assert.equal(countOf(bo), 2, 'celles de Bo, resté dans la prairie, non')
    plainFloor(run.world.maps[secret.id])
    assert.equal(engine.fieldSkillState(run, 'p1').ready, true)
    assert.equal(engine.useFieldSkill(run, 'p1').made, 4)
    assert.deepEqual([countOf(ana), rationsOf(ana)[0].floorMapId], [4, secret.id])
    assert.equal(engine.useFieldSkill(run, 'p1').ok, false)

    // … et de retour dans la prairie : plus de rations (celles de la zone secrète n'en sortent pas), et on n'en refait pas
    engine.navigateToMap(run, 'p1', mapId)
    assert.equal(countOf(ana), 0)
    const back = engine.useFieldSkill(run, 'p1')
    assert.equal(back.ok, false, 'la prairie ne redonne pas ses quatre rations')
    assert.match(back.reason, /déjà préparé tes 4 rations sur cet étage/)
    assert.equal(countOf(ana), 0)
    // … ni dans la zone secrète, si l'on y retourne
    engine.navigateToMap(run, 'p1', secret.id)
    assert.equal(engine.useFieldSkill(run, 'p1').ok, false)
    engine.navigateToMap(run, 'p1', mapId)

    // l'étage suivant, jamais visité : quatre nouvelles
    engine.navigateToMap(run, 'p1', next)
    plainFloor(run.world.maps[next])
    assert.equal(engine.useFieldSkill(run, 'p1').made, 4)
    assert.equal(rationsOf(ana)[0].floorMapId, next)

    // une ration d'un autre étage qui arriverait dans le sac ne s'y mélange pas, et ne se mange pas ici
    ana.inventory.push({ ...rationsOf(bo)[0], id: 'venue_d_ailleurs', quantity: 1 })
    assert.equal(rationsOf(ana).length, 2, 'deux piles : une par étage')
    ana.hp = 1
    assert.deepEqual(engine.useConsumable(run, 'p1', 'venue_d_ailleurs'), { ok: false, reason: 'Cette ration a été préparée sur un autre étage.' })
    ana.inventory = ana.inventory.filter((item) => item.id !== 'venue_d_ailleurs')
    // Bo rejoint Ana sur l'étage suivant : les siennes disparaissent à leur tour
    engine.navigateToMap(run, 'p2', next)
    assert.equal(countOf(bo), 0)

    // l'étage fini, on rentre au campement : elles ne suivent pas
    assert.equal(countOf(ana), 4)
    engine.enterHub(run, 'p1', null)
    assert.equal(countOf(ana), 0, 'gâtées en rentrant, l’étage fini')
    assert.deepEqual(campaignProblems(engine, saved(run)), [])
  })
})

test('loupe de sertisseur : six minerais à la forge du campement ; elle identifie une pierre sans expérience', async () => {
  const { engine, data } = game
  // (l'utilisateur, le 2026-12-16 : « un item que l'on peut craft aussi, avec des minerais de fer, permettant
  // d'identifier les pierres à sertir » ; coût et bâtiment proposés par Claude)
  const recipe = data.RECIPES.find((entry) => entry.id === 'recipe_jeweler_loupe')
  assert.deepEqual([recipe.materials, recipe.camp, recipe.result.kind, recipe.result.material], [{ ore: 6 }, { building: 'forge', level: 1 }, 'material', 'jeweler_loupe'])
  assert.equal(data.MATERIAL_LABELS.jeweler_loupe, 'Loupe de sertisseur')
  assert.equal(data.MATERIAL_LABELS.ore, 'Minerai brut')
  assert.ok(existsSync(new URL(`../..${recipe.result.icon}`, import.meta.url)), 'son image existe')
  seeded(63, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    const me = run.players.p1
    assert.equal(me.materials.jeweler_loupe, 0, 'une partie neuve n’en a pas')
    // elle se forge au campement, pas sur la carte
    me.materials.ore = 12
    assert.equal(engine.craftItem(run, 'p1', recipe.id).ok, false, 'pas sur la carte')
    assert.equal(me.materials.ore, 12)
    engine.enterHub(run, 'p1', me.mapId)
    run.world.camp.buildings.forge.level = 1
    assert.equal(engine.craftItem(run, 'p1', recipe.id).ok, true)
    assert.deepEqual([me.materials.ore, me.materials.jeweler_loupe], [6, 1])
    me.materials.ore = 5
    assert.equal(engine.craftItem(run, 'p1', recipe.id).ok, false, 'pas avec cinq minerais')
    assert.equal(me.materials.jeweler_loupe, 1)

    // deux pierres non identifiées, une seule loupe
    const first = engine.buildSpiritStone(run, 'p1', 'rare')
    const second = engine.buildSpiritStone(run, 'p1', 'epic')
    me.inventory.push(first, second)
    assert.deepEqual([first.identified, second.identified], [false, false])
    me.xp = 0
    const read = engine.identifySpiritStone(run, 'p1', first.id, 'loupe')
    assert.deepEqual([read.ok, read.cost, read.loupe, first.identified], [true, 0, true, true])
    assert.deepEqual([me.materials.jeweler_loupe, me.xp], [0, 0], 'une loupe en moins, pas d’expérience dépensée')
    assert.ok(me.eventLog.some((line) => /identifiée à la loupe/.test(line)))
    // plus de loupe : refus, la pierre reste voilée
    assert.deepEqual(engine.identifySpiritStone(run, 'p1', second.id, 'loupe'), { ok: false, reason: 'Il te faut une Loupe de sertisseur.' })
    assert.equal(second.identified, false)
    // une pierre déjà lue ne coûte pas de loupe
    me.materials.jeweler_loupe = 2
    assert.equal(engine.identifySpiritStone(run, 'p1', first.id, 'loupe').ok, false)
    assert.equal(me.materials.jeweler_loupe, 2)
    // pas en plein combat
    engine.startNextLevel(run, 'p1')
    const enemy = run.world.maps[me.mapId].enemies.find((entry) => entry.alive && !entry.isBoss)
    engine.startCombat(run, 'p1', enemy)
    assert.deepEqual(engine.identifySpiritStone(run, 'p1', second.id, 'loupe'), { ok: false, reason: 'Pas en plein combat.' })
    run.combats.length = 0
    // sur la carte, hors combat : elle sert n'importe où
    assert.equal(engine.identifySpiritStone(run, 'p1', second.id, 'loupe').ok, true)
    assert.deepEqual([second.identified, me.materials.jeweler_loupe], [true, 1])

    // l'esprit identificateur reste là : sans loupe, contre de l'expérience, comme avant
    const third = engine.buildSpiritStone(run, 'p1', 'rare')
    me.inventory.push(third)
    const cost = engine.identifyXpCostForStone(third)
    me.xp = cost - 1
    assert.equal(engine.identifySpiritStone(run, 'p1', third.id).ok, false)
    me.xp = cost + 3
    assert.deepEqual([engine.identifySpiritStone(run, 'p1', third.id).cost, me.xp, me.materials.jeweler_loupe], [cost, 3, 1])
    // une loupe se donne à un allié, comme tout matériau
    engine.addPlayer(run, { name: 'Bo', classId: 'mage', join: 'p1' })
    run.players.p2.position = { ...me.position }
    assert.equal(engine.giveToAlly(run, 'p1', 'p2', { material: 'jeweler_loupe', quantity: 1 }).ok, true)
    assert.deepEqual([me.materials.jeweler_loupe, run.players.p2.materials.jeweler_loupe], [0, 1])
    assert.deepEqual(campaignProblems(engine, saved(run)), [])
  })
  // un invité l'utilise aussi ; l'hôte n'accepte de lui que « loupe » ou « expérience »
  const net = await game.load('/src/net/coop.js')
  assert.ok(net.GUEST_ACTIONS.has('identifySpiritStone'))
})

test('bonus « +1 PA » : rare, toujours 1, possible sur chaque pièce, jamais sur une pierre d’esprit', () => {
  const { engine, data } = game
  // (l'utilisateur, le 2026-12-16 : « dans les bonus des équipements, ajouter le bonus +1 PA, possible de l'avoir
  // dans chaque pièce » ; rareté du bonus proposée par Claude)
  const bonus = data.EQUIPMENT_BONUS_POOL.find((entry) => entry.key === 'apFlat')
  assert.deepEqual([bonus.label, bonus.min, bonus.max, bonus.fixed, bonus.gearOnly], ['PA', 1, 1, true, true])
  const total = data.EQUIPMENT_BONUS_POOL.reduce((sum, entry) => sum + entry.weight, 0)
  assert.ok(bonus.weight / total < 0.05, 'un bonus rare')

  // on forge beaucoup de pièces légendaires de chaque emplacement : le bonus sort sur chacun, et vaut toujours 1
  const seen = { weapon: 0, armor: 0, trinket: 0 }
  const forged = { weapon: 0, armor: 0, trinket: 0 }
  // (l'arme de classe : « recette:type d'arme » — ici l'épée de la guerrière)
  const recipes = { weapon: 'recipe_class_weapon_legendary:sword', armor: 'recipe_silk_harness', trinket: 'recipe_void_charm' }
  seeded(64, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    const me = run.players.p1
    me.level = 30
    engine.enterHub(run, 'p1', me.mapId)
    run.world.camp.buildings.forge.level = 3
    for (const [slot, recipeId] of Object.entries(recipes)) {
      assert.equal(engine.findRecipe(recipeId).result.slot, slot)
      for (let n = 0; n < 260; n += 1) {
        for (const material of Object.keys(data.MATERIAL_LABELS)) me.materials[material] = 99
        me.inventory = []
        const made = engine.craftItem(run, 'p1', recipeId)
        assert.equal(made.ok, true, made.reason)
        const item = me.inventory.find((entry) => entry.kind === 'equipment')
        forged[slot] += 1
        const ap = item.bonusStats?.apFlat
        if (ap === undefined) continue
        seen[slot] += 1
        assert.equal(ap, 1, `${slot} : jamais plus de +1 PA sur une pièce`)
        assert.ok(item.affixes.includes('+1 PA'), `${slot} : le bonus se lit sur la fiche (${item.affixes})`)
      }
    }
  })
  for (const slot of Object.keys(seen)) {
    assert.ok(seen[slot] >= 3, `${slot} : le bonus sort (${seen[slot]} fois sur ${forged[slot]})`)
    assert.ok(seen[slot] < forged[slot] * 0.35, `${slot} : il reste rare (${seen[slot]} fois sur ${forged[slot]})`)
  }

  // porté, il compte : un point d'action de plus par pièce, trois au plus
  seeded(65, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    const me = run.players.p1
    const base = engine.derivedStats(run, 'p1').ap
    const piece = (slot, extra = {}) => ({ id: `essai_${slot}`, kind: 'equipment', slot, name: `Essai ${slot}`, rarity: 'rare', attack: 1, defense: 1, value: 10, bonusStats: { apFlat: 1 }, affixes: ['+1 PA'], ...extra })
    me.equipment.weapon = { ...me.equipment.weapon, bonusStats: { apFlat: 1 }, affixes: ['+1 PA'] }
    assert.equal(engine.derivedStats(run, 'p1').ap, base + 1)
    me.equipment.armor = piece('armor')
    me.equipment.trinket = piece('trinket')
    assert.equal(engine.derivedStats(run, 'p1').ap, base + 3)
    // … et en combat, le tour commence avec ces points-là
    const enemy = run.world.maps[me.mapId].enemies.find((entry) => entry.alive && !entry.isBoss)
    engine.startCombat(run, 'p1', enemy)
    const fight = engine.combatOf(run, 'p1')
    for (let guard = 0; guard < 6 && fight.actor !== 'player' && engine.combatOf(run, 'p1'); guard += 1) { fight.enemyStats = { ...fight.enemyStats, attack: 0 }; engine.runEnemyTurn(run, 'p1') }
    assert.equal(fight.actor, 'player')
    assert.equal(fight.playerAp, base + 3, 'trois points d’action de plus au début du tour')
    run.combats.length = 0

    // les pierres d'esprit ne le donnent jamais
    let stones = 0
    for (const rarity of ['rare', 'epic', 'legendary', 'mythic']) {
      for (let n = 0; n < 150; n += 1) {
        const stone = engine.buildSpiritStone(run, 'p1', rarity)
        stones += 1
        assert.equal(stone.bonusStats.apFlat, undefined, `pierre ${rarity} : pas de PA`)
      }
    }
    assert.equal(stones, 600)
  })
})
