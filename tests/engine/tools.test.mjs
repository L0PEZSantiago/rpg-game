/**
 * La ceinture d'outils et ce qu'on en fait sur la carte : récolter prend un temps pendant lequel le
 * personnage reste à l'ouvrage (décision de l'utilisateur, 2026-12-10 : « par temps (en sec) », « 6 à 7
 * sec de récolte par ressource » avec les outils de départ), un meilleur outil va plus vite, le bruit
 * réveille les dormeurs ; les bombes et les
 * tonneaux de poudre (mèche de trois secondes, souffle en croix), les murs fissurés et leurs niches.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { campaignProblems, plainFloor, saved, seeded, useGame } from './lib/harness.mjs'

const game = useGame()

/** Lance `body` avec un tirage au sort forcé (`value` pour chaque tirage). */
function withRandom(value, body) {
  const random = Math.random
  Math.random = () => value
  try {
    return body()
  } finally {
    Math.random = random
  }
}

/** Ni éclat en prime ni butin rare : les tirages ratent tout ce qui n'est pas sûr. */
const dull = (body) => withRandom(0.99, body)

/**
 * Une campagne sur la troisième carte, étage sans règle spéciale, avec une salle dégagée taillée dans
 * la carte : `room[y][x]`, `rows` rangées de `length` cases, entourée de murs pleins. Rien d'autre n'y
 * traîne ; un seul monstre ordinaire (`foe`) attend ailleurs. `classes` : la classe de chaque joueur.
 * (Les murs de la salle coupent parfois le chemin de la sortie — une fois sur trois cents environ : on
 * tire alors un autre étage, pour que la campagne d'essai reste une campagne valide.)
 */
function yard(classes = ['warrior'], options = {}) {
  let lab = null
  for (let attempt = 0; attempt < 30; attempt += 1) {
    lab = yardOn(classes, options)
    if (!campaignProblems(game.engine, lab.run).length) return lab
  }
  return lab
}

function yardOn(classes, { mapIndex = 2, length = 9, rows = 5 } = {}) {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: classes[0], difficulty: 'normal' })
  for (const [index, classId] of classes.slice(1).entries()) engine.addPlayer(run, { name: ['Bo', 'Cy', 'Dee'][index], classId })
  const mapId = data.MAP_ORDER[mapIndex]
  for (const pid of run.playerOrder) engine.navigateToMap(run, pid, mapId)
  const state = plainFloor(run.world.maps[mapId])
  const map = data.MAPS[mapId]
  const x0 = 2
  const y0 = 2
  assert.ok(x0 + length + 2 < map.width && y0 + rows + 2 < map.height, 'la place de tailler une salle sur la carte')
  // un pourtour de mur plein, puis la salle
  for (let y = y0 - 1; y <= y0 + rows; y += 1) {
    const inside = y >= y0 && y < y0 + rows
    state.tiles[y] = state.tiles[y].slice(0, x0 - 1) + '#' + (inside ? '.' : '#').repeat(length) + '#' + state.tiles[y].slice(x0 + length + 1)
  }
  const inRoom = (entry) => entry && entry.x >= x0 - 1 && entry.x <= x0 + length && entry.y >= y0 - 1 && entry.y <= y0 + rows
  for (const key of ['npcs', 'chests', 'resources', 'traps']) state[key] = (state[key] ?? []).filter((entry) => !inRoom(entry))
  // (ni fissure ni tonneau posés par la création de l'étage : chaque test pose les siens)
  Object.assign(state, { cracks: [], barrels: [], bombs: [], blasts: [], blastSeq: 0 })
  const foe = state.enemies.find((enemy) => !enemy.isBoss)
  state.enemies = state.enemies.filter((enemy) => enemy === foe || enemy.isBoss)
  // (le monstre ordinaire et les boss : à l'écart, au bas de la carte, sur des cases qu'on leur ouvre)
  state.enemies.forEach((enemy, index) => {
    const corner = { x: map.width - 2 - index * 2, y: map.height - 2 }
    state.tiles[corner.y] = state.tiles[corner.y].slice(0, corner.x) + '.' + state.tiles[corner.y].slice(corner.x + 1)
    Object.assign(enemy, corner)
  })
  const room = Array.from({ length: rows }, (_, row) => Array.from({ length }, (_, col) => ({ x: x0 + col, y: y0 + row })))
  run.playerOrder.forEach((pid, index) => { run.players[pid].position = { ...room[2][index] } })
  for (const pid of run.playerOrder) engine.syncVitals(run, pid, true)
  return { run, mapId, state, map, room, foe, me: run.players.p1, bo: run.players.p2, cy: run.players.p3 }
}

const place = (player, cell) => { player.position = { x: cell.x, y: cell.y } }
const step = (engine, run, pid, dx, dy) => engine.attemptMove(run, pid, dx, dy)
const tileAt = (state, cell) => state.tiles[cell.y][cell.x]

/** Fait passer `ms` millisecondes par petits tics, comme celui qui héberge ; rend les événements. */
function advance(engine, run, ms, slice = 50) {
  const events = []
  for (let left = ms; left > 0; left -= slice) events.push(...engine.tickWorld(run, Math.min(slice, left)))
  return events
}

/**
 * Laisse brûler les mèches (`ms` : par défaut jusqu'au bout), sans qu'un monstre bouge pendant ce
 * temps : rend les explosions de la carte.
 */
function burn(engine, run, ms = game.data.BOMB_RULES.fuseMs + 100) {
  engine.tickWorld(run, 0)
  for (const clock of Object.values(run.clock.maps)) clock.enemyMoveAt = Number.MAX_SAFE_INTEGER
  return advance(engine, run, ms).filter((event) => event.type === 'blast').map((event) => event.blast)
}

/** Pose une ressource sur la case `cell`. */
function grow(state, type, cell, charges = 3) {
  const resource = { id: `res_${type}_${cell.x}_${cell.y}`, type, x: cell.x, y: cell.y, charges }
  state.resources.push(resource)
  return resource
}

test('la ceinture : pioche et hache dès le départ, la faucille à fabriquer ; chaque ressource a son outil', () => {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'druid', difficulty: 'normal' })
  assert.deepEqual(run.players.p1.tools, { pickaxe: 1, axe: 1, sickle: 0, shovel: 0 })
  assert.deepEqual(data.startingTools(), { pickaxe: 1, axe: 1, sickle: 0, shovel: 0 })
  assert.deepEqual(data.TOOL_TIERS.slice(1).map((tier) => tier.label), ['de fortune', 'en fer', 'en obsidienne', 'runique'])
  assert.equal(data.toolLabel('pickaxe', 2), 'Pioche en fer')
  // l'outil de chaque ressource, et le temps qu'elle demande (en secondes) avec l'outil de premier rang
  assert.deepEqual(
    Object.fromEntries(Object.entries(data.RESOURCE_TABLE).map(([type, table]) => [type, [table.tool, table.seconds]])),
    {
      tree: ['axe', 6], ore: ['pickaxe', 7], herb: ['sickle', 6], saltpeter: ['pickaxe', 6],
      // les ressources de région (voir craft.test.mjs)
      mushroom: ['sickle', 6], gem_vein: ['pickaxe', 8], mist_crystal: ['pickaxe', 10], bone_pile: ['pickaxe', 9], silk_cocoon: ['sickle', 12],
    },
  )
  // « 6 à 7 sec de récolte par ressource » avec les outils de départ : tout ce qu'ils savent récolter
  for (const [type, table] of Object.entries(data.RESOURCE_TABLE)) {
    if (!table.minTier) assert.ok(table.seconds >= 6 && table.seconds <= 7, `${type} : ${table.seconds} s`)
    assert.equal(table.hits, undefined, `${type} : plus de compte de coups`)
  }
  assert.deepEqual(saved(data.HARVEST_RULES), { tierTime: [null, 1, 0.75, 0.55, 0.4], swingMs: 1000, critChance: 0.07 })
  for (const [type, table] of Object.entries(data.RESOURCE_TABLE)) {
    assert.ok(data.TOOLS[table.tool], `${type} : un outil connu`)
    assert.ok(typeof table.sound === 'string' && Array.isArray(table.chips) && table.chips.length === 3, `${type} : un bruitage et la couleur de ses éclats`)
    assert.ok(table.drops.length && table.drops.every((drop) => Object.hasOwn(data.MATERIAL_LABELS, drop.material)), `${type} : des butins connus`)
  }
  // seules les plantes se cueillent à mains nues ; le salpêtre et la bombe sont des matériaux, la bombe rangée à la ceinture
  assert.deepEqual(Object.keys(data.RESOURCE_TABLE).filter((type) => data.RESOURCE_TABLE[type].bare), ['herb', 'mushroom'])
  assert.equal(data.MATERIAL_LABELS.saltpeter, 'Salpêtre')
  assert.equal(data.MATERIAL_LABELS.bomb, 'Bombe')
  assert.deepEqual([...data.BELT_MATERIALS], ['bomb'])
  assert.equal(run.players.p1.materials.bomb, 0)
  // les images : une par outil et par rang, la bombe, le salpêtre
  for (const toolId of data.TOOL_IDS) {
    for (let tier = 1; tier <= data.TOOL_MAX_TIER; tier += 1) assert.ok(existsSync(`.${data.TOOLS[toolId].icon(tier)}`), `l’image ${data.TOOLS[toolId].icon(tier)} existe`)
  }
  for (const file of ['/assets/Icons/tools/bomb.svg', data.RESOURCE_TABLE.saltpeter.icon]) assert.ok(existsSync(`.${file}`), `l’image ${file} existe`)
})

