/**
 * Outils de test (menu réservé, voir src/game/debugTools.js) : chaque outil met vraiment sous les yeux
 * ce qu'il annonce, sans casser la campagne ni noyer le journal ; le verrou refuse un mauvais mot de passe.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { campaignProblems, seeded, useGame } from './lib/harness.mjs'

const game = useGame()
const near = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

function campaign(players = 1, index = 2) {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  for (let n = 1; n < players; n += 1) engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
  for (const pid of run.playerOrder) engine.navigateToMap(run, pid, data.MAP_ORDER[index])
  return run
}

test('l’empreinte SHA-256 est juste, et le verrou refuse tout ce qui n’est pas le bon mot de passe', async () => {
  const tools = await game.load('/src/game/debugTools.js')
  assert.equal(tools.sha256(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
  assert.equal(tools.sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  assert.equal(tools.sha256('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'), '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1')
  assert.equal(tools.sha256('é'.repeat(70)).length, 64)
  for (const [id, password] of [['admin', ''], ['admin', 'admin'], ['admin', 'Admin'], ['', ''], ['root', 'admin'], [null, undefined], ['admin', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855']]) {
    assert.equal(tools.checkAdmin(id, password), false, `refusé : ${id} / ${password}`)
  }
  // le mot de passe n'est écrit nulle part dans le module : seulement son empreinte
  const { readFileSync } = await import('node:fs')
  const source = readFileSync(new URL('../../src/game/debugTools.js', import.meta.url), 'utf8')
  assert.match(source, /const ADMIN_HASH = '[0-9a-f]{64}'/)
})

test('chaque outil fait ce qu’il annonce, en solo comme à plusieurs', async () => {
  const { engine, data } = game
  const tools = await game.load('/src/game/debugTools.js')
  const families = tools.testTools(engine)
  const all = families.flatMap((family) => family.tools)
  assert.equal(new Set(all.map((tool) => tool.id)).size, all.length, 'des identifiants uniques')
  for (const tool of all) assert.ok(tool.label && tool.hint, `${tool.id} : un nom et une phrase`)
  // toutes les règles d'étage, tous les événements encore tirés, tous les défis
  for (const id of Object.keys(engine.FLOOR_MODIFIERS)) assert.ok(all.some((tool) => tool.id === `mod:${id}`), `règle ${id}`)
  for (const id of Object.keys(engine.FLOOR_EVENTS).filter((kind) => kind !== 'mist')) assert.ok(all.some((tool) => tool.id === `event:${id}`), `événement ${id}`)
  for (const id of Object.keys(engine.COOP_CHALLENGES)) assert.ok(all.some((tool) => tool.id === `coop:${id}`), `défi ${id}`)

  for (const tool of all) {
    for (const players of tool.group ? [2] : [1, 2]) {
      seeded(11 + all.indexOf(tool), () => {
        const run = campaign(players)
        const me = run.players.p1
        const logBefore = me.eventLog.length
        const beforePreview = ['atlas', 'wardrobe', 'gearGallery'].includes(tool.id) ? JSON.stringify(run) : null
        const result = tools.runTestTool({ engine, run, pid: 'p1' }, tool.id)
        const label = `${tool.id} (${players} joueur${players > 1 ? 's' : ''})`
        assert.equal(result.ok, true, `${label} : ${result.message}`)
        assert.ok(result.message.length > 8, `${label} : un message`)
        const state = run.world.maps[me.mapId]
        const [family, name] = tool.id.split(':')
        if (['atlas', 'wardrobe', 'gearGallery'].includes(tool.id)) {
          assert.equal(tool.id === 'atlas' ? result.openAtlas : result.openWardrobe, true)
          if (tool.id !== 'atlas') assert.equal(result.gallery, tool.id === 'gearGallery')
          assert.equal(JSON.stringify(run), beforePreview)
        } else if (family === 'mod') {
          assert.deepEqual(state.modifiers, [name], label)
          assert.equal(Boolean(state.storm), name === 'thick_mist', `${label} : la zone claire seulement avec la brume`)
          if (name === 'stalkers') assert.ok(state.enemies.some((enemy) => enemy.stealth), label)
        } else if (family === 'event') {
          assert.equal(state.event?.kind, name, label)
          assert.equal(engine.floorEventOf(run, me.mapId).status, 'active')
        } else if (family === 'coop') {
          assert.equal(state.coop?.kind, name, label)
          assert.ok(near(me.position, state.coop.gate) <= 3, `${label} : posé près de la herse`)
        } else if (family === 'trap') {
          assert.ok(state.traps.some(t => t.type === name && near(me.position, t) === 1), label)
        } else if (tool.id === 'switchback') {
          assert.ok(state.obstacles.some(o => o.kind === 'rock' && o.lane.length === 6 && near(me.position, o) <= 3), label)
        } else if (tool.id === 'paving') {
          assert.ok(state.puzzles.some(p => p.plates.length === 3 && near(me.position, { x: p.rune[0], y: p.rune[1] }) <= 3), label)
        } else if (tool.id === 'snare') {
          const trap = state.traps.find((entry) => entry.type === 'snare')
          assert.ok(trap && near(me.position, trap) === 1, `${label} : le piège est sur la case voisine`)
          assert.match(result.message, /juste (à droite|à gauche|en bas|en haut)/)
        } else if (tool.id === 'twin') {
          assert.equal(me.mapId, data.MAP_ORDER[3])
          assert.equal(state.enemies.filter((enemy) => enemy.isBoss && enemy.alive).length, 2, label)
        } else if (tool.id === 'assembled') {
          assert.equal(state.assembled?.length, 4, label)
        } else if (tool.id === 'cache') {
          assert.ok(state.cacheLevers.length && near(me.position, state.cacheLevers[0]) <= 3, label)
        } else if (tool.id === 'forge') {
          const forge = state.npcs.find((npc) => npc.role === 'runic_forge')
          assert.ok(forge && near(me.position, forge) <= 3, label)
        } else if (tool.id === 'keeper') {
          const keeper = state.npcs.find((npc) => npc.role === 'hell_keeper')
          assert.ok(data.MAPS[me.mapId].isSecret && keeper && near(me.position, keeper) <= 3, label)
          assert.ok(engine.getNpcRiddle(run, 'p1', keeper.id), 'son énigme attend')
        } else if (tool.id.startsWith('hell')) {
          assert.equal(data.MAPS[me.mapId].isHell, true, label)
          const cerberus = state.enemies[0]
          assert.equal(cerberus.templateId, 'boss_cerberus')
          // 'hell' : intact ; les autres : au bord de la phase suivante (ou de la fin)
          const step = { hell: null, 'hell:2': 0, 'hell:3': 1, 'hell:end': 2, 'hell:rain': 1, 'hell:rain3': 2 }[tool.id]
          assert.notEqual(step, undefined, label)
          if (tool.id === 'hell:rain' || tool.id === 'hell:rain3') {
            // en pleine forme, à la phase voulue : il annonce la pluie à son premier tour, elle tombe au suivant
            assert.deepEqual([cerberus.phase, cerberus.currentHp], [step, data.ENEMY_TEMPLATES.boss_cerberus.maxHp], label)
            me.position = { x: cerberus.x, y: cerberus.y + 1 }
            engine.syncVitals(run, 'p1', true)
            engine.startCombat(run, 'p1', cerberus)
            const battle = engine.combatOf(run, 'p1')
            assert.deepEqual([battle.patternPhase, battle.enemyHp], [step, battle.enemyStats.maxHp], label)
            for (let guard = 0; guard < 6 && !battle.enemyCharge; guard += 1) {
              engine.syncVitals(run, 'p1', true)
              if (battle.actor === 'enemy') engine.runEnemyTurn(run, 'p1')
              else engine.endPlayerTurn(run, 'p1')
            }
            assert.equal(battle.enemyCharge?.skillId, 'cerberus_meteors', `${label} : la pluie est annoncée`)
            for (let guard = 0; guard < 4 && battle.actor !== 'enemy'; guard += 1) engine.endPlayerTurn(run, 'p1')
            const qte = engine.openQte(run, 'p1')
            assert.deepEqual([qte?.kind, qte?.arrows.length, qte?.phase], ['arrows', step === 2 ? 14 : 10, step], `${label} : dix météores à esquiver, quatorze en dernière phase`)
          } else if (step === null) {
            assert.deepEqual([cerberus.phase ?? 0, cerberus.currentHp], [0, data.ENEMY_TEMPLATES.boss_cerberus.maxHp], label)
          } else {
            assert.equal(cerberus.phase, step, label)
            me.position = { x: cerberus.x, y: cerberus.y + 1 }
            engine.syncVitals(run, 'p1', true)
            engine.startCombat(run, 'p1', cerberus)
            const battle = engine.combatOf(run, 'p1')
            assert.equal(battle.patternPhase, step, label)
            assert.ok(battle.enemyHp <= battle.enemyStats.maxHp * 0.1, `${label} : presque plus de vie`)
            // un coup (ou son propre tour) et la suite arrive : la phase suivante, ou sa chute à la dernière
            for (let guard = 0; guard < 12 && engine.combatOf(run, 'p1') && (battle.patternPhase ?? 0) === step; guard += 1) {
              engine.syncVitals(run, 'p1', true)
              battle.enemyStats = { ...battle.enemyStats, attack: 1 }
              if (battle.actor === 'enemy') engine.runEnemyTurn(run, 'p1')
              else if (!engine.playerNormalAttack(run, 'p1')?.ok) engine.endPlayerTurn(run, 'p1')
            }
            if (step === 2) {
              assert.equal(cerberus.alive, false, `${label} : il tombe`)
            } else {
              assert.deepEqual([cerberus.alive, battle.patternPhase, battle.enemyHp], [true, step + 1, battle.enemyStats.maxHp], label)
              run.combats.length = 0
            }
          }
        } else if (family === 'camp') {
          // (les campagnes d'essai partent d'un campement bâti : rien ne se ferme, les niveaux ne font que monter)
          const levels = Object.fromEntries(Object.entries(run.world.camp.buildings).map(([id, building]) => [id, building.level]))
          if (name === 'up') assert.deepEqual(levels, { tent: 1, forge: 2, apothecary: 2, workshop: 2, enchanting: 2 }, label)
          else assert.deepEqual(levels, { tent: 1, forge: 1, apothecary: 1, workshop: 1, enchanting: 1 }, label)
          if (name === 'mats') assert.deepEqual([me.materials.ether_drop >= 30, me.materials.saltpeter >= 30, me.materials.boss_shard >= 3], [true, true, true], label)
          if (name === 'stones') assert.deepEqual(data.REFORGE_RULES.rarities.map((rarity) => me.materials[data.reforgeStoneKey(rarity)]), [3, 3, 3, 3], label)
          if (name === 'trunk') assert.equal(engine.campStorageOf(run).used, 3, label)
        } else if (family === 'tactic') {
          const battle = engine.combatOf(run, me.id)
          assert.equal(battle.scenery, name)
          assert.equal(battle.enemyTemplateId, 'crystal_golem')
          assert.equal(engine.combatFoes(battle).length, name === 'barrel' ? 3 : 1)
        } else if (family === 'zone') {
          const boss = state.enemies.find(e => e.alive && e.templateId === name)
          const template = data.ENEMY_TEMPLATES[name]
          const opening = template.pattern.phases[0].rotation[boss.step]
          assert.ok(template.skills.some(skill => skill.id === opening && skill.area), label)
        } else if (tool.id === 'ice-golem') {
          assert.equal(me.mapId, 'crystal_abyss', label)
          assert.ok(state.enemies.some(e => e.alive && e.templateId === 'crystal_golem'), label)
        } else if (tool.id === 'next') {
          assert.equal(me.mapId, data.MAP_ORDER[3], label)
        } else if (tool.id === 'clear') {
          assert.ok(state.enemies.every((enemy) => enemy.isBoss || !enemy.alive), label)
          assert.equal(state.bossDefeated, false)
        } else if (tool.id === 'boss') {
          assert.equal(state.bossDefeated, true, label)
          assert.ok(state.enemies.every((enemy) => !enemy.isBoss || !enemy.alive))
        } else if (tool.id === 'reveal') {
          assert.ok(state.discovered.length >= state.tiles.length * 16, label)
        } else if (tool.id === 'duelist') {
          // le Boutefeu est à portée de main, sur une case libre, prêt pour une partie
          const duelist = state.npcs.filter((npc) => npc.role === 'duelist')
          assert.equal(duelist.length, 1, label)
          assert.equal(state.tiles[duelist[0].y][duelist[0].x], '.', label)
          assert.ok(Math.abs(duelist[0].x - me.position.x) + Math.abs(duelist[0].y - me.position.y) <= 2, label)
          assert.equal(engine.startDuel(run, 'p1', duelist[0].id).ok, true, label)
          assert.equal(engine.finishDuel(run, 'p1', false).ok, true, label)
        }
        // à plusieurs, le groupe suit le héros sur un étage refait ; personne ne reste dans le vide
        for (const player of engine.playerList(run)) {
          const floor = run.world.maps[player.mapId]
          assert.equal(floor.tiles[player.position.y]?.[player.position.x], '.', `${label} : ${player.name} est sur du sol`)
        }
        if (family === 'mod' || family === 'event' || family === 'coop') assert.equal(run.players[run.playerOrder.at(-1)].mapId, me.mapId, `${label} : tout le groupe est là`)
        assert.ok(me.eventLog.length <= logBefore + 14, `${label} : le journal n’est pas noyé (${me.eventLog.length - logBefore} lignes)`)
        assert.ok((run.world.spawnCounters.sinceSocketer ?? 0) <= 12 && (run.world.spawnCounters.sinceIdentifier ?? 0) <= 12, `${label} : les compteurs de la campagne n’ont pas dérivé`)
        assert.deepEqual(campaignProblems(engine, run), [], label)
      })
    }
  }
})

test('les outils du héros, et ce qu’ils refusent', async () => {
  const { engine, data } = game
  const tools = await game.load('/src/game/debugTools.js')
  seeded(3, () => {
    const run = campaign(1)
    const me = run.players.p1
    const ctx = { engine, run, pid: 'p1' }
    me.hp = 5
    assert.equal(tools.runTestTool(ctx, 'heal').ok, true)
    assert.equal(me.hp, engine.derivedStats(run, 'p1').maxHp)
    const level = me.level
    tools.runTestTool(ctx, 'level')
    assert.ok(me.level >= level + 3, `trois niveaux de plus (${level} → ${me.level})`)
    const gold = me.gold
    tools.runTestTool(ctx, 'gold')
    assert.equal(me.gold, gold + 1000)
    const shards = me.materials.boss_shard ?? 0
    tools.runTestTool(ctx, 'supplies')
    assert.equal(me.materials.boss_shard, shards + 5)
    assert.ok(me.inventory.some((item) => item.effect === 'vision_boost' && item.quantity >= 3))
    const relicTool = tools.runTestTool(ctx, 'unique')
    const relic = me.inventory.find((item) => item.rarity === 'unique')
    assert.ok(relicTool.ok && relic && data.canWield(me.classId, relic), 'une pièce unique pour sa classe')
    assert.match(relicTool.message, /flamboyante? des Enfers/)
    assert.ok(engine.upgradeCostInfo(run, 'p1', relic.id).canAfford, 'et de quoi la forger')
    // en solo, les outils « à plusieurs » se refusent poliment
    for (const id of ['coop:plate', 'snare', 'twin']) {
      const refused = tools.runTestTool(ctx, id)
      assert.deepEqual([refused.ok, /deux joueurs/.test(refused.message)], [false, true], id)
    }
    assert.equal(tools.runTestTool(ctx, 'event:mist').ok, false, 'la brume qui avance n’existe plus')
    assert.equal(tools.runTestTool(ctx, 'mod:inconnue').ok, false)
    assert.equal(tools.runTestTool(ctx, 'nimporte').ok, false)
    // pas pendant un combat
    engine.startCombat(run, 'p1', run.world.maps[me.mapId].enemies.find((enemy) => !enemy.isBoss))
    const mapId = me.mapId
    const busy = tools.runTestTool(ctx, 'mod:night')
    assert.deepEqual([busy.ok, busy.message, me.mapId], [false, 'Pas pendant un combat.', mapId])
    // depuis la première carte : une règle difficile emmène sur la deuxième
    const fresh = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    assert.equal(tools.runTestTool({ engine, run: fresh, pid: 'p1' }, 'mod:night').ok, true)
    assert.equal(fresh.players.p1.mapId, data.MAP_ORDER[1])
  })
})

test('les outils du campement : sur un campement nu, les artisans arrivent, puis les bâtiments montent jusqu’au bout', async () => {
  const { engine, data } = game
  const tools = await game.load('/src/game/debugTools.js')
  seeded(5, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal', camp: 'bare' })
    const ctx = { engine, run, pid: 'p1' }
    const levels = () => Object.fromEntries(Object.entries(run.world.camp.buildings).map(([id, building]) => [id, building.level]))
    const first = run.world.maps[run.players.p1.mapId]
    assert.ok(first.npcs.some((npc) => npc.artisan === 'smith'), 'le forgeron est en cage sur la première carte')
    // monter les niveaux avant les artisans : rien ne se bâtit sans eux
    assert.match(tools.runTestTool(ctx, 'camp:up').message, /plus haut/)
    assert.deepEqual(levels(), { tent: 1, forge: 0, apothecary: 0, workshop: 0, enchanting: 0 })
    const arrived = tools.runTestTool(ctx, 'camp:artisans')
    assert.match(arrived.message, /Forge, Apothicaire, Artificier, Enchantement/)
    assert.deepEqual(levels(), { tent: 1, forge: 1, apothecary: 1, workshop: 1, enchanting: 1 })
    assert.equal(first.npcs.some((npc) => npc.artisan), false, 'sa cage a quitté la carte')
    assert.equal(first.event, null)
    assert.match(tools.runTestTool(ctx, 'camp:artisans').message, /déjà au campement/)
    for (let n = 0; n < 2; n += 1) assert.equal(tools.runTestTool(ctx, 'camp:up').ok, true)
    assert.deepEqual(levels(), { tent: 1, ...Object.fromEntries(['forge', 'apothecary', 'workshop', 'enchanting'].map((id) => [id, data.BUILDINGS[id].maxLevel])) })
    assert.match(tools.runTestTool(ctx, 'camp:up').message, /plus haut/)
    assert.equal(tools.runTestTool(ctx, 'camp:inconnu').ok, false)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})
