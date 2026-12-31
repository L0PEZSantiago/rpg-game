import { test } from 'node:test'
import assert from 'node:assert/strict'
import { saved, seeded, useGame } from './lib/harness.mjs'

const game = useGame()

function encounter() {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
  const floor = engine.currentMapState(run, 'p1')
  const [target, guard, mage] = floor.enemies.filter(enemy => !enemy.isBoss)
  for (const [enemy, templateId] of [[target, 'crystal_golem'], [guard, 'bone_guard'], [mage, 'crypt_mage']]) {
    Object.assign(enemy, { templateId, currentHp: data.ENEMY_TEMPLATES[templateId].maxHp, shaken: true })
  }
  engine.startCombat(run, 'p1', target)
  const c = run.combats[0]
  engine.addFoe(run, 'p1', c, guard)
  engine.addFoe(run, 'p1', c, mage)
  return { run, c, target }
}

test('les renforts dépensent leurs PA pour protéger ou soigner un allié blessé', () => seeded(384, () => {
  const { engine } = game
  const { c, run } = encounter()
  c.actor = 'enemy'
  c.enemyHp = 40
  c.enemyAp = 0
  for (const ally of c.reinforcements) ally.enemyAp = 2
  const ref = c.enemyRefId
  engine.runEnemyTurn(run, 'p1')
  const list = engine.combatFoes(c)
  const golem = list.find(f => f.enemyRefId === ref)
  assert.ok(golem.enemyHp > 40)
  assert.ok(golem.enemyEffects.some(e => e.type === 'shield' && e.value > 0))
  assert.deepEqual(c.feed.filter(e => e.kind === 'support').map(e => e.label), ['Protection', 'Secours'])
  for (const ally of list.filter(f => f !== golem)) assert.equal(ally.enemyAp, 0)
}))

test('le combat reprend sans décor interactif, posture ou parties brisées, y compris sur les renforts', () => seeded(384, () => {
  const { engine } = game
  const { run, c, target } = encounter()
  assert.equal(engine.playerTactic, undefined)
  assert.ok(!('scenery' in c))
  c.scenery = 'barrel'
  c.tacticFx = { choice: 'arm' }
  target.scenerySpent = true
  run.players.p1.lastCombatHit = { amount: 9, tactic: { choice: 'execute' } }
  for (const foe of [c, ...c.reinforcements]) {
    Object.assign(foe, { brokenParts: { arm: 1, leg: 1, shell: 1 }, posture: 0, openUntil: 5 })
  }
  c.reinforcements[0].supportReady = 4
  const restored = engine.hydrateRun(saved(run))
  const battle = restored.combats[0]
  assert.deepEqual(restored.players.p1.lastCombatHit, { amount: 9 })
  assert.ok(!engine.currentMapState(restored, 'p1').enemies.some(enemy => 'scenerySpent' in enemy))
  assert.ok(!('scenery' in battle) && !('tacticFx' in battle))
  assert.equal(battle.enemyHp, c.enemyHp)
  assert.equal(battle.playerAp, c.playerAp)
  assert.equal(battle.reinforcements[0].supportReady, 4)
  assert.ok(engine.playerNormalAttack(restored, 'p1').ok)
  for (const foe of [battle, ...battle.reinforcements]) {
    assert.ok(!('posture' in foe) && !('brokenParts' in foe) && !('openUntil' in foe))
  }
}))