/** Les récoltes arrivées à leur terme parmi des événements de l'horloge. */
const harvests = (events) => events.filter((event) => event.type === 'harvested')

test('récolter prend du temps : rien ne tombe avant la fin, et marteler la touche n’accélère rien', () => {
  const { engine } = game
  const { run, state, room, me, mapId } = yard(['warrior'])
  const tree = grow(state, 'tree', room[2][1], 3)
  dull(() => {
    assert.deepEqual(engine.harvestPlan(run, 'p1', tree), { tool: 'axe', tier: 1, bare: false, seconds: 6, progress: 0, left: 6, working: false, reason: null })
    assert.equal(engine.harvestingOf(run, 'p1'), null)
    assert.deepEqual(engine.startHarvest(run, 'p1', tree), { ok: true, already: false, x: tree.x, y: tree.y, type: 'tree', tool: 'axe', bare: false, seconds: 6, left: 6, crit: null, woke: [] })
    // il est à l'ouvrage, le premier coup d'outil est parti
    assert.equal(engine.harvestingOf(run, 'p1').resource, tree)
    assert.deepEqual([tree.workers, tree.hits, tree.by], [['p1'], 1, 'p1'])
    // appuyer encore vingt fois : rien de plus, ni coup ni temps gagné
    for (let press = 0; press < 20; press += 1) {
      assert.deepEqual(engine.startHarvest(run, 'p1', tree), { ok: true, already: true, x: tree.x, y: tree.y, type: 'tree', tool: 'axe', bare: false, seconds: 6, left: 6, crit: null, woke: [] })
    }
    assert.deepEqual([tree.workers, tree.hits, tree.progress ?? 0], [['p1'], 1, 0])
    // à la moitié du temps : la moitié du travail, rien dans le sac
    assert.deepEqual(harvests(advance(engine, run, 3000)), [])
    const half = engine.harvestPlan(run, 'p1', tree)
    assert.deepEqual([Math.round(half.progress * 1000) / 1000, half.left, half.working], [0.5, 3, true])
    assert.deepEqual([tree.charges, me.materials.wood, tree.hits], [3, 0, 4], 'un coup d’outil par seconde, pas de butin')
    for (let press = 0; press < 20; press += 1) engine.startHarvest(run, 'p1', tree)
    // un dixième de seconde avant la fin : toujours rien
    assert.deepEqual(harvests(advance(engine, run, 2900)), [])
    assert.deepEqual([tree.charges, me.materials.wood, engine.harvestPlan(run, 'p1', tree).left], [3, 0, 0.1])
    // six secondes : tout le butin d'un coup — trois charges, quatre de bois chacune (tirage au plus haut), pas de résine
    assert.deepEqual(harvests(advance(engine, run, 100)), [
      { type: 'harvested', mapId, pid: 'p1', x: tree.x, y: tree.y, resourceType: 'tree', resourceName: 'Arbre', gained: [{ material: 'wood', quantity: 12 }] },
    ])
    assert.deepEqual([tree.charges, me.materials.wood], [0, 12])
    assert.deepEqual([tree.workers, tree.progress, tree.hits], [undefined, undefined, 7], 'plus personne n’y travaille ; le dernier coup est donné')
    assert.equal(engine.harvestingOf(run, 'p1'), null)
    assert.deepEqual(run.clock.maps[mapId].harvests, {})
    // et le temps qui passe ensuite ne redonne rien
    assert.deepEqual(harvests(advance(engine, run, 8000)), [])
    assert.equal(me.materials.wood, 12)
  })
  // une ressource vidée ne se récolte plus
  assert.equal(engine.startHarvest(run, 'p1', tree).ok, false)
  assert.equal(engine.nearbyResource(run, 'p1'), null)
  assert.deepEqual(campaignProblems(engine, run), [])
})

test('un meilleur outil demande moins de temps : chaque rang raccourcit la récolte', () => {
  const { engine, data } = game
  const { run, state, room, me } = yard(['warrior'])
  const expected = { tree: [6, 4.5, 3.3, 2.4], ore: [7, 5.3, 3.9, 2.8], herb: [6, 4.5, 3.3, 2.4], saltpeter: [6, 4.5, 3.3, 2.4] }
  for (const [type, seconds] of Object.entries(expected)) {
    const tool = data.RESOURCE_TABLE[type].tool
    for (let tier = 1; tier <= 4; tier += 1) {
      me.tools[tool] = tier
      const resource = grow(state, type, room[2][1], 2)
      assert.equal(engine.harvestSecondsAt(type, tier), seconds[tier - 1], `${type}, outil de rang ${tier}`)
      assert.equal(engine.harvestPlan(run, 'p1', resource).seconds, seconds[tier - 1], `${type}, outil de rang ${tier}`)
      dull(() => {
        assert.equal(engine.startHarvest(run, 'p1', resource).ok, true)
        // le temps réellement passé : pas un dixième de seconde de moins
        assert.deepEqual(harvests(advance(engine, run, seconds[tier - 1] * 1000 - 100)), [], `${type}, rang ${tier} : pas avant la fin`)
        assert.equal(resource.charges, 2)
        assert.equal(harvests(advance(engine, run, 100)).length, 1, `${type}, rang ${tier} : à la fin`)
        assert.equal(resource.charges, 0)
      })
      state.resources = state.resources.filter((entry) => entry !== resource)
    }
  }
  // sans l'outil : le temps des mains nues pour ce qui se cueille, rien pour le reste
  assert.deepEqual(['tree', 'ore', 'herb', 'mushroom'].map((type) => engine.harvestSecondsAt(type, 0)), [null, null, 8, 8])
  assert.equal(engine.harvestSecondsAt('inconnu', 1), null)
})

test('un pas, et on lâche sa récolte : ce qui est fait reste fait, le temps ne passe plus', () => {
  const { engine } = game
  const { run, state, room, me } = yard(['warrior'])
  const tree = grow(state, 'tree', room[2][1], 1)
  place(me, room[2][0])
  dull(() => {
    engine.startHarvest(run, 'p1', tree)
    advance(engine, run, 3000)
    // un pas refusé (le mur de la salle) ne lâche rien
    assert.equal(step(engine, run, 'p1', -1, 0).ok, false)
    assert.equal(engine.harvestingOf(run, 'p1').resource, tree)
    // un vrai pas : il lâche
    assert.equal(step(engine, run, 'p1', 0, 1).ok, true)
    assert.equal(engine.harvestingOf(run, 'p1'), null)
    assert.deepEqual([tree.workers, Math.round(tree.progress * 1000) / 1000], [undefined, 0.5])
    // le temps passe : la récolte n'avance plus toute seule
    assert.deepEqual(harvests(advance(engine, run, 9000)), [])
    assert.deepEqual([Math.round(tree.progress * 1000) / 1000, tree.charges, me.materials.wood], [0.5, 1, 0])
    // il s'y remet : il ne lui reste que la moitié du temps
    assert.equal(step(engine, run, 'p1', 0, -1).ok, true)
    assert.equal(engine.startHarvest(run, 'p1', tree).left, 3)
    assert.deepEqual(harvests(advance(engine, run, 2900)), [])
    assert.equal(harvests(advance(engine, run, 100)).length, 1)
    assert.deepEqual([tree.charges, me.materials.wood], [0, 4])
  })
  // … et un pas lâche la récolte même quand on reste à portée de main (une plante sous ses pieds, le temps du test)
  const herb = grow(state, 'herb', room[4][4], 1)
  me.tools.sickle = 1
  place(me, room[4][4])
  dull(() => {
    engine.startHarvest(run, 'p1', herb)
    advance(engine, run, 1000)
    assert.equal(step(engine, run, 'p1', 1, 0).ok, true)
    assert.equal(engine.nearbyResource(run, 'p1'), herb, 'toujours à portée')
    assert.deepEqual([herb.workers, engine.harvestingOf(run, 'p1')], [undefined, null])
    assert.deepEqual(harvests(advance(engine, run, 9000)), [])
  })
  assert.deepEqual(campaignProblems(engine, run), [])
})

