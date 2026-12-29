import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { saved, seeded, useGame } from './lib/harness.mjs'

const game = useGame()
function fight(templateId = 'crystal_golem', classId = 'warrior') {
  const { engine, data } = game
  const run = engine.createRun({ name: 'Ana', classId, difficulty: 'normal' })
  const floor = engine.currentMapState(run, 'p1')
  const target = floor.enemies[0]
  Object.assign(target, { templateId, isBoss: templateId.startsWith('boss_'), currentHp: data.ENEMY_TEMPLATES[templateId].maxHp, shaken: true })
  engine.startCombat(run, 'p1', target)
  const c = run.combats[0]
  c.playerAp = 30
  Object.assign(c.enemyStats, { dodgeChance: 0, parryChance: 0, defense: 0 })
  const act = id => engine.playerTactic(run, 'p1', c.enemyRefId, id)
  function extra(id) {
    const other = floor.enemies.find(enemy => !enemy.isBoss && !engine.combatFoes(c).some(f => f.enemyRefId === enemy.id))
    Object.assign(other, { templateId: id, currentHp: data.ENEMY_TEMPLATES[id].maxHp })
    return engine.addFoe(run, 'p1', c, other)
  }
  return { run, c, act, extra, target }
}

test('les huit classes peuvent viser, rompre et exécuter dès le niveau 1', async () => {
  const { engine, data } = game
  const fx = await game.load('/src/ui/fx/skillFx.js')
  const sfx = await game.load('/src/ui/audio/sfx.js')
  const effects = new Set()
  for (const { id } of data.CLASS_DEFINITIONS) seeded(377, () => {
    const { run, c, act } = fight('crystal_golem', id)
    const cost = engine.derivedStats(run, 'p1').normalAttackCost
    const spec = fx.tacticFx('execute', id)
    assert.ok(fx.FX_NAMES.includes(spec.fx) && sfx.SFX_NAMES.includes(spec.sound))
    effects.add(spec.fx)
    assert.equal(act('execute').ok, false)
    assert.equal(act('arm').ok, true)
    assert.equal(c.brokenParts.arm, 1)
    assert.equal(act('arm').ok, false)
    c.scenery = 'crystal'
    assert.ok(act('crystal').ok)
    assert.equal(c.openUntil, c.turn + 2)
    assert.equal(act('crystal').ok, false)
    c.enemyEffects.push({ type: 'dodge', value: 1, turns: 2 })
    const before = c.enemyHp
    assert.ok(act('execute').ok)
    assert.ok(c.enemyHp < before)
    assert.equal(c.posture, undefined)
    assert.equal(act('execute').ok, false)
    assert.equal(c.playerAp, 30 - 3 * cost)
  })
  assert.equal(effects.size, 8)
})

test('posture partagée, sans dégât sur une esquive, coup critique et expiration après un tour de riposte', () => seeded(205, () => {
  const { engine } = game
  const { c, run, act } = fight()
  c.enemyEffects = [{ type: 'dodge', value: 1, turns: 2 }]
  assert.ok(act('leg').ok)
  assert.ok(!c.brokenParts && c.posture == null)
  c.playerEffects.push({ type: 'buff', stat: 'surprise', value: 1, turns: 1 })
  engine.playerNormalAttack(run, 'p1')
  assert.equal(c.posture, 1)
  assert.ok(act('leg').ok)
  assert.equal(c.posture, 0)
  c.scenery = 'pillar'
  assert.ok(act('pillar').ok)
  engine.endPlayerTurn(run, 'p1')
  assert.equal(c.enemyAp, c.enemyStats.ap - 3)
  c.enemyAp = 0
  engine.runEnemyTurn(run, 'p1')
  assert.equal(c.posture, 0)
  engine.endPlayerTurn(run, 'p1')
  assert.equal(c.posture, undefined)
  assert.equal(c.enemyAp, c.enemyStats.ap - 1)
}))

