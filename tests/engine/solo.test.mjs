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