test('on lâche aussi sa récolte quand on n’y est plus : loin, au campement, en combat, tombé', () => {
  const { engine } = game
  const leaves = {
    'emporté plus loin': ({ me, room }) => place(me, room[4][6]),
    'rentré au campement': ({ run, me }) => engine.enterHub(run, 'p1', me.mapId),
    'pris dans un combat': ({ run, state, foe, room }) => {
      Object.assign(foe, room[3][0])
      engine.startCombat(run, 'p1', state.enemies.find((enemy) => enemy.id === foe.id))
      assert.ok(engine.combatOf(run, 'p1'), 'le combat a commencé')
    },
    'tombé': ({ me }) => { me.dead = true },
    'déconnecté': ({ me }) => { me.away = true },
    'sans son outil': ({ me }) => { me.tools.axe = 0 },
    // (ce qui arrive quand la carte se vide derrière lui : ses minuteurs sont oubliés)
    'sorti de la carte, dont l’horloge est repartie': ({ run, mapId }) => { delete run.clock.maps[mapId] },
  }
  for (const [how, leave] of Object.entries(leaves)) {
    const world = yard(['warrior', 'mage'])
    const { run, state, room, me, bo } = world
    const tree = grow(state, 'tree', room[2][1], 1)
    place(me, room[2][0])
    // (un compagnon reste sur la carte : son horloge continue de tourner quand l'autre s'en va)
    place(bo, room[4][8])
    dull(() => {
      engine.startHarvest(run, 'p1', tree)
      advance(engine, run, 2000)
      assert.deepEqual(tree.workers, ['p1'], how)
      leave(world)
      assert.deepEqual(harvests(advance(engine, run, 6000)), [], `${how} : pas de butin`)
    })
    assert.deepEqual([tree.workers, tree.charges, me.materials.wood], [undefined, 1, 0], how)
    assert.ok(tree.progress > 0.3 && tree.progress < 0.36, `${how} : ce qui est fait reste fait (${tree.progress})`)
  }
  // une seule ressource à la fois : se mettre à une autre, c'est lâcher la première
  const { run, state, room, me } = yard(['warrior'])
  const tree = grow(state, 'tree', room[1][0], 1)
  const vein = grow(state, 'ore', room[3][0], 1)
  place(me, room[2][0])
  dull(() => {
    engine.startHarvest(run, 'p1', tree)
    advance(engine, run, 1000)
    assert.equal(engine.startHarvest(run, 'p1', vein).already, false)
    assert.deepEqual([tree.workers, vein.workers], [undefined, ['p1']])
    assert.equal(engine.stopHarvest(run, 'p1').stopped, true)
    assert.deepEqual([vein.workers, engine.stopHarvest(run, 'p1').stopped], [undefined, false])
  })
})

test('sans faucille, les herbes se cueillent à la main : plus lentement, et la plante abîmée donne moitié moins de rare', () => {
  const { engine, data } = game
  const { run, state, room, me } = yard(['warrior'])
  const rare = data.RESOURCE_TABLE.herb.drops.find((drop) => drop.material === 'ether_drop').chance
  // un tirage entre la chance abîmée et la chance entière : la faucille l'obtient, la main non
  const roll = rare * 0.75
  assert.ok(roll > rare * data.RESOURCE_TABLE.herb.bare.rare && roll > data.HARVEST_RULES.critChance)
  const bareHerb = grow(state, 'herb', room[2][1], 2)
  assert.deepEqual(engine.harvestPlan(run, 'p1', bareHerb), { tool: 'sickle', tier: 0, bare: true, seconds: 8, progress: 0, left: 8, working: false, reason: null })
  withRandom(roll, () => {
    assert.equal(engine.startHarvest(run, 'p1', bareHerb).bare, true)
    assert.deepEqual(harvests(advance(engine, run, 7900)), [])
    const [done] = harvests(advance(engine, run, 100))
    assert.deepEqual(done.gained.map((entry) => entry.material), ['herb'], 'à la main : pas de goutte d’éther')
  })
  assert.equal(me.materials.ether_drop, 0)
  me.tools.sickle = 1
  const herb = grow(state, 'herb', room[2][1], 2)
  withRandom(roll, () => {
    assert.equal(engine.startHarvest(run, 'p1', herb).bare, false)
    assert.deepEqual(harvests(advance(engine, run, 5900)), [])
    const [done] = harvests(advance(engine, run, 100))
    assert.deepEqual(done.gained.map((entry) => entry.material).sort(), ['ether_drop', 'herb'], 'à la faucille : la goutte d’éther tombe')
  })
  assert.ok(me.materials.ether_drop > 0)
})

test('un coup d’outil heureux fait tomber un éclat en prime, tout de suite', () => {
  const { engine } = game
  const { run, state, room, me, mapId } = yard(['warrior'])
  const vein = grow(state, 'ore', room[2][1], 1)
  const crits = (events) => events.filter((event) => event.type === 'harvestCrit')
  // tirage au plus bas : le coup est heureux — le premier part dès qu'on s'y met
  withRandom(0, () => {
    const first = engine.startHarvest(run, 'p1', vein)
    assert.deepEqual(first.crit, { material: 'ore', quantity: 2 })
    assert.deepEqual([me.materials.ore, vein.crits, vein.charges], [2, 1, 1], 'l’éclat est dans le sac, la veine est entière')
  })
  // les coups suivants, au rythme de l'outil : un par seconde
  dull(() => {
    assert.deepEqual(crits(advance(engine, run, 1000)), [])
    assert.deepEqual([me.materials.ore, vein.crits, vein.hits], [2, 1, 2])
  })
  withRandom(0, () => {
    assert.deepEqual(crits(advance(engine, run, 950)), [], 'pas avant la seconde')
    assert.deepEqual(crits(advance(engine, run, 50)), [{ type: 'harvestCrit', mapId, pid: 'p1', x: vein.x, y: vein.y, crit: { material: 'ore', quantity: 2 } }])
    assert.deepEqual([me.materials.ore, vein.crits, vein.hits, vein.charges], [4, 2, 3, 1])
  })
})

test('il faut le bon outil, au bon rang : sans lui, on ne s’y met pas', () => {
  const { engine, data } = game
  const { run, state, room, me } = yard(['warrior'])
  const tree = grow(state, 'tree', room[2][1])
  me.tools.axe = 0
  assert.deepEqual(engine.startHarvest(run, 'p1', tree), { ok: false, reason: 'Il te faut une hache.', needsTool: 'axe' })
  assert.deepEqual([tree.hits ?? 0, tree.workers], [0, undefined])
  me.tools.axe = 1
  // une ressource qui demande un outil en fer : on en marque une le temps du test
  const table = data.RESOURCE_TABLE.tree
  table.minTier = 2
  try {
    assert.equal(engine.harvestPlan(run, 'p1', tree).reason, 'Il te faut une hache en fer.')
    assert.deepEqual(engine.startHarvest(run, 'p1', tree), { ok: false, reason: 'Il te faut une hache en fer.', needsTool: 'axe' })
    assert.deepEqual([tree.hits ?? 0, tree.workers], [0, undefined])
    me.tools.axe = 2
    assert.equal(engine.startHarvest(run, 'p1', tree).ok, true)
    assert.equal(engine.stopHarvest(run, 'p1').stopped, true)
  } finally {
    delete table.minTier
  }
  // hors de portée, en combat, au campement : on ne s'y met pas
  place(me, room[4][6])
  assert.equal(engine.startHarvest(run, 'p1', tree).ok, false)
  place(me, room[2][0])
  engine.enterHub(run, 'p1', me.mapId)
  assert.deepEqual(engine.startHarvest(run, 'p1', tree), { ok: false, reason: 'Pas maintenant.' })
  assert.equal(tree.workers, undefined)
})

test('à plusieurs : on se relaie, et ensemble on va plus vite ; ceux qui y travaillent se partagent les charges', () => {
  const { engine } = game
  const { run, state, room, me, bo } = yard(['warrior', 'mage'])
  // se relayer : l'un fait la moitié et s'en va, la hache en fer de l'autre finit plus vite
  const tree = grow(state, 'tree', room[2][1], 2)
  place(me, room[2][0])
  place(bo, room[2][2])
  dull(() => {
    engine.startHarvest(run, 'p1', tree)
    advance(engine, run, 3000)
    assert.equal(engine.stopHarvest(run, 'p1').stopped, true)
    bo.tools.axe = 2
    const relay = engine.harvestPlan(run, 'p2', tree)
    assert.deepEqual([relay.seconds, Math.round(relay.progress * 1000) / 1000, relay.working], [4.5, 0.5, false])
    engine.startHarvest(run, 'p2', tree)
    assert.deepEqual(harvests(advance(engine, run, 2200)), [])
    const [done] = harvests(advance(engine, run, 50))
    assert.equal(done.pid, 'p2')
  })
  assert.deepEqual([me.materials.wood, bo.materials.wood, tree.charges], [0, 8, 0], 'celui qui est parti n’a rien : les deux charges sont pour celui qui finit')
  // ensemble sur la même veine : sept secondes à un, trois et demie à deux — et ses trois charges se partagent,
  // l'une après l'autre, en commençant par celui qui la finit (4 minerais par charge, tirage au plus haut)
  const vein = grow(state, 'ore', room[2][1], 3)
  state.resources = [vein]
  const { mapId } = { mapId: me.mapId }
  dull(() => {
    engine.startHarvest(run, 'p1', vein)
    engine.startHarvest(run, 'p2', vein)
    assert.deepEqual(vein.workers, ['p1', 'p2'])
    assert.deepEqual(harvests(advance(engine, run, 3450)), [])
    const done = harvests(advance(engine, run, 50))
    const line = (pid, quantity) => ({ type: 'harvested', mapId, pid, x: vein.x, y: vein.y, resourceType: 'ore', resourceName: 'Veine de minerai', gained: [{ material: 'ore', quantity }] })
    assert.deepEqual(done, [line('p2', 8), line('p1', 4)], 'un événement par joueur servi, celui qui finit d’abord')
    assert.deepEqual([vein.charges, vein.workers, engine.harvestingOf(run, 'p1'), engine.harvestingOf(run, 'p2')], [0, undefined, null, null])
    assert.deepEqual([me.materials.ore, bo.materials.ore], [4, 8])
  })
  // celui qui s'y est mis puis n'y est plus à l'instant où elle cède (emporté ailleurs sans avoir fait un pas)
  // n'a pas de part, même si l'horloge n'a pas encore eu le temps de le voir partir
  const other = grow(state, 'ore', room[2][1], 2)
  state.resources = [other]
  dull(() => {
    engine.startHarvest(run, 'p1', other)
    assert.equal(engine.harvestPlan(run, 'p2', other).working, false, 'l’un y travaille, pas l’autre')
    engine.startHarvest(run, 'p2', other)
    advance(engine, run, 1000)
    other.progress = 0.995
    place(bo, room[4][8])
    const done = harvests(advance(engine, run, 50))
    assert.deepEqual(done.map((event) => [event.pid, event.gained[0].quantity]), [['p1', 8]])
  })
  assert.deepEqual([me.materials.ore, bo.materials.ore], [12, 8])
  // à mains nues à côté d'une faucille : chacun sa part, la main abîme la sienne (pas de goutte d'éther pour elle)
  const rare = game.data.RESOURCE_TABLE.herb.drops.find((drop) => drop.material === 'ether_drop').chance
  const herb = grow(state, 'herb', room[2][1], 2)
  state.resources = [herb]
  place(bo, room[2][2])
  me.tools.sickle = 1
  withRandom(rare * 0.75, () => {
    engine.startHarvest(run, 'p1', herb)
    engine.startHarvest(run, 'p2', herb)
    const done = harvests(advance(engine, run, 6000))
    assert.deepEqual(Object.fromEntries(done.map((event) => [event.pid, event.gained.map((entry) => entry.material).sort()])), { p1: ['ether_drop', 'herb'], p2: ['herb'] })
  })
  assert.deepEqual(campaignProblems(engine, run), [])
})