test('carapace détruite et exécution multiplient les dégâts, bras détruit réduit les attaques', () => {
  const { engine } = game
  function damage(aim, brokenParts, enemy = false) {
    return seeded(306, () => {
      const { run, c, act } = fight()
      c.brokenParts = brokenParts
      if (enemy) {
        c.actor = 'enemy'
        c.enemyAp = 2
        c.enemyMana = 0
        engine.runEnemyTurn(run, 'p1')
        return c.duelHit.amount
      }
      const hp = c.enemyHp
      if (aim === 'execute') c.openUntil = c.turn + 2
      if (aim) assert.ok(act(aim).ok)
      else engine.playerNormalAttack(run, 'p1')
      return hp - c.enemyHp
    })
  }
  const base = damage()
  assert.equal(damage('shell'), Math.round(base * .7))
  assert.equal(damage(null, { shell: 1 }), Math.round(base * 1.5))
  assert.equal(damage('execute'), Math.round(base * 2.5))
  assert.ok(damage(null, { arm: 1 }, true) < damage(null, {}, true))
})

test('les boss demandent deux coups par partie, la recharge conserve les blessures et le décor', async () => {
  const { tacticsFor } = await game.load('/src/game/tactics.js')
  const { engine, data } = game
  for (const id of Object.keys(data.ENEMY_TEMPLATES).filter(id => id.startsWith('boss_'))) seeded(111, () => {
    const { run, c, act } = fight(id)
    assert.equal(tacticsFor(c).max, 5)
    assert.ok(act('shell').ok, id)
    assert.equal(tacticsFor(c).exposed, null)
    assert.ok(act('shell').ok)
    const before = saved(run)
    const view = tacticsFor(engine.combatViewOf(run, 'p1'))
    assert.ok(view.exposed)
    assert.deepEqual(saved(run), before)
    assert.deepEqual(tacticsFor(engine.hydrateRun(before).combats[0]), view)
    assert.equal(act('shell').ok, false)
  })
})

test('tonneau partagé, victimes multiples et paliers de Cerbère préservés', () => seeded(37, () => {
  const { engine } = game
  const { run, c, act, extra } = fight('boss_cerberus')
  c.enemyHp = 1
  c.scenery = 'barrel'
  c.brokenParts = { leg: 2 }
  extra('bone_guard').enemyHp = 1
  const last = extra('crypt_mage')
  const before = last.enemyHp
  assert.ok(act('barrel').ok)
  assert.equal(c.patternPhase, 1)
  assert.ok(!c.brokenParts && c.enemyHp === c.enemyStats.maxHp)
  assert.equal(engine.combatFoes(c).length, 2)
  assert.ok(engine.combatFoes(c).some(foe => foe.enemyHp < before))
  assert.ok(!engine.hydrateRun(saved(run)).combats[0].scenery)
}))

test('les renforts dépensent leurs PA pour protéger ou soigner un allié blessé', () => seeded(384, () => {
  const { engine } = game
  const { c, run, extra } = fight()
  c.actor = 'enemy'
  c.enemyHp = 40
  c.enemyAp = 0
  extra('bone_guard').enemyAp = 2
  extra('crypt_mage').enemyAp = 2
  const ref = c.enemyRefId
  engine.runEnemyTurn(run, 'p1')
  const list = engine.combatFoes(c)
  const golem = list.find(f => f.enemyRefId === ref)
  assert.ok(golem.enemyHp > 40)
  assert.ok(golem.enemyEffects.some(e => e.type === 'shield' && e.value > 0))
  assert.deepEqual(c.feed.filter(e => e.kind === 'support').map(e => e.label), ['Protection', 'Secours'])
  for (const ally of list.filter(f => f !== golem)) assert.equal(ally.enemyAp, 0)
}))

test('tactique inaccessible au tutoriel, hors tour, sans PA et sur une cible périmée', () => seeded(212, () => {
  const { engine } = game
  assert.equal(fight('tutorial_boss').act('arm').ok, false)
  const { c, act, run, target } = fight()
  const ref = c.enemyRefId
  assert.equal(engine.playerTactic(run, 'p1', 'ancien', 'arm').ok, false)
  c.playerAp = 0
  assert.equal(act('arm').ok, false)
  engine.addPlayer(run, { name:'Bo', classId:'mage' })
  engine.startCombat(run, 'p2', target)
  assert.equal(engine.playerTactic(run, 'p2', ref, 'arm').ok, false)
  assert.ok(!c.brokenParts)
}))

