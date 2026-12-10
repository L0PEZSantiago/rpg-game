/**
 * Le jeu du 21 contre un joueur de dés : la mise, les lancers à tour de rôle, le total dépassé,
 * l'arrêt, le règlement des mises, la bourse du PNJ, et ce qui reste vrai à plusieurs ou après un
 * enregistrement.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { campaignProblems, npcOn, saved, seeded, useGame } from './lib/harness.mjs'
import { mulberry32 } from './lib/seed.mjs'

const game = useGame()

/**
 * Le joueur de dés de la première carte. Un étage n'a que deux ou trois personnages (2026-12-10) : s'il
 * n'y est pas, on l'y pose, tel que la carte le dessine.
 */
function gamblerOf(run, mapId) {
  const model = game.data.MAPS[mapId].npcs.find((entry) => entry.role === 'gambler')
  return npcOn(run, mapId, (entry) => entry.role === 'gambler', { ...model, purse: 200 })
}

/** Ana devant le joueur de dés de la première carte ; `gold` et `purse` fixés pour des comptes lisibles. */
function table({ gold = 500, purse = 500 } = {}) {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  const mapId = data.MAP_ORDER[0]
  const npc = gamblerOf(run, mapId)
  assert.ok(npc, 'la première carte a son joueur de dés')
  run.players.p1.gold = gold
  npc.purse = purse
  return { run, npc, me: run.players.p1, mapId }
}

const sum = (rolls) => rolls.flat().reduce((total, value) => total + value, 0)

/** Ce qu'une main doit toujours respecter. */
function assertHand(hand, label) {
  assert.equal(hand.total, sum(hand.rolls), `${label} : le total est la somme des dés`)
  assert.equal(hand.bust, hand.total > 21, `${label} : dépassé si et seulement si plus de 21`)
  for (const dice of hand.rolls) {
    assert.ok(dice.length === 1 || dice.length === 2, `${label} : un ou deux dés par lancer`)
    assert.ok(dice.every((value) => Number.isInteger(value) && value >= 1 && value <= 6), `${label} : des dés de 1 à 6`)
  }
  if (hand.total === 21) assert.equal(hand.stood, true, `${label} : 21 arrête d’office`)
}

