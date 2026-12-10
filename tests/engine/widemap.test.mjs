/**
 * Cartes en plusieurs parties : dans une campagne à plusieurs, chaque carte de la progression a une
 * partie par joueur présent (deux, trois, quatre), chacune à droite de la précédente et reliée à elle
 * par des passages dans le mur commun. Les PNJ que personne n'a encore rencontrés sont répartis au
 * hasard entre les parties. En solo, rien ne change.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { botsFor, calmFloor, campaignProblems, openPlan, saved, seeded, useGame, withoutCoop } from './lib/harness.mjs'

const game = useGame()

const VIEW = 16
const ROWS = 12
const key = (x, y) => `${x},${y}`

/** Les cases qu'on rejoint à pied depuis `from`, dans ces cases (clés « x,y »). */
function reachableFrom(tiles, from) {
  const seen = new Set()
  const queue = []
  const visit = (x, y) => {
    if (tiles[y]?.[x] !== '.' || seen.has(key(x, y))) return
    seen.add(key(x, y))
    queue.push([x, y])
  }
  visit(from.x, from.y)
  while (queue.length) {
    const [x, y] = queue.pop()
    visit(x + 1, y)
    visit(x - 1, y)
    visit(x, y + 1)
    visit(x, y - 1)
  }
  return seen
}

/** Les passages d'une carte agrandie : les lignes où le mur commun est ouvert des deux côtés. */
const gatesOf = (state) => state.tiles.map((row, y) => (row[VIEW - 1] === '.' && row[VIEW] === '.' ? y : -1)).filter((y) => y >= 0)

/** Campagne solo dont le héros est posé sur la carte `mapId`. */
function soloOn(mapId) {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  if (mapId !== data.MAP_ORDER[0]) engine.navigateToMap(run, 'p1', mapId)
  // (les règles d'étage — brume qui se referme, monstres furtifs… — changent le peuplement : elles ont leurs tests)
  calmFloor(run.world.maps[mapId])
  return run
}

test('en solo, les cartes ne changent pas', () => {
  const { engine, data } = game
  for (const mapId of data.MAP_ORDER) {
    seeded(3, () => {
      const run = soloOn(mapId)
      const state = run.world.maps[mapId]
      assert.equal(engine.isGroupCampaign(run), false)
      assert.equal(state.width, undefined, `${mapId} : pas de deuxième partie`)
      assert.ok(state.tiles.every((row) => row.length === VIEW), `${mapId} : ${VIEW} cases de large`)
      const map = engine.currentMap(run, 'p1')
      assert.equal(map, data.MAPS[mapId], 'la carte est sa définition, telle quelle')
      assert.equal(map.viewWidth, undefined)
    })
  }
  // et une partie solo jouée longtemps ne voit jamais de deuxième partie
  seeded(4, () => {
    const holder = { run: game.engine.createRun({ name: 'Ana', classId: 'archer', difficulty: 'normal' }) }
    const [{ bot }] = botsFor(game, holder, 4)
    for (let step = 0; step < 300 && !holder.run.gameOver; step += 1) bot.step()
    for (const [mapId, state] of Object.entries(holder.run.world.maps)) {
      assert.equal(state.width, undefined, mapId)
      assert.ok(game.engine.playerOf(holder.run, 'p1').position.x < VIEW)
    }
  })
})