test('le bruit réveille les dormeurs proches : la pioche porte plus loin que la hache, la cueillette est silencieuse', () => {
  const { engine, data } = game
  const { run, state, room, foe, mapId } = yard(['warrior'])
  const sleeper = (cell, extra = {}) => {
    const enemy = { ...foe, id: `sleeper_${cell.x}_${cell.y}`, x: cell.x, y: cell.y, asleep: true, ...extra }
    state.enemies.push(enemy)
    return enemy
  }
  const near = sleeper(room[2][1 + data.RESOURCE_TABLE.ore.noise])
  const far = sleeper(room[2][2 + data.RESOURCE_TABLE.ore.noise])
  const vein = grow(state, 'ore', room[2][1])
  // le premier coup d'outil, dès qu'on s'y met
  const result = dull(() => engine.startHarvest(run, 'p1', vein))
  assert.deepEqual(result.woke, [near.id])
  assert.deepEqual([near.asleep, far.asleep], [false, true], 'à quatre pas il se réveille, à cinq il dort encore')
  // un monstre endormi par une flèche se réveille aussi au coup suivant, une seconde plus tard, et son minuteur est oublié
  near.asleep = true
  near.lulled = true
  dull(() => advance(engine, run, 950))
  assert.deepEqual([near.asleep, near.lulled], [true, true], 'entre deux coups, il dort')
  dull(() => advance(engine, run, 50))
  assert.deepEqual([near.asleep, near.lulled], [false, undefined])
  assert.equal(run.clock.maps[mapId].lulled?.[near.id], undefined, 'son réveil n’est plus à l’horloge')
  // la hache : trois pas
  state.resources = state.resources.filter((entry) => entry !== vein)
  near.asleep = true
  const tree = grow(state, 'tree', room[2][1])
  assert.equal(data.RESOURCE_TABLE.tree.noise, 3)
  assert.deepEqual(dull(() => engine.startHarvest(run, 'p1', tree)).woke, [], 'à quatre pas d’un arbre, il dort toujours')
  // cueillir ne réveille personne, même tout près
  state.resources = state.resources.filter((entry) => entry !== tree)
  const close = sleeper(room[3][2])
  const herb = grow(state, 'herb', room[2][1])
  assert.deepEqual(dull(() => engine.startHarvest(run, 'p1', herb)).woke, [])
  dull(() => advance(engine, run, 3000))
  assert.equal(close.asleep, true)
  assert.equal(run.world.maps[mapId].enemies.filter((enemy) => enemy.asleep).length, 3)
})

test('récolte d’une traite (joueurs automatiques) : le butin et les éclats de tous les coups, sans attendre', () => {
  const { engine } = game
  const { run, state, room, me } = yard(['warrior'])
  const vein = grow(state, 'ore', room[2][1], 2)
  // chaque coup est heureux : huit éclats de 2 (un en s'y mettant, un par seconde pendant sept secondes), puis deux
  // charges de 2 minerais (tirage au plus bas) et l'obsidienne (1 par charge)
  const result = withRandom(0, () => engine.harvestNearbyAllCharges(run, 'p1', vein))
  assert.deepEqual([result.ok, result.resourceName, result.seconds], [true, 'Veine de minerai', 7])
  assert.deepEqual(Object.fromEntries(result.gained.map((entry) => [entry.material, entry.quantity])), { ore: 20, obsidian_fragment: 2 })
  assert.deepEqual([me.materials.ore, me.materials.obsidian_fragment, vein.charges, vein.workers, vein.progress], [20, 2, 0, undefined, undefined])
  assert.equal(engine.harvestingOf(run, 'p1'), null)
  assert.deepEqual(engine.harvestNearbyAllCharges(run, 'p1', vein), { ok: false, reason: 'Aucune ressource à proximité.' })
})

test('une récolte en cours ne survit pas au chargement : on s’y remet, et ce qui est fait reste fait', () => {
  const { engine } = game
  const { run, state, room, mapId } = yard(['warrior'])
  const tree = grow(state, 'tree', room[2][1], 1)
  dull(() => {
    engine.startHarvest(run, 'p1', tree)
    advance(engine, run, 1500)
  })
  const again = engine.hydrateRun(saved(run))
  const kept = again.world.maps[mapId].resources.find((entry) => entry.id === tree.id)
  assert.deepEqual([kept.workers, Math.round(kept.progress * 1000) / 1000, kept.charges], [undefined, 0.25, 1])
  assert.equal(engine.harvestingOf(again, 'p1'), null)
  assert.deepEqual(dull(() => harvests(advance(engine, again, 8000))), [], 'personne n’y travaille')
  // une avancée abîmée dans la sauvegarde est oubliée
  for (const broken of [-1, 1, 7, 'beaucoup', null]) {
    const raw = saved(run)
    Object.assign(raw.world.maps[mapId].resources.find((entry) => entry.id === tree.id), { progress: broken, workers: 'p1' })
    const fixed = engine.hydrateRun(raw).world.maps[mapId].resources.find((entry) => entry.id === tree.id)
    assert.deepEqual([fixed.progress, fixed.workers], [undefined, undefined], String(broken))
  }
  assert.deepEqual(campaignProblems(engine, again), [])
})

test('les outils se forgent au campement : fer, obsidienne, runique — et la faucille se fabrique', () => {
  const { engine, data } = game
  const { run, me, mapId } = yard(['warrior'])
  const stock = (bag) => { for (const [material, quantity] of Object.entries(bag)) me.materials[material] = quantity }
  stock(data.TOOL_UPGRADE_COSTS[2])
  assert.deepEqual(engine.toolUpgradeOf(run, 'p1', 'pickaxe'), { tier: 1, next: 2, cost: data.TOOL_UPGRADE_COSTS[2], enough: true, forge: 0 })
  // pas sur la carte
  assert.deepEqual(engine.upgradeTool(run, 'p1', 'pickaxe'), { ok: false, reason: 'Les outils se forgent au campement.' })
  engine.enterHub(run, 'p1', mapId)
  assert.deepEqual(engine.upgradeTool(run, 'p1', 'pickaxe'), { ok: true, toolId: 'pickaxe', tier: 2 })
  assert.deepEqual([me.tools.pickaxe, me.materials.ore, me.materials.wood], [2, 0, 0], 'le coût est payé')
  // l'obsidienne demande une forge de niveau 2, le runique une forge de niveau 3 (voir camp.test.mjs)
  assert.deepEqual(data.FORGE_TOOL_TIERS, [0, 2, 3, 4])
  for (const tier of [3, 4]) {
    stock(data.TOOL_UPGRADE_COSTS[tier])
    assert.equal(engine.toolUpgradeOf(run, 'p1', 'pickaxe').forge, tier - 1)
    assert.deepEqual(engine.upgradeTool(run, 'p1', 'pickaxe'), { ok: false, reason: `Forge : niveau ${tier - 1} requis.` })
    assert.equal(me.tools.pickaxe, tier - 1, 'rien n’est pris tant que la forge ne suit pas')
    run.world.camp.buildings.forge.level = tier - 1
    assert.equal(engine.toolUpgradeOf(run, 'p1', 'pickaxe').forge, 0)
    if (tier === 3) {
      // sans les matériaux : rien ne change
      stock({ ore: 0, wood: 0, obsidian_fragment: 0, ether_drop: 0 })
      assert.equal(engine.toolUpgradeOf(run, 'p1', 'pickaxe').enough, false)
      assert.deepEqual(engine.upgradeTool(run, 'p1', 'pickaxe'), { ok: false, reason: 'Materiaux insuffisants.' })
      assert.equal(me.tools.pickaxe, 2)
      stock(data.TOOL_UPGRADE_COSTS[tier])
    }
    assert.equal(engine.upgradeTool(run, 'p1', 'pickaxe').tier, tier)
  }
  assert.deepEqual(engine.toolUpgradeOf(run, 'p1', 'pickaxe'), { tier: 4, next: null, cost: {}, enough: false, forge: 0 })
  assert.deepEqual(engine.upgradeTool(run, 'p1', 'pickaxe'), { ok: false, reason: 'Cet outil ne peut pas être meilleur.' })
  // la faucille : on ne l'a pas, on la fabrique
  stock(data.TOOLS.sickle.craft)
  assert.deepEqual(engine.toolUpgradeOf(run, 'p1', 'sickle'), { tier: 0, next: 1, cost: data.TOOLS.sickle.craft, enough: true, forge: 0 })
  assert.deepEqual(engine.upgradeTool(run, 'p1', 'sickle'), { ok: true, toolId: 'sickle', tier: 1 })
  assert.deepEqual(me.tools, { pickaxe: 4, axe: 1, sickle: 1, shovel: 0 })
  assert.deepEqual(engine.upgradeTool(run, 'p1', 'marteau'), { ok: false, reason: 'Outil inconnu.' })
  assert.deepEqual(campaignProblems(engine, run), [])
})

