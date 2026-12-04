/**
 * Cartes en deux parties : dans une campagne à plusieurs, chaque carte de la progression reçoit
 * une deuxième partie à sa droite, reliée par des passages dans le mur commun. En solo, rien ne change.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { botsFor, campaignProblems, saved, seeded, useGame } from './lib/harness.mjs'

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
  for (const mapId of data.MAP_ORDER) {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      seeded(seed, () => {
        const run = soloOn(mapId)
        const before = saved(run.world.maps[mapId])
        engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
        const state = run.world.maps[mapId]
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
        // on n'a pas à marcher sur un portail, un PNJ ou un coffre pour atteindre un passage
        const special = [before.start, before.exit, before.secretPortal, before.backPortal, before.campPortal, ...before.npcs, ...before.chests, ...before.resources, ...before.traps]
          .filter(Boolean)
          .map((entity) => key(entity.x, entity.y))
        for (const gate of gates) {
          let x = VIEW - 1
          while (before.tiles[gate][x] !== '.') x -= 1
          assert.ok(!special.includes(key(x, gate)), `${label} : le passage de la ligne ${gate} ne donne pas sur une case occupée (${x},${gate})`)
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
        const after = reachableFrom(state.tiles, state.start)
        let floor = 0
        for (let y = 0; y < ROWS; y += 1) {
          for (let x = VIEW; x < VIEW * 2; x += 1) {
            if (state.tiles[y][x] !== '.') continue
            floor += 1
            assert.ok(after.has(key(x, y)), `${label} : case ${x},${y} de la deuxième partie accessible`)
          }
        }
        assert.ok(floor >= 90, `${label} : ${floor} cases de sol dans la deuxième partie`)

        // et elle n'ouvre rien de ce qui était fermé dans la première (murs à levier)
        const reachBefore = reachableFrom(before.tiles, before.start)
        for (const cell of after) {
          const [x] = cell.split(',').map(Number)
          if (x >= VIEW || carved.includes(cell)) continue
          assert.ok(reachBefore.has(cell), `${label} : la case ${cell} n’était pas accessible avant`)
        }

        // ce qui existait n'a pas bougé
        for (const field of ['start', 'exit', 'secretPortal', 'backPortal', 'campPortal', 'npcs', 'traps', 'layoutVariant']) {
          assert.deepEqual(saved(state[field]), before[field], `${label} : ${field}`)
        }
        // les cases déjà découvertes le restent (l'arrivée du nouveau venu en découvre d'autres autour de lui)
        for (const cell of before.discovered) assert.ok(state.discovered.includes(cell), `${label} : case ${cell} toujours découverte`)
        assert.deepEqual(saved(state.enemies.slice(0, before.enemies.length)), before.enemies, `${label} : ennemis de la première partie`)
        assert.deepEqual(saved(state.chests.slice(0, before.chests.length)), before.chests, `${label} : coffres de la première partie`)
        assert.deepEqual(saved(state.resources.slice(0, before.resources.length)), before.resources, `${label} : ressources de la première partie`)

        // peuplement de la deuxième partie
        const newEnemies = state.enemies.slice(before.enemies.length)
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
        const newChests = state.chests.slice(before.chests.length)
        assert.equal(newChests.length, 1, `${label} : un coffre de plus`)
        assert.ok(newChests[0].x >= VIEW && newChests[0].opened === false && newChests[0].rarityBias, `${label} : coffre fermé dans la deuxième partie`)
        const newResources = state.resources.slice(before.resources.length)
        assert.equal(newResources.length, data.MAPS[mapId].resources?.length ? 2 : 0, `${label} : ressources de la deuxième partie`)
        for (const resource of newResources) assert.ok(resource.x >= VIEW && resource.charges > 0 && resource.type, `${label} : ressource à récolter`)
        const taken = [...state.enemies.filter((enemy) => enemy.alive), ...state.chests, ...state.resources, ...state.npcs].map((entity) => key(entity.x, entity.y))
        assert.equal(new Set(taken).size, taken.length, `${label} : une seule chose par case`)

        assert.deepEqual(campaignProblems(engine, run), [], label)
      })
    }
  }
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

test('une carte ne s’agrandit qu’une fois, et seulement les cartes de la progression', () => {
  const { engine, data } = game
  seeded(8, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
    const first = data.MAP_ORDER[0]
    const once = saved(run.world.maps[first])
    engine.addPlayer(run, { name: 'Cy', classId: 'archer' })
    engine.addPlayer(run, { name: 'Di', classId: 'druid' })
    assert.deepEqual(saved(run.world.maps[first].tiles), once.tiles, 'les cases ne changent plus')
    // la carte ne s'agrandit pas deux fois ; à quatre, chaque partie reçoit deux monstres de plus (équilibrage à plusieurs)
    assert.equal(run.world.maps[first].partyExtras, 2)
    assert.equal(run.world.maps[first].enemies.length, once.enemies.length + 2 * 2, 'deux monstres de plus par partie, pas une deuxième partie')
    assert.equal(run.world.maps[first].chests.length, once.chests.length)

    // une carte où l'on arrive ensuite est agrandie dès sa création
    engine.navigateToMap(run, 'p2', data.MAP_ORDER[3])
    assert.equal(run.world.maps[data.MAP_ORDER[3]].width, VIEW * 2)
    assert.equal(engine.currentMap(run, 'p2').viewWidth, VIEW)
    assert.equal(engine.currentMap(run, 'p1').id, first)

    // les zones secrètes gardent leur taille
    const secret = engine.generateProceduralSecretDungeon(run, 'p1')
    engine.navigateToMap(run, 'p1', secret)
    assert.equal(run.world.maps[secret].width, undefined, 'un donjon secret n’a pas de deuxième partie')
    const room = engine.generateProceduralSecretRoom(run, 'p3')
    engine.navigateToMap(run, 'p3', room)
    assert.equal(run.world.maps[room].width, undefined, 'une salle secrète non plus')
    assert.equal(engine.currentMap(run, 'p3').viewWidth, undefined)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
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
      Object.assign(state, { tiles: [...tiles], start: { x: 2, y: 2 }, enemies: [], chests: [], resources: [], traps: [], npcs: [] })
      ;['exit', 'secretPortal', 'backPortal', 'campPortal'].forEach((portal, index) => {
        if (state[portal]) Object.assign(state[portal], spare[index])
      })
      engine.playerOf(run, 'p1').position = { x: 2, y: 2 }
      assert.ok(!reachableFrom(state.tiles, state.start).has(pocket[0]), 'la poche est fermée au départ')

      engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
      assert.equal(state.width, VIEW * 2, `graine ${seed} : la carte est agrandie`)
      const gates = gatesOf(state)
      assert.ok(gates.length >= 1, `graine ${seed} : au moins un passage`)
      assert.ok(gates.every((y) => y < 4 || y > 6), `graine ${seed} : aucun passage contre la poche (lignes ${gates.join(', ')})`)
      const reach = reachableFrom(state.tiles, state.start)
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

test('à plusieurs, les nouveaux venus peuvent commencer dans la deuxième partie', () => {
  const { engine, data } = game
  let inSecondPart = 0
  for (let seed = 1; seed <= 20; seed += 1) {
    seeded(seed, () => {
      const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
      const bo = engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
      const state = run.world.maps[data.MAP_ORDER[0]]
      assert.deepEqual(engine.playerOf(run, 'p1').position, state.start, 'le premier garde le départ de la carte')
      assert.equal(state.tiles[bo.position.y][bo.position.x], '.')
      assert.ok(reachableFrom(state.tiles, state.start).has(key(bo.position.x, bo.position.y)), 'les deux peuvent se rejoindre à pied')
      if (bo.position.x >= VIEW) inSecondPart += 1
    })
  }
  assert.ok(inSecondPart >= 10, `${inSecondPart} départs sur 20 dans la deuxième partie`)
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

    // largeur annoncée sans les cases qui vont avec
    for (const tamper of [
      (state) => { state.width = VIEW * 4 },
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
