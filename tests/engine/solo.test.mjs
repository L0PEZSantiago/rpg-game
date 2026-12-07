/**
 * Le solo est un groupe de un : une campagne à un seul personnage doit se jouer
 * de bout en bout par le moteur seul, sans navigateur.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { botsFor, campaignProblems, saved, seeded, useGame } from './lib/harness.mjs'

const game = useGame()

test('une nouvelle partie contient un seul personnage, au nouveau format', () => {
  const { engine, data } = game
  const run = seeded(1, () => engine.createRun({ name: 'Aelys', classId: 'mage', difficulty: 'normal' }))

  assert.deepEqual(run.playerOrder, ['p1'])
  assert.equal(run.saveVersion, engine.SAVE_VERSION)
  assert.deepEqual(run.combats, [])
  const hero = engine.playerOf(run, 'p1')
  assert.equal(hero.name, 'Aelys')
  assert.equal(hero.classId, 'mage')
  assert.equal(hero.mapId, data.MAP_ORDER[0])
  assert.equal(hero.phase, 'exploring')
  assert.deepEqual(hero.position, run.world.maps[hero.mapId].start)
  assert.ok(hero.eventLog.length > 0, 'le journal du personnage raconte le début de campagne')
  assert.deepEqual(campaignProblems(engine, run), [])
})

test('le moteur refuse d’agir pour un personnage qui n’existe pas', () => {
  const { engine } = game
  const run = seeded(2, () => engine.createRun({ name: 'Brann', classId: 'warrior', difficulty: 'normal' }))
  assert.throws(() => engine.attemptMove(run, 'p9', 1, 0), /Personnage inconnu/)
  assert.throws(() => engine.derivedStats(run, undefined), /Personnage inconnu/)
})

for (const [classId, difficulty] of [
  ['warrior', 'normal'],
  ['mage', 'hard'],
  ['archer', 'hardcore'],
  ['druid', 'normal'],
  ['assassin', 'hard'],
  ['necromancer', 'normal'],
  ['bard', 'hardcore'],
]) {
  test(`un joueur automatique mène une partie solo sans incident (${classId}, ${difficulty})`, () => {
    const { engine } = game
    seeded(100, () => {
      const holder = { run: engine.createRun({ name: 'Bot', classId, difficulty }) }
      let [{ bot }] = botsFor(game, holder, 7)
      const seen = new Set()
      for (let step = 0; step < 500; step += 1) {
        if (holder.run.gameOver) {
          // partie finie (victoire ou mort définitive) : on en recommence une dans la foulée
          holder.run = engine.createRun({ name: 'Bot', classId, difficulty })
          ;[{ bot }] = botsFor(game, holder, 7 + step)
        }
        const { action, result } = bot.step()
        seen.add(action.split(':')[0])
        assert.ok(!(typeof result === 'string' && result.startsWith('!')), `pas ${step}, ${action} : ${result}`)
        assert.deepEqual(campaignProblems(engine, holder.run), [], `après le pas ${step} (${action})`)
      }
      assert.ok(seen.size >= 12, `le joueur automatique a varié ses actions (${[...seen].join(', ')})`)
    })
  })
}

test('une même graine rejoue exactement la même partie', () => {
  const { engine } = game
  const play = () =>
    seeded(42, () => {
      const holder = { run: engine.createRun({ name: 'Bot', classId: 'warrior', difficulty: 'normal' }) }
      const [{ bot }] = botsFor(game, holder, 3)
      for (let step = 0; step < 300 && !holder.run.gameOver; step += 1) bot.step()
      return JSON.stringify(holder.run)
    })
  assert.equal(play(), play())
})

test('enregistrer puis recharger une partie solo ne change rien', () => {
  const { engine } = game
  seeded(77, () => {
    const holder = { run: engine.createRun({ name: 'Bot', classId: 'druid', difficulty: 'normal' }) }
    const [{ bot }] = botsFor(game, holder, 11)
    for (let step = 0; step < 250 && !holder.run.gameOver; step += 1) bot.step()
    const once = engine.hydrateRun(saved(holder.run))
    const twice = engine.hydrateRun(saved(once))
    assert.deepEqual(saved(twice), saved(once), 'recharger deux fois donne la même campagne')
    assert.deepEqual(campaignProblems(engine, once), [])
    const before = engine.playerOf(holder.run, 'p1')
    const after = engine.playerOf(once, 'p1')
    for (const key of ['name', 'classId', 'level', 'xp', 'gold', 'inventory', 'equipment', 'materials', 'quests', 'mapId', 'mapIndex', 'position', 'phase']) {
      assert.deepEqual(saved(after[key]), saved(before[key]), `le personnage garde ${key}`)
    }
  })
})

test('chaque classe a quatre compétences, débloquées aux niveaux 1, 3, 5 et 7 — une seule au départ', () => {
  const { engine, data } = game
  for (const entry of data.CLASS_DEFINITIONS) {
    assert.deepEqual(entry.skills.map((skill) => skill.unlockLevel), [1, 3, 5, 7], `${entry.id} : niveaux de ses compétences`)
    assert.equal(new Set(entry.skills.map((skill) => skill.id)).size, 4, `${entry.id} : quatre compétences différentes`)
    const run = engine.createRun({ name: 'Ana', classId: entry.id, difficulty: 'normal' })
    const me = run.players.p1
    const known = () => engine.unlockedSkills(run, 'p1').length
    assert.equal(known(), 1, `${entry.id} : une compétence au niveau 1`)
    for (const [level, count] of [[2, 1], [3, 2], [4, 2], [5, 3], [6, 3], [7, 4], [8, 4], [30, 4]]) {
      me.level = level
      assert.equal(known(), count, `${entry.id} : ${count} compétence(s) au niveau ${level}`)
    }
  }
  // le guérisseur commence par son soin, comme les autres par leur premier sort
  const healer = data.CLASS_DEFINITIONS.find((entry) => entry.id === 'healer')
  assert.equal(healer.skills[0].effect, 'heal')
})

test('forge : l’éclat de stabilité n’est exigé que là où un recul est possible, et seulement si on le demande', () => {
  const { engine } = game
  seeded(15, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    const me = run.players.p1
    const weapon = me.equipment.weapon
    me.gold = 999999
    for (const key of Object.keys(me.materials)) me.materials[key] = 500
    me.materials.stability_shard = 0
    // première amélioration : elle ne peut pas échouer — la case cochée par erreur ne bloque rien
    const info = engine.upgradeCostInfo(run, 'p1', weapon.id)
    assert.equal(info.successRate, 1, 'le premier cran réussit toujours')
    const sure = engine.upgradeItem(run, 'p1', weapon.id, true)
    assert.equal(sure.ok, true, sure.reason)
    assert.equal(weapon.enhancementLevel, 1)
    // on monte jusqu'à un cran qui peut échouer
    for (let guard = 0; guard < 200 && (engine.upgradeCostInfo(run, 'p1', weapon.id)?.successRate ?? 1) >= 1; guard += 1) {
      engine.upgradeItem(run, 'p1', weapon.id, false)
    }
    const risky = engine.upgradeCostInfo(run, 'p1', weapon.id)
    assert.ok(risky && risky.successRate < 1, 'un cran risqué existe')
    // sans éclat et sans le demander : la forge marche
    const levelBefore = weapon.enhancementLevel
    assert.equal(engine.upgradeItem(run, 'p1', weapon.id, false).ok, true)
    assert.notEqual(weapon.enhancementLevel, undefined)
    // en le demandant sans en avoir : refus clair, rien n'est dépensé
    while ((engine.upgradeCostInfo(run, 'p1', weapon.id)?.successRate ?? 1) >= 1) engine.upgradeItem(run, 'p1', weapon.id, false)
    const gold = me.gold
    const refused = engine.upgradeItem(run, 'p1', weapon.id, true)
    assert.equal(refused.ok, false)
    assert.match(refused.reason, /Éclat de stabilité requis/)
    assert.equal(me.gold, gold)
    // avec un éclat : un échec ne fait pas reculer, et l'éclat est consommé
    me.materials.stability_shard = 50
    let protectedOnce = false
    for (let guard = 0; guard < 300 && !protectedOnce && weapon.enhancementLevel < 5; guard += 1) {
      const level = weapon.enhancementLevel
      const shards = me.materials.stability_shard
      const result = engine.upgradeItem(run, 'p1', weapon.id, true)
      assert.equal(result.ok, true, result.reason)
      if (!result.success) {
        protectedOnce = true
        assert.equal(result.protectedByShard, true)
        assert.equal(weapon.enhancementLevel, level, 'pas de recul')
        assert.ok(me.materials.stability_shard < shards, 'l’éclat est consommé')
      }
    }
    assert.ok(levelBefore >= 1)
  })
})