test('une bombe : posée sur sa case, elle saute au bout de trois secondes — pas de trois pas —, en croix', () => {
  const { engine, data } = game
  const { run, state, room, me } = yard(['warrior'])
  // « je ne veux qu'elles explosent au bout de 3 pas mais plutot 3 sec » (2026-12-10)
  assert.deepEqual([data.BOMB_RULES.fuseMs, data.BOMB_RULES.reach, data.BOMB_RULES.playerDamage], [3000, 2, 0.3])
  assert.equal(data.BOMB_RULES.fuseSteps, undefined, 'plus de compte de pas')
  place(me, room[2][2])
  assert.deepEqual(engine.placeBomb(run, 'p1'), { ok: false, reason: 'Tu n’as pas de bombe.' })
  me.materials.bomb = 2
  const placed = engine.placeBomb(run, 'p1')
  assert.equal(placed.ok, true)
  assert.deepEqual([me.materials.bomb, state.bombs.length, placed.bomb.fuse, placed.bomb.x, placed.bomb.y], [1, 1, 3, room[2][2].x, room[2][2].y])
  assert.deepEqual(engine.placeBomb(run, 'p1'), { ok: false, reason: 'Une mèche brûle déjà ici.' })
  assert.equal(me.materials.bomb, 1)
  const hp = me.hp
  // marcher ne fait pas brûler la mèche : cinq pas (trois cases plus loin, hors du souffle), elle n'a pas bougé
  for (const [dx, dy] of [[1, 0], [1, 0], [1, 0], [0, 1], [0, -1]]) {
    const moved = step(engine, run, 'p1', dx, dy)
    assert.deepEqual([moved.ok, moved.blasts, moved.fell], [true, undefined, undefined])
  }
  assert.deepEqual([state.bombs.length, state.bombs[0].fuse, state.blasts], [1, 3, []])
  // le temps, lui, la fait brûler : le compte à rebours descend seconde après seconde
  assert.deepEqual(burn(engine, run, 1100), [])
  assert.equal(state.bombs[0].fuse, 2)
  assert.deepEqual(burn(engine, run, 1000), [])
  assert.deepEqual([state.bombs.length, state.bombs[0].fuse], [1, 1])
  assert.deepEqual(burn(engine, run, 700), [], 'pas avant ses trois secondes')
  const blasts = burn(engine, run, 300)
  assert.equal(blasts.length, 1, 'à trois secondes, elle saute')
  const blast = blasts[0]
  assert.deepEqual([blast.x, blast.y, blast.barrel, blast.owner], [room[2][2].x, room[2][2].y, false, 'p1'])
  // la croix : le centre et deux cases dans chaque direction
  const cross = [[0, 0], [1, 0], [2, 0], [-1, 0], [-2, 0], [0, 1], [0, 2], [0, -1], [0, -2]].map(([dx, dy]) => [room[2][2].x + dx, room[2][2].y + dy])
  assert.deepEqual([...blast.cells].sort(), [...cross].sort())
  assert.deepEqual([blast.hurt, me.hp, state.bombs.length], [[], hp, 0], 'à trois cases, il n’a rien')
  assert.deepEqual(state.blasts.map((entry) => [entry.id, entry.x, entry.y]), [[1, room[2][2].x, room[2][2].y]], 'l’explosion est gardée pour que chaque écran l’anime')
  assert.equal(state.blastSeq, 1)
})

test('le souffle blesse celui qui reste dans la croix, épargne la diagonale, et peut tuer', () => {
  const { engine, data } = game
  const { run, state, room, me, bo, cy } = yard(['warrior', 'mage', 'archer'])
  const maxHp = (pid) => engine.derivedStats(run, pid).maxHp
  me.materials.bomb = 3
  place(me, room[2][3])
  place(bo, room[2][5]) // deux cases, en ligne : touché
  place(cy, room[3][4]) // en diagonale : épargné
  assert.equal(engine.placeBomb(run, 'p1').ok, true)
  // il ne s'écarte que d'un pas : quand elle saute, il est encore dans la croix
  step(engine, run, 'p1', 0, 1)
  const boHp = bo.hp
  const cyHp = cy.hp
  const meHp = me.hp
  const [result] = burn(engine, run)
  const hurt = Object.fromEntries(result.hurt.map((entry) => [entry.pid, entry.hpLost]))
  assert.deepEqual(Object.keys(hurt).sort(), ['p1', 'p2'])
  assert.deepEqual([meHp - me.hp, boHp - bo.hp, cy.hp], [Math.floor(maxHp('p1') * data.BOMB_RULES.playerDamage), Math.floor(maxHp('p2') * data.BOMB_RULES.playerDamage), cyHp])
  assert.equal(hurt.p1, meHp - me.hp)
  // presque mort, il pose une bombe et reste dessus : elle le tue (à plusieurs, il gît là où il est tombé)
  place(me, room[2][3])
  me.hp = 3
  assert.equal(engine.placeBomb(run, 'p1').ok, true)
  const [fatal] = burn(engine, run)
  assert.deepEqual(fatal.hurt.filter((entry) => entry.pid === 'p1').map((entry) => [entry.fell, entry.dead]), [[true, true]])
  assert.equal(me.dead, true)
  assert.deepEqual(campaignProblems(engine, run), [])
})

test('la mèche brûle sans qu’on bouge ; une partie chargée la mèche allumée la reprend où son compte à rebours en était', () => {
  const { engine, data } = game
  const { run, state, room, me } = yard(['warrior'])
  me.materials.bomb = 1
  place(me, room[2][3])
  engine.placeBomb(run, 'p1')
  const hp = me.hp
  assert.deepEqual(advance(engine, run, data.BOMB_RULES.fuseMs - 200).filter((event) => event.type === 'blast'), [])
  assert.equal(state.bombs.length, 1)
  const events = advance(engine, run, 400).filter((event) => event.type === 'blast')
  assert.equal(events.length, 1)
  assert.deepEqual([events[0].mapId, events[0].blast.hurt.map((entry) => entry.pid), state.bombs.length], [me.mapId, ['p1'], 0])
  assert.ok(me.hp < hp, 'resté dessus, il est soufflé')
  // une partie enregistrée la mèche allumée, à deux secondes de la fin : au chargement il lui reste ces deux secondes
  me.materials.bomb = 1
  engine.placeBomb(run, 'p1')
  assert.deepEqual(burn(engine, run, 1100), [])
  assert.equal(state.bombs[0].fuse, 2)
  const loaded = engine.hydrateRun(saved(run))
  const loadedState = loaded.world.maps[me.mapId]
  assert.deepEqual([loadedState.bombs.length, loadedState.bombs[0].fuse, loadedState.blasts], [1, 2, []], 'la mèche brûle toujours, les explosions passées ne se rejouent pas')
  assert.deepEqual(burn(engine, loaded, 1800), [])
  assert.equal(burn(engine, loaded, 400).length, 1)
  assert.deepEqual(campaignProblems(engine, loaded), [])
})