test('les sept silhouettes du golem blessé conservent leurs images de combat', async () => {
  const { woundedSprite } = await game.load('/src/ui/heroes/woundedSprite.js')
  const urls = new Set()
  for (let mask = 1; mask < 8; mask++) {
    for (const [mode, frames] of Object.entries({ idle: 8, attack: 10, cast: 10, hit: 5 })) {
      const path = woundedSprite('/assets/sprites/monsters/crystal_golem/' + mode + '.png', { arm: mask & 1, leg: mask & 2, shell: mask & 4 })
      const png = readFileSync(new URL('../..' + path, import.meta.url))
      assert.equal(png.readUInt32BE(16), frames * 64)
      assert.equal(png.readUInt32BE(20), 64)
      urls.add(path)
    }
  }
  assert.equal(urls.size, 28)
})

test('un sort offensif entame la posture, chaque cible conserve ses propres blessures', () => seeded(85, () => {
  const { engine } = game
  const { c, run, extra, target } = fight('crystal_golem', 'mage')
  const other = extra('rune_sentinel')
  assert.ok(engine.playerUseSkill(run, 'p1', 'mage_arc_burst').ok)
  assert.ok(c.posture < 3)
  assert.ok(engine.selectCombatTarget(run, 'p1', other.enemyRefId).ok)
  assert.equal(engine.playerTactic(run, 'p1', target.id, 'leg').ok, false)
  assert.ok(engine.playerTactic(run, 'p1', other.enemyRefId, 'leg').ok)
  const restored = engine.hydrateRun(saved(run))
  const view = engine.combatViewOf(restored, 'p1')
  assert.equal(view.brokenParts.leg, 1)
  assert.equal(view.foes.find(f => f.enemyRefId === target.id).brokenParts, undefined)
}))

test('le décor ne compte pas comme un sort dans les épreuves et ne revient pas après la fuite', () => seeded(215, () => {
  const { engine } = game
  const { run, c, act, target } = fight('boss_bone_emperor')
  c.enemyCharge = { skillId: 'bone_choir', replies: [] }
  c.scenery = 'pillar'
  assert.ok(act('pillar').ok)
  assert.equal(c.enemyCharge.replies[0].spent, engine.derivedStats(run, 'p1').normalAttackCost)
  assert.deepEqual(c.enemyCharge.replies[0].actions, [])
  assert.ok(target.scenerySpent)
  run.combats = []
  engine.startCombat(run, 'p1', target)
  assert.equal(run.combats[0].scenery, undefined)
}))

test('masques des boss, équipement de scène et lecture d’un ancien combat', async () => {
  const { engine, data } = game
  const { woundMask } = await game.load('/src/ui/heroes/woundedSprite.js')
  const { tacticsFor } = await game.load('/src/game/tactics.js')
  assert.equal(tacticsFor({ enemyTemplateId: 'tutorial_boss' }), null)
  for (const id of Object.keys(data.ENEMY_TEMPLATES).filter(id => id.startsWith('boss_'))) {
    assert.equal(woundMask(id, { arm:1 }), null, id)
    for (const part of ['arm','leg','shell']) assert.ok(woundMask(id, { [part]:2 })?.maskImage, id)
  }
  const { run, c } = fight()
  assert.ok(['pillar','barrel','crystal'].includes(c.scenery))
  delete c.scenery
  const old = engine.hydrateRun(saved(run))
  assert.equal(tacticsFor(old.combats[0]).posture, 3)
  assert.ok(engine.playerTactic(old, 'p1', c.enemyRefId, 'shell').ok)
})

test('l’animation du coup de grâce survit à la fin du combat sans rejouer un geste plus ancien', () => seeded(788, () => {
  const { engine } = game
  for (const execute of [true, false]) {
    const { run, c, act } = fight()
    c.scenery = 'crystal'
    c.posture = 1
    assert.ok(act('crystal').ok)
    c.enemyHp = 1
    const result = execute ? act('execute') : engine.playerNormalAttack(run, 'p1')
    assert.ok(result.finished)
    assert.equal(run.combats.length, 0)
    assert.equal(run.players.p1.lastCombatHit.tactic?.choice, execute ? 'execute' : undefined)
  }
}))