test('à plusieurs, chaque carte de la progression reçoit une deuxième partie reliée à la première', () => {
  const { engine, data } = game
  const mouths = { all: 0, onNode: 0 }
  const harvest = { drawn: 0, kept: 0 }
  for (const mapId of data.MAP_ORDER) {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      seeded(seed, () => {
        const run = soloOn(mapId)
        const before = saved(run.world.maps[mapId])
        engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
        // (la réserve d'un défi à plusieurs — une herse, parfois un mur, un coffre — a ses tests : coopchallenge.test.mjs)
        const state = withoutCoop(run.world.maps[mapId])
        const label = `${mapId}, graine ${seed}`

        assert.equal(state.width, VIEW * 2, `${label} : deux écrans de large`)
        assert.equal(state.tiles.length, ROWS)
        assert.ok(state.tiles.every((row) => typeof row === 'string' && row.length === VIEW * 2), `${label} : toutes les lignes ont la même largeur`)
        const map = engine.mapOf(run, mapId)
        assert.equal(map.width, VIEW * 2)
        assert.equal(map.viewWidth, VIEW, 'l’écran montre une partie à la fois')
        assert.equal(map.height, ROWS)
        assert.equal(map.id, mapId)
        assert.equal(data.MAPS[mapId].width, VIEW, 'la définition de la carte n’est pas modifiée')

        // les passages
        const gates = gatesOf(state)
        assert.ok(gates.length >= 1 && gates.length <= 2, `${label} : ${gates.length} passage(s)`)
        if (gates.length === 2) assert.ok(Math.abs(gates[0] - gates[1]) >= 4, `${label} : deux passages éloignés`)
        // on n'a pas à marcher sur un portail, un PNJ, un coffre ou un piège pour atteindre un passage
        const special = [before.start, before.exit, before.secretPortal, before.backPortal, before.campPortal, ...before.npcs, ...before.chests, ...before.traps]
          .filter(Boolean)
          .map((entity) => key(entity.x, entity.y))
        // (un filon ou un arbre, on marche dessus : toléré quand les zones ne laissent pas d'autre ligne — rare)
        const nodes = before.resources.map((entity) => key(entity.x, entity.y))
        for (const gate of gates) {
          let x = VIEW - 1
          while (before.tiles[gate][x] !== '.') x -= 1
          assert.ok(!special.includes(key(x, gate)), `${label} : le passage de la ligne ${gate} ne donne pas sur une case occupée (${x},${gate})`)
          mouths.all += 1
          if (nodes.includes(key(x, gate))) mouths.onNode += 1
        }

        // la première partie est intacte, à part les cases percées (des murs devenus du sol)
        const carved = []
        for (let y = 0; y < ROWS; y += 1) {
          for (let x = 0; x < VIEW; x += 1) {
            if (state.tiles[y][x] === before.tiles[y][x]) continue
            assert.equal(state.tiles[y][x], '.', `${label} : case ${x},${y} percée`)
            assert.ok(gates.includes(y), `${label} : on ne perce que sur une ligne de passage`)
            carved.push(key(x, y))
          }
        }
        assert.ok(carved.length >= gates.length, `${label} : le mur commun est percé`)
        // murs extérieurs conservés
        assert.ok(/^#+$/.test(state.tiles[0]) && /^#+$/.test(state.tiles[ROWS - 1]), `${label} : murs du haut et du bas`)
        assert.ok(state.tiles.every((row) => row[VIEW * 2 - 1] === '#'), `${label} : mur du fond`)

        // tout le sol de la deuxième partie se rejoint à pied depuis le départ
        const opened = openPlan(state)
        const after = reachableFrom(opened, state.start)
        let floor = 0
        for (let y = 0; y < ROWS; y += 1) {
          for (let x = VIEW; x < VIEW * 2; x += 1) {
            if (opened[y][x] !== '.') continue
            floor += 1
            assert.ok(after.has(key(x, y)), `${label} : case ${x},${y} de la deuxième partie accessible`)
          }
        }
        // (une partie assemblée dont les zones ont des douves ou des cloisons en offre un peu moins qu'un tracé dessiné)
        assert.ok(floor >= 80, `${label} : ${floor} cases de sol dans la deuxième partie`)

        // et elle n'ouvre rien de ce qui était fermé dans la première (murs à levier)
        const reachBefore = reachableFrom(openPlan(before), before.start)
        for (const cell of after) {
          const [x] = cell.split(',').map(Number)
          if (x >= VIEW || carved.includes(cell)) continue
          assert.ok(reachBefore.has(cell), `${label} : la case ${cell} n’était pas accessible avant`)
        }

        // ce qui existait n'a pas bougé
        for (const field of ['start', 'exit', 'secretPortal', 'backPortal', 'campPortal', 'layoutVariant']) {
          assert.deepEqual(saved(state[field]), before[field], `${label} : ${field}`)
        }
        // (les pièges : ceux de la première partie ; une zone à pics de la nouvelle partie apporte les siens)
        assert.deepEqual(saved(state.traps.filter((trap) => trap.x < VIEW)), before.traps, `${label} : traps`)
        assert.ok(state.traps.filter((trap) => trap.x >= VIEW).every((trap) => trap.type === 'spike' && state.tiles[trap.y][trap.x] === '.'), `${label} : dans la nouvelle partie, seulement les pics d’une zone`)
        // les PNJ sont les mêmes ; ceux que personne n'a rencontrés ont pu changer de place (voir plus bas)
        const strip = (npc) => ({ ...npc, x: 0, y: 0 })
        assert.deepEqual(saved(state.npcs).map(strip), before.npcs.map(strip), `${label} : mêmes PNJ`)
        // celui qui reste garde sa case ; celui qui déménage va dans la nouvelle partie, sur du sol qu'on rejoint à pied
        const walkable = reachableFrom(openPlan(state), state.start)
        state.npcs.forEach((npc, index) => {
          const was = before.npcs[index]
          if (npc.x === was.x && npc.y === was.y) return
          assert.ok(npc.x >= VIEW && walkable.has(key(npc.x, npc.y)), `${label} : ${npc.name} a déménagé dans la deuxième partie, sur du sol accessible`)
        })
        // les cases déjà découvertes le restent (l'arrivée du nouveau venu en découvre d'autres autour de lui)
        for (const cell of before.discovered) assert.ok(state.discovered.includes(cell), `${label} : case ${cell} toujours découverte`)
        assert.deepEqual(saved(state.enemies.slice(0, before.enemies.length)), before.enemies, `${label} : ennemis de la première partie`)
        assert.deepEqual(saved(state.chests.slice(0, before.chests.length)), before.chests, `${label} : coffres de la première partie`)
        assert.deepEqual(saved(state.resources.slice(0, before.resources.length)), before.resources, `${label} : ressources de la première partie`)

        // peuplement de la deuxième partie
        // (à partir de la quatrième carte, le second boss vient en plus : voir twinboss.test.mjs)
        const arrived = state.enemies.slice(before.enemies.length)
        // (… comme ce que dessinent les zones à obstacles d'une partie assemblée : voir obstacles.test.mjs)
        const newEnemies = arrived.filter((enemy) => !enemy.isBoss && !enemy.zone)
        assert.equal(arrived.filter((enemy) => enemy.isBoss).length, data.MAP_ORDER.indexOf(mapId) >= engine.TWIN_BOSS_FROM_MAP_INDEX ? 1 : 0, `${label} : second boss`)
        const expected = Math.min(6, Math.max(2, data.MAPS[mapId].enemies.length))
        assert.equal(newEnemies.length, data.MAPS[mapId].enemies.length ? expected : 0, `${label} : monstres de la deuxième partie`)
        const templates = data.MAPS[mapId].enemies.map((spawn) => spawn.templateId)
        const ids = new Set(state.enemies.map((enemy) => enemy.id))
        assert.equal(ids.size, state.enemies.length, `${label} : identifiants d’ennemis uniques`)
        for (const enemy of newEnemies) {
          assert.ok(enemy.x >= VIEW && state.tiles[enemy.y][enemy.x] === '.', `${label} : monstre sur le sol de la deuxième partie`)
          assert.ok(enemy.alive && !enemy.isBoss && templates.includes(enemy.templateId), `${label} : monstre du lieu`)
          for (const gate of gates) {
            assert.ok(Math.abs(enemy.x - VIEW) + Math.abs(enemy.y - gate) > 2, `${label} : pas de monstre au débouché d’un passage`)
          }
        }
        const newChests = state.chests.slice(before.chests.length).filter((chest) => !chest.zone)
        assert.equal(newChests.length, 1, `${label} : un coffre de plus`)
        assert.ok(newChests[0].x >= VIEW && newChests[0].opened === false && newChests[0].rarityBias, `${label} : coffre fermé dans la deuxième partie`)
        const newResources = state.resources.slice(before.resources.length).filter((resource) => !resource.zone && !data.OBSTACLE_WORKS[resource.type])
        // deux à récolter comme dans la première, et le matériau du palier de la région (cristal, ossements, cocon) :
        // tirés, puis la moitié gardée (deux fois moins de ressources, 2026-12-10)
        const sure = data.REGIONAL_NODES.filter((rule) => rule.chance >= 1 && data.MAP_ORDER.indexOf(mapId) >= rule.fromMap)
        const drawn = (data.MAPS[mapId].resources?.length ? 2 : 0) + sure.length
        assert.ok(newResources.length <= drawn, `${label} : ressources de la deuxième partie (${newResources.length} sur ${drawn} tirées)`)
        harvest.drawn += drawn
        harvest.kept += newResources.length
        const rare = newResources.map((resource) => resource.type).filter((type) => sure.some((rule) => rule.type === type))
        assert.ok(rare.every((type, index) => rare.indexOf(type) === index), `${label} : le matériau du palier, une fois au plus, dans la deuxième partie`)
        for (const resource of newResources) assert.ok(resource.x >= VIEW && resource.charges > 0 && resource.type, `${label} : ressource à récolter`)
        const taken = [...state.enemies.filter((enemy) => enemy.alive), ...state.chests, ...state.resources, ...state.npcs].map((entity) => key(entity.x, entity.y))
        assert.equal(new Set(taken).size, taken.length, `${label} : une seule chose par case`)

        assert.deepEqual(campaignProblems(engine, run), [], label)
      })
    }
  }
  assert.ok(mouths.onNode <= mouths.all * 0.03, `un passage donne rarement sur un filon ou un arbre (${mouths.onNode} sur ${mouths.all})`)
  assert.ok(harvest.kept > harvest.drawn * 0.35 && harvest.kept < harvest.drawn * 0.65, `la moitié des ressources tirées dans la deuxième partie (${harvest.kept} sur ${harvest.drawn})`)
})