test('un mur fissuré cède sous le souffle et découvre sa niche : un coffre, ou un filon', () => {
  const { engine, data } = game
  const { run, state, room, me } = yard(['warrior'])
  // deux niches dans le mur du haut de la salle
  const chestWall = { x: room[0][3].x, y: room[0][3].y - 1 }
  const veinWall = { x: room[0][6].x, y: room[0][6].y - 1 }
  state.cracks = [
    { id: 'crack_a', x: chestWall.x, y: chestWall.y, broken: false, hides: 'chest' },
    { id: 'crack_b', x: veinWall.x, y: veinWall.y, broken: false, hides: 'vein' },
  ]
  assert.deepEqual([tileAt(state, chestWall), tileAt(state, veinWall)], ['#', '#'])
  me.materials.bomb = 3
  // une bombe à trois cases du mur : le souffle ne l'atteint pas
  place(me, room[2][3])
  engine.placeBomb(run, 'p1')
  for (const [dx, dy] of [[1, 0], [1, 0], [1, 0]]) step(engine, run, 'p1', dx, dy)
  assert.equal(burn(engine, run).length, 1)
  const chestIn = (cell) => state.chests.find((entry) => entry.x === cell.x && entry.y === cell.y)
  assert.deepEqual([tileAt(state, chestWall), state.cracks[0].broken, chestIn(chestWall)], ['#', false, undefined], 'trop loin : le mur tient')
  // contre le mur : il cède
  place(me, room[0][3])
  engine.placeBomb(run, 'p1')
  for (let n = 0; n < 3; n += 1) step(engine, run, 'p1', 0, 1)
  const [result] = burn(engine, run)
  assert.deepEqual(result.broken, [{ x: chestWall.x, y: chestWall.y, hides: 'chest' }])
  assert.deepEqual([tileAt(state, chestWall), state.cracks[0].broken], ['.', true])
  const chest = chestIn(chestWall)
  assert.deepEqual([chest.opened, chest.rarityBias], [false, 'rare'])
  assert.deepEqual(state.blasts.at(-1).broken, [[chestWall.x, chestWall.y]])
  // on entre dans la niche et on ouvre le coffre
  place(me, room[0][3])
  assert.equal(step(engine, run, 'p1', 0, -1).ok, true)
  assert.equal(engine.openNearbyChest(run, 'p1', chest).ok, true)
  // l'autre niche : un filon, plus riche qu'une veine ordinaire
  place(me, room[0][6])
  engine.placeBomb(run, 'p1')
  for (let n = 0; n < 3; n += 1) step(engine, run, 'p1', 0, 1)
  burn(engine, run)
  const vein = state.resources.find((entry) => entry.x === veinWall.x && entry.y === veinWall.y)
  assert.deepEqual([vein.type, vein.charges, tileAt(state, veinWall)], ['ore', data.CRACK_RULES.veinCharges, '.'])
  // un mur que le souffle n'a pas touché ne bouge pas (un mur ordinaire qu'il touche tombe : voir walls.test.mjs)
  assert.equal(state.tiles[room[0][0].y - 1][room[0][0].x], '#')
  assert.deepEqual(campaignProblems(engine, run), [])
})

test('un monstre pris dans le souffle est blessé, jamais tué, et laisse l’initiative au prochain combat', () => {
  const { engine, data } = game
  const { run, state, room, me, foe } = yard(['warrior'])
  const template = data.ENEMY_TEMPLATES[foe.templateId]
  Object.assign(foe, room[2][2])
  const boss = state.enemies.find((enemy) => enemy.isBoss)
  const bossTemplate = data.ENEMY_TEMPLATES[boss.templateId]
  Object.assign(boss, room[0][8])
  me.materials.bomb = 6
  // pose une bombe sur `cell`, s'écarte par `path`, et la laisse sauter : rend l'explosion
  const bombAt = (cell, path) => {
    place(me, cell)
    assert.equal(engine.placeBomb(run, 'p1').ok, true)
    for (const [dx, dy] of path) step(engine, run, 'p1', dx, dy)
    const blasts = burn(engine, run)
    assert.equal(blasts.length, 1, 'la bombe saute au bout de son temps')
    return blasts[0]
  }
  // le monstre à deux cases de la bombe, en ligne ; le joueur sort de la croix
  const aside = [[0, 1], [0, 1], [1, 0]]
  let blast = bombAt(room[2][4], aside)
  assert.equal(engine.combatOf(run, 'p1'), null)
  const loss = Math.floor(template.maxHp * data.BOMB_RULES.enemyDamage)
  assert.ok(loss >= 1)
  assert.deepEqual(blast.enemies, [{ id: foe.id, hpLost: loss }])
  assert.deepEqual([blast.hurt, foe.currentHp, foe.shaken], [[], template.maxHp - loss, true])
  // quatre autres bombes : il ne tombe jamais sous un point de vie
  for (let n = 0; n < 4; n += 1) blast = bombAt(room[2][4], aside)
  assert.deepEqual([foe.currentHp, foe.alive !== false], [1, true])
  assert.ok(state.enemies.includes(foe), 'il est toujours sur la carte')
  // un boss : un dixième de sa vie seulement
  blast = bombAt(room[2][8], [[0, 1], [0, 1], [-1, 0]])
  assert.deepEqual(blast.enemies, [{ id: boss.id, hpLost: Math.floor(bossTemplate.maxHp * data.BOMB_RULES.bossDamage) }])
  assert.ok(data.BOMB_RULES.bossDamage < data.BOMB_RULES.enemyDamage)
})

test('un monstre sonné par une explosion laisse le premier coup, même s’il guettait dans l’ombre', () => {
  const { engine } = game
  // un monstre furtif surprend : c'est lui qui frappe le premier… sauf s'il vient d'être soufflé
  const opening = (shaken) => {
    const { run, room, me, foe } = yard(['warrior'])
    Object.assign(foe, room[0][0])
    place(me, room[0][1])
    foe.stealth = true
    if (shaken) foe.shaken = true
    engine.startCombat(run, 'p1', foe)
    return { actor: engine.combatOf(run, 'p1').actor, foe, log: me.eventLog.map((entry) => entry.message ?? entry.text ?? String(entry)).join('\n') }
  }
  const surprised = opening(false)
  assert.equal(surprised.actor, 'enemy')
  assert.doesNotMatch(surprised.log, /sonné/)
  const stunned = opening(true)
  assert.equal(stunned.actor, 'player')
  assert.equal(stunned.foe.shaken, undefined, 'cela ne vaut qu’une fois')
  assert.match(stunned.log, /sonné par l’explosion/)
})

test('une explosion s’entend de loin : elle réveille les dormeurs alentour, pas ceux qui sont hors de portée', () => {
  const { engine, data } = game
  const { run, state, room, me, foe } = yard(['warrior'])
  const boss = state.enemies.find((enemy) => enemy.isBoss)
  // un dormeur à six cases de la bombe (hors de la croix), un autre à neuf
  Object.assign(foe, room[0][5], { asleep: true })
  Object.assign(boss, room[0][8], { asleep: true })
  me.materials.bomb = 1
  place(me, room[2][1])
  assert.equal(engine.placeBomb(run, 'p1').ok, true)
  for (const [dx, dy] of [[1, 0], [1, 0], [1, 0]]) step(engine, run, 'p1', dx, dy)
  const [blast] = burn(engine, run)
  assert.equal(Math.abs(foe.x - blast.x) + Math.abs(foe.y - blast.y), data.BOMB_RULES.noise, 'le premier est juste à portée d’oreille')
  assert.deepEqual(blast.enemies, [], 'aucun des deux n’est dans la croix')
  assert.deepEqual(blast.woke, [foe.id])
  assert.deepEqual([Boolean(foe.asleep), Boolean(boss.asleep)], [false, true])
  assert.equal(engine.combatOf(run, 'p1'), null)
})

test('un tonneau de poudre : mèche allumée à la main, ou sauté de loin par l’archer et le mage', () => {
  const { engine, data } = game
  const { run, state, room, me, bo, cy } = yard(['warrior', 'archer', 'mage'])
  const barrelAt = (cell, id) => {
    const barrel = { id, x: cell.x, y: cell.y }
    state.barrels.push(barrel)
    return barrel
  }
  const a = barrelAt(room[0][4], 'barrel_a')
  // le guerrier : seulement à portée de main
  place(me, room[0][1])
  place(bo, room[4][0])
  place(cy, room[4][8])
  assert.deepEqual(engine.barrelsInReach(run, 'p1'), [])
  assert.deepEqual(engine.igniteBarrel(run, 'p1', a.id), { ok: false, reason: 'Ce tonneau n’est pas à portée.' })
  assert.equal(engine.nearbyInteractions(run, 'p1').some((entry) => entry.kind === 'barrel'), false)
  place(me, room[0][3])
  assert.deepEqual(engine.nearbyInteractions(run, 'p1').filter((entry) => entry.kind === 'barrel').map((entry) => [entry.key, entry.entity.far]), [['barrel:barrel_a', false]])
  const lit = engine.igniteBarrel(run, 'p1', a.id)
  assert.deepEqual([lit.ok, lit.far, lit.bomb.fuse, lit.bomb.barrel], [true, false, 3, true])
  assert.deepEqual([state.barrels.length, state.bombs.length], [0, 1], 'le tonneau est devenu une mèche qui brûle')
  for (let n = 0; n < 3; n += 1) step(engine, run, 'p1', -1, 0)
  assert.equal(state.bombs.length, 1, 'trois pas ne le font pas sauter')
  const booms = burn(engine, run)
  assert.deepEqual([booms.length, booms[0].barrel, booms[0].hurt, state.bombs.length], [1, true, [], 0])

  // l'archer : en ligne droite et dégagée, jusqu'à quatre cases — il saute tout de suite
  const b = barrelAt(room[0][8], 'barrel_b')
  place(bo, room[0][3]) // cinq cases : trop loin
  assert.deepEqual(engine.barrelsInReach(run, 'p2'), [])
  place(bo, room[1][4]) // pas en ligne
  assert.deepEqual(engine.barrelsInReach(run, 'p2'), [])
  place(bo, room[0][8 - data.BOMB_RULES.igniteRange])
  assert.deepEqual(engine.barrelsInReach(run, 'p2').map((entry) => [entry.barrel.id, entry.far]), [['barrel_b', true]])
  const shot = engine.igniteBarrel(run, 'p2', b.id)
  assert.deepEqual([shot.ok, shot.far, shot.blast.barrel, shot.blast.hurt, state.barrels.length, state.bombs.length], [true, true, true, [], 0, 0])
  // un mur entre eux : pas de tir
  const c = barrelAt(room[4][4], 'barrel_c')
  place(cy, room[4][7])
  assert.equal(engine.barrelsInReach(run, 'p3').length, 1)
  state.tiles[room[4][5].y] = state.tiles[room[4][5].y].slice(0, room[4][5].x) + '#' + state.tiles[room[4][5].y].slice(room[4][5].x + 1)
  assert.deepEqual(engine.barrelsInReach(run, 'p3'), [])
  assert.deepEqual(engine.igniteBarrel(run, 'p3', c.id), { ok: false, reason: 'Ce tonneau n’est pas à portée.' })
  assert.deepEqual(campaignProblems(engine, run), [])
})