test('21 : la mise est posée au début, et on lance chacun son tour', () => {
  const { engine } = game
  seeded(11, () => {
    const { run, npc, me } = table()
    const started = engine.startTwentyOne(run, 'p1', npc.id, 50)
    assert.equal(started.ok, true)
    assert.equal(me.gold, 450, 'la mise quitte la bourse')
    assert.deepEqual(me.twentyOne.player, { total: 0, rolls: [], stood: false, bust: false })
    assert.equal(me.twentyOne.turn, 'player')
    // premier coup : deux dés pour Ana, puis le PNJ joue le sien
    const first = engine.playTwentyOne(run, 'p1', 'two')
    assert.equal(first.ok, true)
    assert.deepEqual(first.steps.map((step) => step.who), ['player', 'npc'], 'un coup chacun')
    assert.equal(first.steps[0].dice.length, 2)
    assert.equal(first.steps[0].total, me.twentyOne.player.total)
    assert.equal(first.steps[1].total, me.twentyOne.npc.total)
    assert.equal(me.twentyOne.turn, 'player', 'la main revient au joueur')
    // un dé cette fois
    const second = engine.playTwentyOne(run, 'p1', 'one')
    assert.equal(second.steps[0].dice.length, 1)
    assertHand(me.twentyOne.player, 'Ana')
    assertHand(me.twentyOne.npc, 'le PNJ')
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('21 : sur des centaines de parties, les règles tiennent et l’or ne se crée ni ne se perd', () => {
  const { engine } = game
  const outcomes = { won: 0, lost: 0, draw: 0 }
  for (let seed = 1; seed <= 400; seed += 1) {
    seeded(seed, () => {
      const rng = mulberry32(seed * 7)
      const { run, npc, me } = table()
      const stake = [10, 25, 50, 100, 250][seed % 5]
      assert.equal(engine.startTwentyOne(run, 'p1', npc.id, stake).ok, true)
      let lastWho = null
      for (let guard = 0; guard < 40 && me.twentyOne.turn !== 'over'; guard += 1) {
        const before = { player: me.twentyOne.player.stood, npc: me.twentyOne.npc.stood }
        const total = me.twentyOne.player.total
        // un joueur ordinaire : il s'arrête entre 16 et 19, lance deux dés tant qu'il est loin
        const move = total >= 16 + Math.floor(rng() * 4) ? 'stand' : total <= 9 || rng() < 0.2 ? 'two' : 'one'
        const played = engine.playTwentyOne(run, 'p1', move)
        assert.equal(played.ok, true)
        assert.equal(played.steps[0].who, 'player', 'le joueur ouvre toujours')
        // tant que les deux lancent encore, les coups alternent : jamais deux coups du PNJ d'affilée
        if (!before.player && !me.twentyOne.player.stood && !me.twentyOne.player.bust) {
          assert.ok(played.steps.length <= 2, 'un coup du PNJ au plus quand le joueur lance encore')
        }
        if (before.npc) assert.equal(played.steps.filter((step) => step.who === 'npc').length, 0, 'un PNJ arrêté ne rejoue pas')
        for (const step of played.steps) {
          assert.ok(['one', 'two', 'stand'].includes(step.move))
          assert.equal(step.dice.length, step.move === 'two' ? 2 : step.move === 'one' ? 1 : 0)
          lastWho = step.who
        }
        assertHand(me.twentyOne.player, 'Ana')
        assertHand(me.twentyOne.npc, 'le PNJ')
      }
      const { player, npc: rival, outcome, payout } = me.twentyOne
      assert.equal(me.twentyOne.turn, 'over', 'la partie finit toujours')
      assert.ok(lastWho)
      const expected = player.bust ? 'lost' : rival.bust ? 'won' : player.total > rival.total ? 'won' : player.total < rival.total ? 'lost' : 'draw'
      assert.equal(outcome, expected)
      if (!player.bust && !rival.bust) assert.ok(player.stood && rival.stood, 'sans dépassement, les deux se sont arrêtés')
      if (player.bust) assert.equal(rival.bust, false, 'un seul dépasse : la partie s’arrête là')
      outcomes[outcome] += 1
      // les comptes : ce que l'un gagne, l'autre le perd
      assert.equal(me.gold + npc.purse, 1000, 'l’or reste entre eux deux')
      assert.equal(me.gold, 500 + (outcome === 'won' ? stake : outcome === 'lost' ? -stake : 0))
      assert.equal(payout, outcome === 'won' ? stake * 2 : outcome === 'draw' ? stake : 0)
      assert.ok(me.eventLog.some((line) => /Vingt-et-un/.test(line)), 'le journal garde l’issue')
      // plus de coup possible une fois la partie finie
      assert.equal(engine.playTwentyOne(run, 'p1', 'one').ok, false)
      assert.deepEqual(campaignProblems(engine, run), [])
    })
  }
  // un jeu qu'on peut gagner : ni perdu d'avance, ni donné
  assert.ok(outcomes.won > 100 && outcomes.won < 220, `gagnées : ${outcomes.won} sur 400`)
  assert.ok(outcomes.lost > 120 && outcomes.lost < 260, `perdues : ${outcomes.lost} sur 400`)
  assert.ok(outcomes.draw > 20, `égalités : ${outcomes.draw} sur 400`)
})

test('21 : dépasser 21, c’est perdre tout de suite — le PNJ ne joue même pas', () => {
  const { engine } = game
  let seen = 0
  for (let seed = 1; seed <= 60 && seen < 5; seed += 1) {
    seeded(seed, () => {
      const { run, npc, me } = table()
      engine.startTwentyOne(run, 'p1', npc.id, 25)
      let last = null
      for (let guard = 0; guard < 20 && me.twentyOne.turn !== 'over'; guard += 1) last = engine.playTwentyOne(run, 'p1', 'two')
      if (!me.twentyOne.player.bust) return
      seen += 1
      assert.equal(last.steps.length, 1, 'aucun coup du PNJ après le dépassement')
      assert.equal(last.steps[0].bust, true)
      assert.equal(me.twentyOne.outcome, 'lost')
      assert.equal(me.gold, 475)
      assert.equal(npc.purse, 525)
    })
  }
  assert.ok(seen >= 5)
})

test('21 : quand le joueur s’arrête, le PNJ finit seul ; il s’arrête s’il est devant, lance s’il est derrière', () => {
  const { engine } = game
  for (let seed = 1; seed <= 150; seed += 1) {
    seeded(seed, () => {
      const { run, npc, me } = table()
      engine.startTwentyOne(run, 'p1', npc.id, 25)
      // Ana monte jusqu'à 14 au moins, sans risque, puis s'arrête
      for (let guard = 0; guard < 20 && me.twentyOne.turn === 'player' && me.twentyOne.player.total < 14; guard += 1) {
        engine.playTwentyOne(run, 'p1', me.twentyOne.player.total <= 9 ? 'two' : 'one')
      }
      if (me.twentyOne.turn !== 'player') return
      const mine = me.twentyOne.player.total
      const rivalBefore = me.twentyOne.npc.total
      const rivalStood = me.twentyOne.npc.stood
      const stood = engine.playTwentyOne(run, 'p1', 'stand')
      assert.deepEqual(stood.steps[0], { who: 'player', move: 'stand', dice: [], total: mine, bust: false, stood: true })
      assert.equal(me.twentyOne.turn, 'over', 'le PNJ joue tous ses coups dans la foulée')
      const rival = me.twentyOne.npc
      if (rivalBefore > mine && !me.twentyOne.npc.rolls.length) assert.fail('le PNJ a forcément lancé avant')
      // derrière ou à égalité basse, il n'a pas pu s'arrêter : soit il est passé devant, soit il a dépassé
      if (rival.bust) assert.equal(me.twentyOne.outcome, 'won')
      else if (rival.total > mine) assert.equal(me.twentyOne.outcome, 'lost')
      else if (rivalStood) {
        // il s'était arrêté plus tôt (dès 17) : il ne relance pas, même rattrapé ou dépassé
        assert.equal(rival.total, rivalBefore)
        assert.equal(me.twentyOne.outcome, rival.total === mine ? 'draw' : 'won')
      } else {
        assert.equal(rival.total, mine, 'il ne s’arrête jamais derrière un joueur arrêté')
        assert.ok(rival.total >= 18, 'il n’accepte l’égalité que lorsqu’un dé de plus le ferait trop souvent dépasser')
        assert.equal(me.twentyOne.outcome, 'draw')
      }
      // déjà devant quand Ana s'arrête : il s'arrête aussitôt, sans tenter le diable
      if (rivalBefore > mine) assert.deepEqual(stood.steps.slice(1).map((step) => step.move), rivalStood ? [] : ['stand'])
    })
  }
})

test('21 : le PNJ joue en croupier — deux dés jusqu’à 12, puis un, et il s’arrête dès 17', () => {
  const { engine } = game
  let stoodBehind = 0
  for (let seed = 1; seed <= 200; seed += 1) {
    seeded(seed, () => {
      const { run, npc, me } = table()
      engine.startTwentyOne(run, 'p1', npc.id, 10)
      for (let guard = 0; guard < 30 && me.twentyOne.turn === 'player'; guard += 1) {
        const rivalBefore = me.twentyOne.npc.total
        const wasStood = me.twentyOne.npc.stood
        // Ana lance un dé tant qu'elle ne risque rien, puis s'arrête à 19
        const total = me.twentyOne.player.total
        const played = engine.playTwentyOne(run, 'p1', total >= 19 ? 'stand' : 'one')
        if (me.twentyOne.player.stood || me.twentyOne.player.bust) break
        const reply = played.steps.find((step) => step.who === 'npc')
        if (wasStood) {
          assert.equal(reply, undefined)
          continue
        }
        assert.ok(reply, 'le PNJ répond à chaque coup')
        if (rivalBefore <= 12) assert.equal(reply.move, 'two', `à ${rivalBefore}, deux dés`)
        else if (rivalBefore < 17) assert.equal(reply.move, 'one', `à ${rivalBefore}, un dé`)
        else {
          assert.equal(reply.move, 'stand', `à ${rivalBefore}, il s’arrête`)
          if (rivalBefore < me.twentyOne.player.total) stoodBehind += 1
        }
      }
    })
  }
  assert.ok(stoodBehind > 0, 'il lui arrive de s’arrêter derrière un joueur qui lance encore : au joueur d’en profiter')
})

test('21 : on ne mise ni plus que son or, ni plus que la bourse du PNJ ; bourse vide, il range ses dés', () => {
  const { engine } = game
  seeded(5, () => {
    const { run, npc, me } = table({ gold: 60, purse: 30 })
    assert.deepEqual(engine.twentyOneStakes(run, 'p1', npc.id), [10, 25])
    assert.equal(engine.startTwentyOne(run, 'p1', npc.id, 50).ok, false, 'le PNJ ne peut pas suivre')
    assert.equal(engine.startTwentyOne(run, 'p1', npc.id, 33).ok, false, 'mise inconnue')
    assert.equal(me.gold, 60)
    me.gold = 12
    assert.deepEqual(engine.twentyOneStakes(run, 'p1', npc.id), [10])
    assert.equal(engine.startTwentyOne(run, 'p1', npc.id, 25).ok, false, 'pas assez d’or')
    npc.purse = 9
    assert.equal(engine.gamblerCanPlay(npc), false)
    assert.deepEqual(engine.twentyOneStakes(run, 'p1', npc.id), [])
    assert.equal(engine.startTwentyOne(run, 'p1', npc.id, 10).ok, false)
    assert.equal(engine.startTwentyOne(run, 'p1', 'inconnu', 10).ok, false)
    assert.equal(engine.playTwentyOne(run, 'p1', 'one').ok, false, 'pas de partie, pas de coup')
  })
})

test('21 : le gain ne dépasse pas ce qu’il reste au PNJ', () => {
  const { engine } = game
  let checked = 0
  for (let seed = 1; seed <= 80 && checked < 3; seed += 1) {
    seeded(seed, () => {
      const { run, npc, me } = table({ gold: 100, purse: 100 })
      engine.startTwentyOne(run, 'p1', npc.id, 100)
      // un autre joueur vide la bourse pendant la partie : il n'y reste que 40
      npc.purse = 40
      for (let guard = 0; guard < 30 && me.twentyOne.turn === 'player'; guard += 1) {
        engine.playTwentyOne(run, 'p1', me.twentyOne.player.total >= 18 ? 'stand' : me.twentyOne.player.total <= 9 ? 'two' : 'one')
      }
      if (me.twentyOne.outcome !== 'won') return
      checked += 1
      assert.equal(me.gold, 140, 'sa mise, plus les 40 qu’il restait')
      assert.equal(npc.purse, 0)
      assert.equal(engine.gamblerCanPlay(npc), false)
    })
  }
  assert.ok(checked >= 3)
})

test('21 : fermer la fenêtre garde la partie ; quitter la table en cours, c’est perdre sa mise', () => {
  const { engine } = game
  seeded(9, () => {
    const { run, npc, me } = table()
    engine.startTwentyOne(run, 'p1', npc.id, 50)
    engine.playTwentyOne(run, 'p1', 'one')
    const total = me.twentyOne.player.total
    // rouvrir la table : la même partie, pas de seconde mise
    const again = engine.startTwentyOne(run, 'p1', npc.id, 100)
    assert.equal(again.ok, true)
    assert.equal(again.resumed, true)
    assert.equal(me.gold, 450)
    assert.equal(me.twentyOne.stake, 50)
    assert.equal(me.twentyOne.player.total, total)
    // l'enregistrement la garde aussi
    const back = engine.hydrateRun(saved(run))
    assert.deepEqual(back.players.p1.twentyOne, me.twentyOne)
    assert.equal(engine.playTwentyOne(back, 'p1', 'one').ok, true)
    assert.deepEqual(campaignProblems(engine, back), [])
    // quitter en cours de partie : la mise reste au PNJ
    const left = engine.leaveTwentyOne(run, 'p1')
    assert.deepEqual(left, { ok: true, forfeited: true })
    assert.equal(me.twentyOne, undefined)
    assert.equal(me.gold, 450)
    assert.equal(npc.purse, 550)
    // quitter une table où rien n'est en cours ne coûte rien
    assert.deepEqual(engine.leaveTwentyOne(run, 'p1'), { ok: true })
    // après une partie finie, on range et on peut rejouer
    engine.startTwentyOne(run, 'p1', npc.id, 10)
    for (let guard = 0; guard < 30 && me.twentyOne.turn !== 'over'; guard += 1) engine.playTwentyOne(run, 'p1', 'stand')
    const gold = me.gold
    assert.deepEqual(engine.leaveTwentyOne(run, 'p1'), { ok: true, forfeited: false })
    assert.equal(me.gold, gold)
    assert.equal(engine.startTwentyOne(run, 'p1', npc.id, 10).ok, true, 'une nouvelle partie')
  })
})

test('21 à plusieurs : chacun sa partie contre le même PNJ, qui n’a qu’une bourse', () => {
  const { engine } = game
  seeded(13, () => {
    const { run, npc, me, mapId } = table({ gold: 300, purse: 300 })
    const bo = engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
    bo.mapId = mapId
    bo.gold = 300
    assert.equal(engine.startTwentyOne(run, 'p1', npc.id, 100).ok, true)
    assert.equal(engine.startTwentyOne(run, bo.id, npc.id, 50).ok, true)
    assert.notEqual(me.twentyOne, bo.twentyOne)
    engine.playTwentyOne(run, 'p1', 'two')
    assert.deepEqual(bo.twentyOne.player.rolls, [], 'le coup d’Ana ne touche pas la partie de Bo')
    for (const pid of ['p1', bo.id]) {
      const player = run.players[pid]
      for (let guard = 0; guard < 30 && player.twentyOne.turn !== 'over'; guard += 1) {
        engine.playTwentyOne(run, pid, player.twentyOne.player.total >= 18 ? 'stand' : 'one')
      }
    }
    assert.equal(me.gold + bo.gold + npc.purse, 900, 'l’or reste entre eux trois')
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('21 : pas en plein combat, ni à terre', () => {
  const { engine } = game
  seeded(17, () => {
    const { run, npc, me, mapId } = table()
    const enemy = run.world.maps[mapId].enemies.find((entry) => entry.alive && !entry.isBoss)
    engine.startCombat(run, 'p1', enemy)
    assert.equal(engine.startTwentyOne(run, 'p1', npc.id, 10).ok, false)
    run.combats.length = 0
    me.dead = true
    assert.equal(engine.startTwentyOne(run, 'p1', npc.id, 10).ok, false)
    assert.equal(me.gold, 500)
  })
})

test('joueur de dés : parfois sur la première carte, parfois sur les autres — deux ou trois personnages par étage —, jamais dans les zones secrètes ni au tutoriel', () => {
  const { engine, data } = game
  let present = 0
  let total = 0
  let first = 0
  for (let seed = 1; seed <= 12; seed += 1) {
    seeded(seed, () => {
      const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
      for (const mapId of data.MAP_ORDER) {
        if (mapId !== data.MAP_ORDER[0]) engine.navigateToMap(run, 'p1', mapId)
        const gamblers = run.world.maps[mapId].npcs.filter((npc) => npc.role === 'gambler')
        assert.ok(gamblers.length <= 1, `${mapId} : un seul joueur de dés`)
        total += 1
        if (gamblers.length) {
          present += 1
          if (mapId === data.MAP_ORDER[0]) first += 1
          assert.ok(gamblers[0].purse >= 90 && engine.gamblerCanPlay(gamblers[0]), `${mapId} : il a de quoi jouer`)
        }
      }
      const dungeon = engine.generateProceduralSecretDungeon(run, 'p1')
      engine.navigateToMap(run, 'p1', dungeon)
      assert.equal(run.world.maps[dungeon].npcs.some((npc) => npc.role === 'gambler'), false)
      assert.deepEqual(campaignProblems(engine, run), [])
    })
  }
  const share = present / total
  assert.ok(share > 0.05 && share < 0.5, `un joueur de dés sur ${Math.round(share * 100)} % des cartes`)
  assert.ok(first > 0, `parfois sur la première carte (${first} fois sur 12)`)
  seeded(3, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    engine.navigateToMap(run, 'p1', data.TUTORIAL_MAP_ID)
    assert.equal(run.world.maps[data.TUTORIAL_MAP_ID].npcs.some((npc) => npc.role === 'gambler'), false)
  })
})