test('les six tracés de deuxième partie sont utilisés, retournements compris', () => {
  const { engine, data } = game
  const seen = new Set()
  for (let seed = 1; seed <= 60; seed += 1) {
    seeded(seed, () => {
      const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
      engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
      const state = run.world.maps[data.MAP_ORDER[0]]
      seen.add(state.tiles.map((row) => row.slice(VIEW + 1)).join('|'))
    })
  }
  assert.ok(seen.size >= 12, `${seen.size} deuxièmes parties différentes sur 60 campagnes`)
  for (const layout of data.MAP_EXTENSION_LAYOUTS) {
    assert.equal(layout.length, data.MAP_EXTENSION_HEIGHT)
    assert.ok(layout.every((row) => row.length === data.MAP_EXTENSION_WIDTH && /^#[#.~]+#$/.test(row)))
    assert.ok(/^#+$/.test(layout[0]) && /^#+$/.test(layout.at(-1)), 'mur en haut et en bas')
    const floor = layout.flatMap((row, y) => [...row].map((cell, x) => (cell === '.' ? key(x, y) : null)).filter(Boolean))
    const [x, y] = floor[0].split(',').map(Number)
    assert.equal(reachableFrom(layout, { x, y }).size, floor.length, 'tout le sol d’un tracé se tient')
  }
})

/** Les passages entre la partie `index` et la suivante : les lignes où leur mur commun est ouvert des deux côtés. */
const gatesAfter = (state, index) => state.tiles.map((row, y) => (row[VIEW * (index + 1) - 1] === '.' && row[VIEW * (index + 1)] === '.' ? y : -1)).filter((y) => y >= 0)
const partOf = (entity) => Math.floor(entity.x / VIEW)

test('une partie par joueur présent : trois à trois, quatre à quatre, chacune reliée à la précédente', () => {
  const { engine, data } = game
  for (const mapId of [data.MAP_ORDER[0], data.MAP_ORDER[1], data.MAP_ORDER[4], data.MAP_ORDER[9]]) {
    for (const seed of [1, 2, 3, 4]) {
      seeded(seed, () => {
        const run = soloOn(mapId)
        const label = `${mapId}, graine ${seed}`
        const names = [['Bo', 'mage'], ['Cy', 'archer'], ['Di', 'druid']]
        names.forEach(([name, classId], index) => {
          const before = saved(run.world.maps[mapId])
          // chacun rejoint Ana, là où elle est
          engine.addPlayer(run, { name, classId, join: 'p1' })
          const state = withoutCoop(run.world.maps[mapId])
          const parts = index + 2
          assert.equal(state.width, VIEW * parts, `${label} : ${parts} parties à ${parts} joueurs`)
          assert.ok(state.tiles.every((row) => typeof row === 'string' && row.length === VIEW * parts), `${label} : lignes de même largeur`)
          const map = engine.mapOf(run, mapId)
          assert.deepEqual([map.width, map.viewWidth, map.height], [VIEW * parts, VIEW, ROWS])
          assert.ok(/^#+$/.test(state.tiles[0]) && /^#+$/.test(state.tiles[ROWS - 1]) && state.tiles.every((row) => row.at(-1) === '#'), `${label} : murs extérieurs`)
          // ce qui existait n'a pas bougé : seules des cases du mur commun ont été percées
          const gates = gatesAfter(state, parts - 2)
          assert.ok(gates.length >= 1 && gates.length <= 2, `${label} : ${gates.length} passage(s) vers la partie ${parts}`)
          for (let y = 0; y < ROWS; y += 1) {
            for (let x = 0; x < before.tiles[y].length; x += 1) {
              if (state.tiles[y][x] === before.tiles[y][x]) continue
              assert.equal(state.tiles[y][x], '.', `${label} : case ${x},${y} percée`)
              assert.ok(gates.includes(y) && x >= VIEW * (parts - 2), `${label} : on ne perce que le dernier mur commun, sur une ligne de passage`)
            }
          }
          // tout le sol de la nouvelle partie se rejoint à pied depuis le départ
          const reach = reachableFrom(openPlan(state), state.start)
          // (sa taille : son sol, et ce que les zones d'une partie assemblée y posent — obstacles, eau)
          let floor = 0
          for (let y = 0; y < ROWS; y += 1) {
            for (let x = VIEW * (parts - 1); x < VIEW * parts; x += 1) {
              if (state.tiles[y][x] === '#') continue
              floor += 1
              if (state.tiles[y][x] !== '.') continue
              assert.ok(reach.has(key(x, y)), `${label} : case ${x},${y} de la partie ${parts} accessible`)
            }
          }
          assert.ok(floor >= 80, `${label} : ${floor} cases hors murs dans la partie ${parts}`)
          // elle est peuplée comme les autres : ses monstres, un coffre, de quoi récolter
          const fresh = (list, old) => list.slice(old.length)
          // (le second boss des cartes avancées, posé à la première arrivée, se compte à part)
          // … comme ce que dessinent les zones à obstacles d'une partie assemblée (dormeurs, coffres : voir obstacles.test.mjs)
          const enemies = fresh(state.enemies, before.enemies).filter((enemy) => !enemy.isBoss && !enemy.zone)
          const wanted = data.MAPS[mapId].enemies.length ? Math.min(6, Math.max(2, data.MAPS[mapId].enemies.length)) : 0
          assert.equal(enemies.length, wanted, `${label} : monstres de la partie ${parts}`)
          assert.ok(enemies.every((enemy) => partOf(enemy) === parts - 1 && enemy.alive && !enemy.isBoss && state.tiles[enemy.y][enemy.x] === '.'))
          const chests = fresh(state.chests, before.chests).filter((chest) => !chest.zone)
          assert.deepEqual(chests.map(partOf), [parts - 1], `${label} : un coffre dans la partie ${parts}`)
          assert.ok(fresh(state.resources, before.resources).every((entry) => partOf(entry) === parts - 1))
          assert.deepEqual(saved(state.enemies.slice(0, before.enemies.length)), before.enemies, `${label} : les monstres déjà là n’ont pas bougé`)
          for (const cell of before.discovered) assert.ok(state.discovered.includes(cell))
          const taken = [...state.enemies.filter((enemy) => enemy.alive), ...state.chests, ...state.resources, ...state.npcs].map((entity) => key(entity.x, entity.y))
          assert.equal(new Set(taken).size, taken.length, `${label} : une seule chose par case`)
          state.npcs.forEach((npc, at) => {
            const was = before.npcs[at]
            if (npc.x === was.x && npc.y === was.y) return
            assert.ok(partOf(npc) === parts - 1 && reach.has(key(npc.x, npc.y)), `${label} : ${npc.name} a déménagé dans la partie ${parts}, sur du sol accessible`)
          })
          // le nouveau venu est posé sur la carte agrandie, loin des autres
          const newcomer = run.players[run.playerOrder.at(-1)]
          assert.ok(reach.has(key(newcomer.position.x, newcomer.position.y)), `${label} : le nouveau venu est sur du sol`)
          assert.deepEqual(campaignProblems(engine, run), [], label)
        })
        // l'expérience suit : la moitié à deux parties, le tiers à trois, le quart à quatre
        assert.equal(engine.groupXpShare(run, mapId), 1 / 4)
      })
    }
  }
})

test('les parties suivent le nombre de joueurs présents ; une carte ne rétrécit pas, et ne grandit plus une fois son boss tombé', () => {
  const { engine, data } = game
  seeded(8, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    const first = data.MAP_ORDER[0]
    const width = (mapId = first) => run.world.maps[mapId].width
    assert.equal(width(), undefined, 'seule : une partie')
    assert.equal(engine.groupXpShare(run, first), 0.5)
    engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
    assert.equal(width(), VIEW * 2, 'à deux : deux parties')
    assert.equal(engine.groupXpShare(run, first), 0.5)
    assert.equal(engine.growMapForParty(run, first), 0, 'rien de plus tant qu’on est deux')
    // un absent ne compte pas : Bo parti, Cy arrive, ils ne sont que deux présents
    engine.setPlayerPresence(run, 'p2', false)
    engine.addPlayer(run, { name: 'Cy', classId: 'archer' })
    assert.equal(width(), VIEW * 2, 'deux présents : toujours deux parties')
    // Bo revient : ils sont trois
    const monsters = run.world.maps[first].enemies.length
    engine.setPlayerPresence(run, 'p2', true)
    assert.equal(width(), VIEW * 3, 'à trois : une troisième partie')
    assert.ok(run.world.maps[first].enemies.length > monsters, 'avec ses monstres')
    assert.equal(engine.groupXpShare(run, first), 1 / 3)
    // partir ne retire rien, revenir n'ajoute rien
    const tiles = saved(run.world.maps[first].tiles)
    engine.setPlayerPresence(run, 'p3', false)
    assert.equal(width(), VIEW * 3, 'une carte ne rétrécit pas')
    engine.setPlayerPresence(run, 'p3', true)
    assert.deepEqual(saved(run.world.maps[first].tiles), tiles, 'ni ne se refait')
    // une carte où l'on arrive ensuite naît avec ses trois parties
    engine.navigateToMap(run, 'p2', data.MAP_ORDER[3])
    assert.equal(width(data.MAP_ORDER[3]), VIEW * 3)
    assert.equal(engine.currentMap(run, 'p2').viewWidth, VIEW)
    assert.equal(engine.currentMap(run, 'p1').id, first)
    // le boss de la première carte tombe : un quatrième joueur n'y ajoute plus rien, mais ailleurs si
    run.world.maps[first].bossDefeated = true
    engine.addPlayer(run, { name: 'Di', classId: 'druid' })
    assert.equal(width(), VIEW * 3, 'boss tombé : la carte ne grandit plus')
    engine.navigateToMap(run, 'p4', data.MAP_ORDER[3])
    assert.equal(width(data.MAP_ORDER[3]), VIEW * 4, 'à quatre sur une carte dont le boss vit : quatre parties')
    assert.equal(engine.groupXpShare(run, data.MAP_ORDER[3]), 1 / 4)
    engine.navigateToMap(run, 'p4', data.MAP_ORDER[5])
    assert.equal(width(data.MAP_ORDER[5]), VIEW * 4, 'et une carte neuve en a quatre d’emblée')

    // les zones secrètes gardent leur taille, et l'expérience y reste à la moitié
    const secret = engine.generateProceduralSecretDungeon(run, 'p1')
    engine.navigateToMap(run, 'p1', secret)
    assert.equal(run.world.maps[secret].width, undefined, 'un donjon secret n’a qu’une partie')
    assert.equal(engine.groupXpShare(run, secret), 0.5)
    const room = engine.generateProceduralSecretRoom(run, 'p3')
    engine.navigateToMap(run, 'p3', room)
    assert.equal(run.world.maps[room].width, undefined, 'une salle secrète non plus')
    assert.equal(engine.currentMap(run, 'p3').viewWidth, undefined)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
  // en solo, jamais
  seeded(81, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    assert.equal(engine.growMapForParty(run, data.MAP_ORDER[0]), 0)
    assert.equal(run.world.maps[data.MAP_ORDER[0]].width, undefined)
  })
})

test('les PNJ que personne n’a rencontrés sont répartis au hasard entre les parties ; les autres ne bougent pas', () => {
  const { engine, data } = game
  const perPart = [0, 0, 0]
  let placed = 0
  const mapId = data.MAP_ORDER[1]
  for (let seed = 1; seed <= 40; seed += 1) {
    seeded(seed, () => {
      const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
      engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
      engine.addPlayer(run, { name: 'Cy', classId: 'archer' })
      // une carte neuve, créée pour trois joueurs
      engine.navigateToMap(run, 'p1', mapId)
      const state = run.world.maps[mapId]
      assert.equal(state.width, VIEW * 3)
      const reach = reachableFrom(openPlan(state), state.start)
      const others = [state.start, state.exit, state.secretPortal, state.backPortal, state.campPortal, ...state.chests, ...state.resources, ...state.enemies, ...state.traps].filter(Boolean).map((entity) => key(entity.x, entity.y))
      assert.ok(state.npcs.length >= data.MAPS[mapId].npcs.filter((npc) => (npc.spawnChance ?? 1) >= 1).length, 'tous les PNJ de la carte sont là')
      for (const npc of state.npcs) {
        assert.equal(state.tiles[npc.y][npc.x], '.', `graine ${seed} : ${npc.name} sur du sol`)
        assert.ok(!others.includes(key(npc.x, npc.y)), `graine ${seed} : ${npc.name} seul sur sa case`)
        if (partOf(npc) > 0) {
          // ceux qui ont déménagé : sur du sol qu'on rejoint à pied, à l'écart des passages
          assert.ok(reach.has(key(npc.x, npc.y)), `graine ${seed} : ${npc.name} sur du sol qu’on rejoint à pied`)
          const local = npc.x % VIEW
          assert.ok(local >= 2 && local <= VIEW - 3, `graine ${seed} : ${npc.name} à l’écart des passages`)
        }
        perPart[partOf(npc)] += 1
        placed += 1
      }
      assert.equal(new Set(state.npcs.map((npc) => key(npc.x, npc.y))).size, state.npcs.length, 'un PNJ par case')
    })
  }
  for (const [index, count] of perPart.entries()) {
    assert.ok(count > placed * 0.2 && count < placed * 0.5, `partie ${index + 1} : ${count} PNJ sur ${placed}`)
  }
  // un PNJ déjà rencontré reste où il est quand la carte grandit ; les autres peuvent partir
  // (deux ou trois personnages par étage : on compte la part de ceux qui partent, une sur trois parties restant sur place)
  let moved = 0
  let strangers = 0
  for (let seed = 1; seed <= 40; seed += 1) {
    seeded(seed, () => {
      const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
      const state = run.world.maps[data.MAP_ORDER[0]]
      const [known, ...unknown] = state.npcs
      engine.markNpcMet(run, 'p1', known.id)
      const before = saved(state.npcs)
      engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
      engine.addPlayer(run, { name: 'Cy', classId: 'archer' })
      assert.deepEqual([known.x, known.y], [before[0].x, before[0].y], `graine ${seed} : ${known.name}, déjà rencontré, n’a pas bougé`)
      assert.deepEqual(state.npcs.map((npc) => npc.id), before.map((npc) => npc.id), 'les mêmes PNJ, dans le même ordre')
      moved += unknown.filter((npc, index) => npc.x !== before[index + 1].x || npc.y !== before[index + 1].y).length
      strangers += unknown.length
    })
  }
  assert.ok(strangers >= 20 && moved > strangers * 0.4, `des PNJ pas encore rencontrés ont changé de place (${moved} sur ${strangers})`)
})

test('un passage ne part jamais d’une zone fermée de la première partie, et ne la longe pas', () => {
  const { engine, data } = game
  // Première partie fabriquée pour l'épreuve : une poche fermée (colonnes 12-13, ligne 5) tout
  // contre le mur commun, et du sol accessible qui s'en approche sur les lignes 4 et 6. Ces trois
  // lignes seraient les passages les plus courts : aucune ne doit être percée.
  const tiles = [
    '################',
    '#......#########',
    '#......#########',
    '#......#########',
    '#...........####',
    '#......#####..##',
    '#...........####',
    '#......#########',
    '#......#########',
    '#......#########',
    '#......#########',
    '################',
  ]
  const pocket = [key(12, 5), key(13, 5)]
  const spare = [{ x: 1, y: 10 }, { x: 2, y: 10 }, { x: 3, y: 10 }, { x: 4, y: 10 }]
  for (let seed = 1; seed <= 30; seed += 1) {
    seeded(seed, () => {
      const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
      const mapId = data.MAP_ORDER[0]
      const state = run.world.maps[mapId]
      Object.assign(state, { tiles: [...tiles], start: { x: 2, y: 2 }, enemies: [], chests: [], resources: [], traps: [], npcs: [], obstacles: [], obstacleLevers: [], cracks: [], barrels: [], passage: undefined })
      ;['exit', 'secretPortal', 'backPortal', 'campPortal'].forEach((portal, index) => {
        if (state[portal]) Object.assign(state[portal], spare[index])
      })
      engine.playerOf(run, 'p1').position = { x: 2, y: 2 }
      assert.ok(!reachableFrom(openPlan(state), state.start).has(pocket[0]), 'la poche est fermée au départ')

      engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
      withoutCoop(state)
      assert.equal(state.width, VIEW * 2, `graine ${seed} : la carte est agrandie`)
      const gates = gatesOf(state)
      assert.ok(gates.length >= 1, `graine ${seed} : au moins un passage`)
      assert.ok(gates.every((y) => y < 4 || y > 6), `graine ${seed} : aucun passage contre la poche (lignes ${gates.join(', ')})`)
      const reach = reachableFrom(openPlan(state), state.start)
      for (const cell of pocket) assert.ok(!reach.has(cell), `graine ${seed} : la poche ${cell} reste fermée`)
      for (let y = 0; y < ROWS; y += 1) {
        if (y >= 4 && y <= 6) assert.equal(state.tiles[y].slice(0, VIEW), tiles[y], `graine ${seed} : rien de percé sur la ligne ${y}`)
        for (let x = VIEW; x < VIEW * 2; x += 1) {
          if (state.tiles[y][x] === '.') assert.ok(reach.has(key(x, y)), `graine ${seed} : case ${x},${y} de la deuxième partie accessible depuis le départ`)
        }
      }
    })
  }
})

test('une carte déjà agrandie n’est pas refaite quand la campagne repasse par un seul personnage', () => {
  const { engine, data } = game
  seeded(11, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
    const mapId = data.MAP_ORDER[0]
    const once = saved(run.world.maps[mapId])
    // le compagnon s'en va (retiré à la main : le moteur n'a pas encore de départ de personnage)
    delete run.players.p2
    run.playerOrder = ['p1']
    const cy = engine.addPlayer(run, { name: 'Cy', classId: 'archer' })
    const state = run.world.maps[mapId]
    assert.equal(cy.id, 'p3')
    assert.equal(state.width, VIEW * 2)
    assert.deepEqual(saved(state.tiles), once.tiles, 'la deuxième partie n’est pas retirée au sort une deuxième fois')
    assert.deepEqual(saved(state.enemies), once.enemies, 'ni repeuplée')
    assert.deepEqual(saved(state.chests), once.chests)
    assert.deepEqual(saved(state.resources), once.resources)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('on passe d’une partie à l’autre à pied, par le bord', () => {
  const { engine, data } = game
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    seeded(seed, () => {
      const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
      engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
      const mapId = data.MAP_ORDER[0]
      const state = run.world.maps[mapId]
      const me = engine.playerOf(run, 'p1')
      // personne sur le chemin : ce test ne porte que sur le passage
      for (const enemy of state.enemies) enemy.alive = false
      state.traps = []
      const gate = gatesOf(state)[0]
      let x = VIEW - 1
      while (state.tiles[gate][x - 1] === '.' && x > VIEW - 3) x -= 1
      me.position = { x, y: gate }

      // vers la droite : on franchit le bord de la première partie
      for (let guard = 0; guard < 6 && me.position.x < VIEW + 1; guard += 1) {
        const result = engine.attemptMove(run, 'p1', 1, 0)
        assert.equal(result.ok, true, `graine ${seed} : pas vers la droite depuis ${me.position.x} (${result.reason ?? ''})`)
      }
      assert.ok(me.position.x >= VIEW, `graine ${seed} : dans la deuxième partie`)
      assert.ok(state.discovered.some((cell) => Number(cell.split(',')[0]) >= VIEW), 'la deuxième partie se découvre en avançant')
      assert.deepEqual(campaignProblems(engine, run), [])
      assert.deepEqual(engine.runProblems(engine.hydrateRun(saved(run))), [], 'la campagne s’enregistre avec un héros dans la deuxième partie')

      // un ennemi peut s'y tenir, mais pas au-delà du mur du fond
      const floor = []
      for (let y = 1; y < ROWS - 1; y += 1) for (let cx = VIEW + 1; cx < VIEW * 2 - 1; cx += 1) if (state.tiles[y][cx] === '.') floor.push({ x: cx, y })
      const free = floor.find((cell) => !(cell.x === me.position.x && cell.y === me.position.y) && !state.npcs.some((npc) => npc.x === cell.x && npc.y === cell.y))
      assert.equal(engine.isCellFreeForEnemy(run, mapId, free.x, free.y), true, 'une case de la deuxième partie est libre pour un ennemi')
      assert.equal(engine.isCellFreeForEnemy(run, mapId, VIEW * 2, free.y), false, 'rien au-delà de la carte')
      assert.equal(engine.attemptMove(run, 'p2', 0, 0).ok, true)

      // retour par le bord gauche de la deuxième partie
      me.position = { x: VIEW, y: gate }
      const back = engine.attemptMove(run, 'p1', -1, 0)
      assert.equal(back.ok, true, `graine ${seed} : retour dans la première partie`)
      assert.equal(me.position.x, VIEW - 1)
    })
  }
})

test('à plusieurs, les nouveaux venus peuvent commencer dans la deuxième partie — quand elle est du côté du départ', () => {
  const { engine, data } = game
  let inSecondPart = 0
  let secondNear = 0
  for (let seed = 1; seed <= 20; seed += 1) {
    seeded(seed, () => {
      const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
      const bo = engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
      const state = run.world.maps[data.MAP_ORDER[0]]
      assert.deepEqual(engine.playerOf(run, 'p1').position, state.start, 'le premier garde le départ de la carte')
      assert.equal(state.tiles[bo.position.y][bo.position.x], '.')
      // il arrive du côté du départ : l'éboulis de la première carte tient encore, on ne le contourne pas
      const near = reachableFrom(state.tiles, state.start)
      assert.ok(near.has(key(bo.position.x, bo.position.y)), `graine ${seed} : Bo rejoint Ana sans rien ouvrir`)
      // la deuxième partie se rattache du côté du départ quand elle le peut : Bo y commence alors
      if ([...near].some((cell) => Number(cell.split(',')[0]) >= VIEW)) {
        secondNear += 1
        if (bo.position.x >= VIEW) inSecondPart += 1
      }
    })
  }
  assert.ok(secondNear >= 5, `${secondNear} fois sur 20, la deuxième partie est du côté du départ`)
  assert.equal(inSecondPart, secondNear, `${inSecondPart} départs sur ${secondNear} dans la deuxième partie`)
})

test('une carte agrandie s’enregistre et se recharge à l’identique ; une largeur trafiquée est écartée', () => {
  const { engine, data } = game
  seeded(9, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
    const mapId = data.MAP_ORDER[0]
    const copy = saved(run)
    const loaded = engine.hydrateRun(saved(run))
    assert.equal(loaded.world.maps[mapId].width, VIEW * 2)
    assert.deepEqual(saved(loaded.world.maps[mapId].tiles), copy.world.maps[mapId].tiles)
    assert.deepEqual(saved(engine.hydrateRun(saved(loaded))), saved(loaded), 'recharger deux fois ne change rien')
    assert.deepEqual(engine.runProblems(loaded), [])
    assert.equal(engine.mapOf(loaded, mapId).width, VIEW * 2)

    // trois et quatre parties s'enregistrent et se rechargent de même
    for (const [name, classId] of [['Cy', 'archer'], ['Di', 'druid']]) {
      engine.addPlayer(run, { name, classId })
      const wide = run.world.maps[mapId].width
      assert.equal(wide, VIEW * run.playerOrder.length)
      const back = engine.hydrateRun(saved(run))
      assert.equal(back.world.maps[mapId].width, wide)
      assert.deepEqual(saved(back.world.maps[mapId].tiles), saved(run.world.maps[mapId].tiles))
      assert.deepEqual(saved(back.world.maps[mapId].npcs), saved(run.world.maps[mapId].npcs), 'les PNJ ne sont pas redistribués au chargement')
      assert.deepEqual(engine.runProblems(back), [])
      assert.deepEqual(campaignProblems(engine, back), [])
    }

    // largeur annoncée sans les cases qui vont avec
    for (const tamper of [
      (state) => { state.width = VIEW * 5 },
      (state) => { state.width = VIEW * 3 },
      (state) => { state.tiles = state.tiles.map((row) => row.slice(0, VIEW)) },
      (state) => { state.tiles[3] = state.tiles[3].slice(0, VIEW + 5) },
      (state) => { state.width = '32' },
      (state) => { state.tiles = state.tiles.slice(0, 5) },
    ]) {
      const rigged = saved(run)
      tamper(rigged.world.maps[mapId])
      rigged.players.p1.position = { x: VIEW + 6, y: 5 }
      const back = engine.hydrateRun(rigged)
      assert.equal(back.world.maps[mapId].width, undefined, 'la largeur trafiquée est oubliée')
      assert.equal(engine.mapOf(back, mapId).width, VIEW)
      assert.ok(engine.runProblems(back).some((problem) => /hors de la carte/.test(problem)), 'un héros au-delà de la carte est signalé')
    }
  })
})

test('deux joueurs automatiques vivent sur des cartes agrandies sans rien casser', () => {
  const { engine } = game
  let visits = 0
  for (const seed of [11, 12, 13, 14, 15, 16]) {
    seeded(seed, () => {
      const holder = { run: engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' }) }
      engine.addPlayer(holder.run, { name: 'Bo', classId: 'mage' })
      const bots = botsFor(game, holder, seed)
      let visited = false
      for (let step = 0; step < 250 && !holder.run.gameOver; step += 1) {
        for (const { bot, pid } of bots) {
          const { action, result } = bot.step()
          assert.ok(!(typeof result === 'string' && result.startsWith('!')), `graine ${seed}, pas ${step}, ${pid}, ${action} : ${result}`)
          const me = engine.playerOf(holder.run, pid)
          if (holder.run.world.maps[me.mapId].width && me.position.x >= VIEW) visited = true
        }
        engine.tickWorld(holder.run, 400)
        assert.deepEqual(campaignProblems(engine, holder.run), [], `graine ${seed}, après le pas ${step}`)
      }
      if (visited) visits += 1
      // les ennemis restent sur le sol de la carte, deuxième partie comprise
      for (const [mapId, state] of Object.entries(holder.run.world.maps)) {
        for (const enemy of state.enemies.filter((entry) => entry.alive)) {
          assert.equal(state.tiles[enemy.y]?.[enemy.x], '.', `graine ${seed} : ennemi ${enemy.id} de ${mapId} sur le sol`)
        }
      }
      assert.deepEqual(saved(engine.hydrateRun(saved(holder.run)).world.maps), saved(engine.hydrateRun(saved(engine.hydrateRun(saved(holder.run)))).world.maps))
    })
  }
  assert.ok(visits >= 3, `la deuxième partie a été visitée dans ${visits} campagnes sur 6`)
})