test('une explosion en déclenche d’autres, désamorce les pieux et décroche le rocher d’une dalle', () => {
  const { engine } = game
  const { run, state, room, me } = yard(['warrior'])
  me.materials.bomb = 2
  // un tonneau à deux cases de la bombe, un mur fissuré contre le tonneau
  state.barrels.push({ id: 'barrel_x', x: room[0][5].x, y: room[0][5].y })
  const wall = { x: room[0][5].x, y: room[0][5].y - 1 }
  state.cracks = [{ id: 'crack_x', x: wall.x, y: wall.y, broken: false, hides: 'chest' }]
  // des pieux dans la croix, d'autres hors d'elle ; une dalle de rocher dans la croix
  state.traps.push(
    { id: 'spike_in', type: 'spike', x: room[0][1].x, y: room[0][1].y, triggered: false },
    { id: 'spike_out', type: 'spike', x: room[4][8].x, y: room[4][8].y, triggered: false },
    { id: 'rock', type: 'boulder', x: room[0][2].x, y: room[0][2].y, from: { x: room[4][2].x, y: room[4][2].y }, dir: { dx: 1, dy: 0 }, triggered: false },
  )
  place(me, room[0][3])
  engine.placeBomb(run, 'p1')
  for (let n = 0; n < 3; n += 1) step(engine, run, 'p1', 0, 1)
  // (il est à trois cases de la bombe, sous elle : ni la bombe ni le tonneau ne le touchent)
  const [blast] = burn(engine, run)
  assert.deepEqual([blast.chain.length, blast.chain[0].barrel, blast.chain[0].x], [1, true, room[0][5].x])
  assert.deepEqual(blast.chain[0].broken, [{ x: wall.x, y: wall.y, hides: 'chest' }], 'le tonneau, sauté par la bombe, ouvre le mur')
  assert.deepEqual([state.barrels.length, state.bombs.length, state.cracks[0].broken], [0, 0, true])
  assert.deepEqual(blast.traps.map((trap) => trap.id).sort(), ['rock', 'spike_in'])
  const byId = Object.fromEntries(state.traps.map((trap) => [trap.id, trap]))
  assert.deepEqual([byId.spike_in.triggered, byId.spike_out.triggered, byId.rock.triggered, Boolean(byId.rock.boulder)], [true, false, true, true])
  assert.deepEqual(state.blasts.map((entry) => entry.barrel), [false, true], 'deux explosions à animer')
})

test('un jet de flammes met le feu au tonneau posé dessus', () => {
  const { engine, data } = game
  const { run, state, room, me } = yard(['warrior'])
  place(me, room[4][8])
  state.traps.push({ id: 'jet', type: 'flame', x: room[1][2].x, y: room[1][2].y, triggered: false, offset: 0 })
  state.barrels.push({ id: 'barrel_f', x: room[1][2].x, y: room[1][2].y })
  const cycle = Object.values(data.TRAP_TIMING).filter((value) => Number.isFinite(value)).reduce((sum, value) => sum + value, 0)
  const events = advance(engine, run, cycle + 500).filter((event) => event.type === 'blast')
  assert.equal(events.length, 1, 'le tonneau saute au premier jet')
  assert.deepEqual([events[0].blast.barrel, state.barrels.length], [true, 0])
})

test('la bombe est un matériau de ceinture : on la fabrique, on l’achète, on la donne', () => {
  const { engine, data } = game
  const { run, room, me, bo, mapId } = yard(['warrior', 'mage'])
  const recipe = data.RECIPES.find((entry) => entry.id === 'recipe_bomb')
  assert.deepEqual([recipe.category, recipe.materials, recipe.result.kind, recipe.result.material], ['camp', { saltpeter: 2, ore: 1, resin: 1 }, 'material', 'bomb'])
  Object.assign(me.materials, { saltpeter: 2, ore: 1, resin: 1 })
  // (chez l'artificier du campement, pas sur une carte)
  assert.deepEqual(engine.craftItem(run, 'p1', 'recipe_bomb'), { ok: false, reason: 'Cela se fabrique au campement : artificier.' })
  const camp = engine.createRun({ name: 'Cam', classId: 'warrior', difficulty: 'normal' })
  const maker = camp.players.p1
  engine.unlockBuilding(camp, 'workshop')
  engine.enterHub(camp, 'p1', null)
  Object.assign(maker.materials, { saltpeter: 2, ore: 1, resin: 1, bomb: 0 })
  assert.equal(engine.craftItem(camp, 'p1', 'recipe_bomb').ok, true)
  assert.deepEqual([maker.materials.bomb, maker.materials.saltpeter, maker.materials.ore, maker.materials.resin], [1, 0, 0, 0])
  assert.equal(engine.craftItem(camp, 'p1', 'recipe_bomb').ok, false)
  Object.assign(me.materials, { saltpeter: 0, ore: 0, resin: 0, bomb: 1 })
  // chez le marchand : chère, deux en réserve
  const shop = data.CONSUMABLES_SHOP.find((entry) => entry.id === 'shop_bomb')
  assert.deepEqual([shop.material, shop.stock, shop.price >= 100], ['bomb', 2, true])
  me.gold = shop.price * 3
  assert.equal(engine.buyConsumable(run, 'p1', 'shop_bomb').ok, true)
  assert.equal(engine.buyConsumable(run, 'p1', 'shop_bomb').ok, true)
  assert.deepEqual([me.materials.bomb, me.gold], [3, shop.price])
  assert.equal(engine.buyConsumable(run, 'p1', 'shop_bomb').ok, false, 'la réserve est vide')
  // un allié voisin en reçoit une
  place(me, room[2][0])
  place(bo, room[2][1])
  assert.equal(engine.giveToAlly(run, 'p1', 'p2', { material: 'bomb', quantity: 2 }).ok, true)
  assert.deepEqual([me.materials.bomb, bo.materials.bomb], [1, 2])
  assert.equal(run.players.p2.mapId, mapId)
  assert.deepEqual(campaignProblems(engine, run), [])
})

test('fissures, tonneaux et salpêtre à la création d’un étage : jamais sur le chemin, toujours ouvrables', () => {
  const { engine, data } = game
  let cracks = 0
  let barrels = 0
  let veins = 0
  let floors = 0
  for (let seed = 1; seed <= 40; seed += 1) {
    seeded(seed * 7919, () => {
      const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
      for (const mapId of data.MAP_ORDER.slice(0, 9)) {
        if (mapId !== run.players.p1.mapId) engine.navigateToMap(run, 'p1', mapId)
        const state = run.world.maps[mapId]
        const map = engine.mapOf(run, mapId)
        const floor = (x, y) => state.tiles[y]?.[x] === '.'
        floors += 1
        // (les fissures et les tonneaux que dessinent les zones à obstacles, et le tonneau d'un passage clé,
        // viennent en plus : voir obstacles.test.mjs)
        const drawnCracks = state.cracks.filter((crack) => !crack.zone)
        const drawnBarrels = state.barrels.filter((barrel) => !barrel.zone && !barrel.passage)
        assert.ok(drawnCracks.length <= 2 && drawnBarrels.length <= drawnCracks.length, `${mapId} : deux fissures au plus, un tonneau par fissure au plus`)
        assert.deepEqual([state.bombs, state.blasts, state.blastSeq], [[], [], 0])
        const held = new Set([state.start, state.exit, state.secretPortal, state.backPortal, state.campPortal, ...state.npcs, ...state.chests, ...state.resources, ...state.enemies, ...state.traps].filter(Boolean).map((entry) => `${entry.x},${entry.y}`))
        for (const crack of drawnCracks) {
          cracks += 1
          assert.equal(state.tiles[crack.y][crack.x], '#', `${mapId} : la fissure tient sur un mur`)
          const doors = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => floor(crack.x + dx, crack.y + dy))
          assert.equal(doors.length, 1, `${mapId} : une niche — du sol d’un seul côté, l’ouvrir ne crée pas de raccourci`)
          assert.ok(crack.x >= 1 && crack.x < map.width - 2 && crack.y >= 1 && crack.y < map.height - 1, `${mapId} : ni sur le bord, ni là où la carte s’agrandit`)
          assert.ok(['chest', 'vein'].includes(crack.hides) && crack.broken === false)
          // ni sur ni contre un mur qu'un levier ouvre (la niche d'une cache, un passage secret) : les deux
          // ouverts, ils feraient un tunnel à travers la bande de mur
          const leverWalls = [...(map.levers ?? []), ...(state.cacheLevers ?? [])].flatMap((lever) => lever.opensWalls ?? []).concat(map.leverPuzzle?.opensWalls ?? [])
          assert.ok(!leverWalls.some((wall) => Math.abs(wall.x - crack.x) + Math.abs(wall.y - crack.y) <= 1), `${mapId} : ni sur ni contre un mur à levier`)
        }
        for (const barrel of drawnBarrels) {
          barrels += 1
          assert.ok(floor(barrel.x, barrel.y) && !held.has(`${barrel.x},${barrel.y}`), `${mapId} : le tonneau est sur du sol libre`)
          const crack = drawnCracks.find((entry) => Math.abs(entry.x - barrel.x) + Math.abs(entry.y - barrel.y) === 1)
          assert.ok(crack, `${mapId} : le tonneau est sur le seuil d’une fissure`)
        }
        if (mapId === data.MAP_ORDER[0] && drawnCracks.length) {
          assert.ok(drawnBarrels.length >= 1 || drawnCracks.every((crack) => held.has([[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => `${crack.x + dx},${crack.y + dy}`).find((key) => floor(...key.split(',').map(Number))))), 'première carte : un tonneau devant la fissure, sauf seuil déjà pris')
        }
        for (const vein of state.resources.filter((entry) => entry.type === 'saltpeter')) {
          veins += 1
          assert.ok(floor(vein.x, vein.y) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => state.tiles[vein.y + dy]?.[vein.x + dx] === '#'), `${mapId} : le salpêtre est sur du sol, contre une paroi`)
          assert.equal(vein.charges, data.SALTPETER_RULES.charges * (state.modifiers.includes('rich_vein') ? 2 : 1), `${mapId} : ses charges (doublées par un filon riche)`)
        }
        assert.ok(state.resources.filter((entry) => entry.type === 'saltpeter').length <= 2)
        // chaque tonneau ouvre bien sa fissure, et la niche ne débouche sur rien d'autre
        const copy = engine.hydrateRun(saved(run))
        const copyState = copy.world.maps[mapId]
        for (const barrel of copyState.barrels.filter((entry) => !entry.zone && !entry.passage).map((entry) => ({ ...entry }))) {
          // (deux tonneaux assez proches sautent ensemble : le second est parti avec le premier)
          if (!copyState.barrels.some((entry) => entry.id === barrel.id)) continue
          copy.players.p1.position = { x: barrel.x, y: barrel.y }
          copyState.enemies = []
          copyState.traps = []
          assert.equal(engine.igniteBarrel(copy, 'p1', barrel.id).ok, true)
          const events = []
          for (let left = data.BOMB_RULES.fuseMs + 200; left > 0; left -= 100) events.push(...engine.tickWorld(copy, 100))
          const broken = events.filter((event) => event.type === 'blast').flatMap((event) => event.blast.broken)
          assert.ok(broken.some((cell) => drawnCracks.some((crack) => crack.x === cell.x && crack.y === cell.y && crack.hides === cell.hides)), `${mapId} : le tonneau ouvre sa fissure`)
          for (const cell of broken) {
            assert.equal(copyState.tiles[cell.y][cell.x], '.')
            // Une explosion en chaîne peut aussi ouvrir l'entrée d'une salle voisine.
            if (cell.hides === 'room') {
              assert.ok(copyState.cracks.some((crack) => crack.zone && crack.broken && crack.x === cell.x && crack.y === cell.y))
              continue
            }
            assert.ok(copyState.chests.some((chest) => chest.x === cell.x && chest.y === cell.y) || copyState.resources.some((resource) => resource.x === cell.x && resource.y === cell.y), `${mapId} : la niche cache quelque chose`)
          }
        }
        assert.deepEqual(campaignProblems(engine, run), [])
      }
    })
  }
  // sur 360 étages : des fissures sur la plupart, des tonneaux sur une bonne part, du salpêtre souvent
  assert.equal(floors, 360)
  assert.ok(cracks > floors * 0.4, `des fissures sur les étages (${cracks} pour ${floors})`)
  assert.ok(barrels > cracks * 0.3 && barrels < cracks, `des tonneaux devant une partie des fissures (${barrels} pour ${cracks})`)
  // (mesuré sur 2 700 étages : une paroi pour deux étages environ — le seuil laisse de la marge au hasard)
  assert.ok(veins > floors * 0.35 && veins < floors * 1.4, `du salpêtre (${veins} pour ${floors})`)
})

test('une fissure ne tombe jamais contre un passage secret dessiné : bombe et levier n’en feraient pas un tunnel', () => {
  const { engine, data } = game
  // les cartes dessinées qui ont des murs à levier (passages secrets, énigme des leviers)
  const run0 = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  const wallsOf = (map) => [...(map.levers ?? []).flatMap((lever) => lever.opensWalls ?? []), ...(map.leverPuzzle?.opensWalls ?? [])]
  const maps = data.MAP_ORDER.filter((mapId) => wallsOf(engine.mapOf(run0, mapId)).length)
  assert.ok(maps.length >= 4, `des cartes à passages secrets dessinés (${maps.join(', ')})`)
  // (aujourd'hui, aucun mur de ces cartes qui ferait une niche ne touche un passage secret : ce test garde
  // la règle pour les cartes à venir — les caches à levier tirées au hasard, elles, sont vues plus haut)
  for (let seed = 1; seed <= 20; seed += 1) {
    seeded(seed * 4801, () => {
      const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
      for (const mapId of maps) {
        engine.navigateToMap(run, 'p1', mapId)
        const walls = wallsOf(engine.mapOf(run, mapId))
        for (const crack of run.world.maps[mapId].cracks.filter((entry) => !entry.zone)) {
          assert.ok(!walls.some((wall) => Math.abs(wall.x - crack.x) + Math.abs(wall.y - crack.y) <= 1), `${mapId}, graine ${seed * 4801} : fissure en ${crack.x},${crack.y}, contre un mur à levier`)
        }
      }
    })
  }
})

test('ni fissure ni tonneau ni salpêtre dans le tutoriel et les zones secrètes', () => {
  const { engine, data } = game
  for (let seed = 1; seed <= 12; seed += 1) {
    seeded(seed * 31, () => {
      const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
      const secret = engine.generateProceduralSecretRoom(run, 'p1')
      const ids = [data.TUTORIAL_MAP_ID, ...Object.keys(data.MAPS).filter((id) => data.MAPS[id].isSecret || data.MAPS[id].isSecretRoom), secret?.id ?? secret].filter((id) => typeof id === 'string' && data.MAPS[id])
      assert.ok(ids.length >= 3)
      for (const mapId of ids) {
        engine.navigateToMap(run, 'p1', mapId)
        const state = run.world.maps[mapId]
        assert.deepEqual([state.cracks, state.barrels, state.resources.filter((entry) => entry.type === 'saltpeter')], [[], [], []], mapId)
      }
    })
  }
})

test('une ceinture abîmée ou absente est remise d’aplomb, et voyage avec la fiche du personnage', () => {
  const { engine } = game
  const { run, me } = yard(['warrior'])
  me.tools = { pickaxe: 3, axe: 'grosse', sickle: 9, marteau: 4 }
  me.materials.bomb = 2
  const loaded = engine.hydrateRun(saved(run))
  assert.deepEqual(loaded.players.p1.tools, { pickaxe: 3, axe: 1, sickle: 4, shovel: 0 }, 'rangs bornés, outil inconnu oublié, jamais sous le rang de départ')
  assert.equal(loaded.players.p1.materials.bomb, 2)
  // une partie d'avant la ceinture
  const old = saved(run)
  delete old.players.p1.tools
  delete old.players.p1.materials.bomb
  delete old.players.p1.materials.saltpeter
  for (const state of Object.values(old.world.maps)) {
    for (const key of ['cracks', 'barrels', 'bombs', 'blasts', 'blastSeq']) delete state[key]
  }
  const migrated = engine.hydrateRun(old)
  assert.deepEqual(migrated.players.p1.tools, { pickaxe: 1, axe: 1, sickle: 0, shovel: 0 })
  assert.deepEqual([migrated.players.p1.materials.bomb, migrated.players.p1.materials.saltpeter], [0, 0])
  for (const state of Object.values(migrated.world.maps)) {
    assert.deepEqual([state.cracks, state.barrels, state.bombs, state.blasts, state.blastSeq], [[], [], [], [], 0])
  }
  assert.deepEqual(campaignProblems(engine, migrated), [])
  // la fiche : la ceinture arrive dans la campagne d'un autre
  const sheet = engine.characterSheet(loaded.players.p1)
  assert.deepEqual(sheet.tools, { pickaxe: 3, axe: 1, sickle: 4, shovel: 0 })
  const host = engine.createRun({ name: 'Hôte', classId: 'mage', difficulty: 'normal' })
  const joined = engine.addPlayer(host, { name: 'Ana', classId: 'warrior', sheet })
  const guest = host.players[joined.id ?? joined.pid ?? host.playerOrder.at(-1)]
  assert.deepEqual([guest.tools, guest.materials.bomb], [{ pickaxe: 3, axe: 1, sickle: 4, shovel: 0 }, 2])
  // une fiche trafiquée
  const odd = engine.addPlayer(host, { name: 'Bo', classId: 'archer', sheet: { ...sheet, name: 'Bo', classId: 'archer', tools: ['x'], equipment: {}, inventory: [] } })
  assert.deepEqual(host.players[odd.id ?? odd.pid ?? host.playerOrder.at(-1)].tools, { pickaxe: 1, axe: 1, sickle: 0, shovel: 0 })
})
