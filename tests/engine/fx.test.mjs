/**
 * Ce que le combat montre : chaque compétence a une animation et un bruitage qui existent, et chaque
 * effet tenu par le moteur (bouclier, peur, poison…) se traduit par un état dessiné autour du combattant.
 * Ces tests ne dessinent rien : ils vérifient les tables qui relient le moteur à l'écran.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { seeded, useGame } from './lib/harness.mjs'

const game = useGame()
const AIMS = ['foe', 'self', 'ally', 'allies', 'both']

test('chaque compétence de classe a son animation et son bruitage, qui existent', async () => {
  const { data } = game
  const fx = await game.load('/src/ui/fx/skillFx.js')
  const sfx = await game.load('/src/ui/audio/sfx.js')
  const used = new Set()
  for (const cls of data.CLASS_DEFINITIONS) {
    assert.equal(cls.skills.length, 4, `${cls.id} : quatre compétences`)
    for (const skill of cls.skills) {
      const spec = fx.SKILL_FX[skill.id]
      assert.ok(spec, `${skill.id} (${skill.name}) : une animation à elle`)
      assert.equal(fx.fxForSkill(skill), spec)
      assert.ok(fx.FX_NAMES.includes(spec.fx), `${skill.id} : l’animation « ${spec.fx} » existe`)
      assert.ok(fx.fxDuration(spec.fx) >= 400 && fx.fxDuration(spec.fx) <= 1200, `${skill.id} : durée raisonnable (${fx.fxDuration(spec.fx)} ms)`)
      assert.ok(sfx.SFX_NAMES.includes(spec.sound), `${skill.id} : le bruitage « ${spec.sound} » existe`)
      assert.ok(AIMS.includes(spec.aim), `${skill.id} : cible ${spec.aim}`)
      assert.ok(['attack', 'cast'].includes(spec.stance))
      used.add(spec.fx)
    }
  }
  // 36 compétences, 36 animations différentes et 36 bruitages différents : aucune n'emprunte celle d'une autre
  const specs = Object.values(fx.SKILL_FX)
  assert.equal(specs.length, data.CLASS_DEFINITIONS.length * 4)
  assert.equal(new Set(specs.map((spec) => spec.fx)).size, specs.length, 'une animation par compétence')
  assert.equal(new Set(specs.map((spec) => spec.sound)).size, specs.length, 'un bruitage par compétence')
  // aucune table ne parle d'une compétence disparue
  const ids = new Set(data.CLASS_DEFINITIONS.flatMap((cls) => cls.skills.map((skill) => skill.id)))
  for (const id of Object.keys(fx.SKILL_FX)) assert.ok(ids.has(id), `${id} est encore une compétence du jeu`)
})

test('l’animation d’une compétence correspond à ce qu’elle fait', async () => {
  const { data } = game
  const fx = await game.load('/src/ui/fx/skillFx.js')
  for (const cls of data.CLASS_DEFINITIONS) {
    for (const skill of cls.skills) {
      const { aim } = fx.SKILL_FX[skill.id]
      const label = `${skill.id} (${skill.effect})`
      if (['buff', 'guard', 'flee', 'shield', 'taunt'].includes(skill.effect)) assert.equal(aim, 'self', `${label} : sur le lanceur`)
      // (un soin qui va à l'allié choisi — druide — se joue sur celui qui est soigné, comme ceux du guérisseur)
      else if (skill.effect === 'heal') assert.ok(aim === (skill.allyTarget === 'all' ? 'allies' : skill.allyTarget || skill.allyChoice ? 'ally' : 'self'), `${label} : sur ceux qu’elle soigne (${aim})`)
      else if (skill.effect === 'heal_and_damage') assert.equal(aim, 'both', `${label} : sur la cible et le lanceur`)
      else if (skill.effect === 'cleanse') assert.equal(aim, skill.allyTarget === 'all' ? 'allies' : 'self', `${label} : sur ceux qu’elle purifie`)
      else assert.equal(aim, 'foe', `${label} : sur l’ennemi`)
    }
  }
})

test('chaque compétence d’ennemi a une animation qui dit ce qu’elle fait', async () => {
  const { data } = game
  const fx = await game.load('/src/ui/fx/skillFx.js')
  const sfx = await game.load('/src/ui/audio/sfx.js')
  let count = 0
  const byEffect = {}
  for (const template of Object.values(data.ENEMY_TEMPLATES)) {
    for (const skill of template.skills ?? []) {
      const spec = fx.fxForSkill(skill)
      const label = `${template.name} — ${skill.name} (${skill.effect})`
      assert.ok(spec, `${label} : une animation`)
      assert.ok(fx.FX_NAMES.includes(spec.fx), `${label} : « ${spec.fx} » existe`)
      assert.ok(sfx.SFX_NAMES.includes(spec.sound), `${label} : « ${spec.sound} » existe`)
      if (['heal', 'shield', 'buff', 'guard'].includes(skill.effect)) assert.equal(spec.aim, 'self', `${label} : sur lui-même`)
      else assert.ok(spec.aim === 'foe' || spec.aim === 'both', `${label} : sur sa cible`)
      ;(byEffect[skill.effect] ??= new Set()).add(spec.fx)
      count += 1
    }
  }
  assert.ok(count > 80, `${count} compétences d’ennemis vérifiées`)
  // les grandes familles ne se confondent pas
  assert.deepEqual([...byEffect.shield], ['shieldUp'])
  assert.deepEqual([...byEffect.heal], ['darkMend'])
  assert.deepEqual([...byEffect.lifesteal], ['lifeDrain'])
  assert.ok(byEffect.dot.has('venomSpit') && byEffect.dot.has('fireball') && byEffect.dot.has('rupture') && byEffect.dot.has('hex'), 'poison, feu, saignement et malédiction ont chacun la leur')
  assert.equal(fx.fxForSkill(null), null)
  assert.equal(fx.fxForSkill({ effect: 'damage' }).fx, 'strike')
  assert.equal(fx.fxForSkill({ effect: 'damage', isMagic: true }).fx, 'darkBolt')
  assert.equal(fx.fxForSkill({ effect: 'debuff', statusEffect: { kind: 'fear' } }).fx, 'dread')
  assert.equal(fx.fxForSkill({ effect: 'debuff', statusEffect: { kind: 'sleep' } }).fx, 'sleepSpell')
  assert.equal(fx.fxForSkill({ effect: 'damage', statusEffect: { kind: 'topple' } }).fx, 'stunHit')
})

test('les effets du moteur deviennent des états dessinés autour du combattant', async () => {
  const auras = await game.load('/src/ui/fx/statusAuras.js')
  const of = (...effects) => auras.auraKindsOf(effects)
  assert.deepEqual(of(), [])
  assert.deepEqual(auras.auraKindsOf(null), [])
  assert.deepEqual(of({ type: 'shield', value: 30, turns: 2 }), ['shield'])
  assert.deepEqual(of({ type: 'shield', value: 0, turns: 2 }), [], 'un bouclier épuisé ne se voit plus')
  assert.deepEqual(of({ type: 'guard', value: 1, turns: 1 }), ['guard'])
  for (const [kind, aura] of [['burn', 'burn'], ['poison', 'poison'], ['bleed', 'bleed'], ['curse', 'curse'], ['corruption', 'curse'], ['inconnu', 'curse']]) {
    assert.deepEqual(of({ type: 'dot', kind, value: 4, turns: 3 }), [aura], `mal « ${kind} »`)
  }
  for (const [stat, aura] of [['stun', 'stun'], ['sleep', 'sleep'], ['fear', 'fear'], ['nextAttackMissChance', 'blind'], ['enemyApPenalty', 'slow'], ['enemyAttackPercent', 'atk-down'], ['attackPercent', 'atk-down'], ['enemyDefensePercent', 'def-down'], ['defensePercent', 'def-down']]) {
    assert.deepEqual(of({ type: 'debuff', stat, value: 1, turns: 2 }), [aura], `malus « ${stat} »`)
    assert.deepEqual(of({ type: 'debuff', stat, value: 1, turns: 0 }), [], `malus « ${stat} » terminé`)
  }
  for (const [stat, aura] of [['attackPercent', 'atk-up'], ['damagePercent', 'atk-up'], ['defensePercent', 'def-up'], ['critChance', 'focus'], ['critDamage', 'focus'], ['dodgeChance', 'dodge'], ['dodge', 'dodge']]) {
    assert.deepEqual(of({ type: 'buff', stat, value: 0.3, turns: 2 }), [aura], `bonus « ${stat} »`)
  }
  assert.deepEqual(of({ type: 'buff', stat: 'statInconnue', value: 1, turns: 2 }), [], 'un effet sans dessin ne casse rien')
  // chacun une seule fois, toujours dans le même ordre
  const many = of(
    { type: 'debuff', stat: 'enemyDefensePercent', value: 0.1, turns: 3 },
    { type: 'dot', kind: 'bleed', value: 3, turns: 3 },
    { type: 'dot', kind: 'bleed', value: 5, turns: 2 },
    { type: 'debuff', stat: 'fear', value: 0.5, turns: 1 },
    { type: 'shield', value: 12, turns: 2 },
  )
  assert.deepEqual(many, ['shield', 'fear', 'bleed', 'def-down'])
  for (const kind of auras.AURA_KINDS) assert.ok(auras.AURA_LABELS[kind], `${kind} : un nom`)
  assert.equal(new Set(auras.AURA_KINDS).size, auras.AURA_KINDS.length)
})

test('en combat, les compétences posent bien les effets que l’écran sait dessiner', async () => {
  const { engine, data } = game
  const auras = await game.load('/src/ui/fx/statusAuras.js')
  const seen = new Set()
  // chaque classe lance ses compétences sur un ennemi increvable : tout effet posé doit avoir son dessin
  for (const cls of data.CLASS_DEFINITIONS) {
    for (let seed = 1; seed <= 6; seed += 1) {
      seeded(seed, () => {
        const run = engine.createRun({ name: 'Ana', classId: cls.id, difficulty: 'normal' })
        const me = run.players.p1
        me.level = 8
        const enemy = run.world.maps[me.mapId].enemies.find((entry) => entry.alive && !entry.isBoss)
        engine.startCombat(run, 'p1', enemy)
        for (const skill of cls.skills) {
          const combat = engine.combatOf(run, 'p1')
          if (!combat) break
          combat.actor = 'player'
          combat.playerAp = 9
          combat.playerCooldowns = {}
          combat.enemyHp = 99999
          combat.enemyStats.maxHp = 99999
          me.mana = 999
          me.hp = Math.max(1, Math.floor(engine.derivedStats(run, 'p1').maxHp / 2))
          if (skill.effect === 'flee') continue
          engine.playerUseSkill(run, 'p1', skill.id)
          const after = engine.combatOf(run, 'p1')
          if (!after) break
          for (const effect of [...after.playerEffects, ...after.enemyEffects]) {
            const visible = effect.turns > 0 || ['guard', 'shield', 'dot'].includes(effect.type)
            if (!visible) continue
            const kinds = auras.auraKindsOf([effect])
            assert.equal(kinds.length, 1, `${skill.id} pose ${JSON.stringify(effect)} : un état dessiné`)
            seen.add(kinds[0])
          }
        }
      })
    }
  }
  for (const kind of ['guard', 'stun', 'sleep', 'fear', 'burn', 'poison', 'bleed', 'curse', 'atk-up', 'def-up', 'focus', 'dodge', 'def-down']) {
    assert.ok(seen.has(kind), `l’état « ${kind} » a été posé par une compétence de classe (vus : ${[...seen].join(', ')})`)
  }
})

test('Cerbère : chacune de ses attaques a son animation et son bruitage', async () => {
  const fx = await game.load('/src/ui/fx/skillFx.js')
  const sfx = await game.load('/src/ui/audio/sfx.js')
  const { BOSS_PATTERNS } = await game.load('/src/game/data/bossPatterns.js')
  const skills = [...game.data.ENEMY_TEMPLATES.boss_cerberus.skills, ...BOSS_PATTERNS.boss_cerberus.extraSkills]
  assert.ok(skills.length >= 6)
  for (const skill of skills) {
    const spec = fx.BOSS_FX[skill.id]
    assert.ok(spec, `${skill.id} a son animation`)
    assert.equal(fx.fxForSkill(skill), spec, `${skill.id} : c’est elle qui est jouée`)
    assert.ok(fx.FX_NAMES.includes(spec.fx), `${skill.id} : l’animation « ${spec.fx} » existe`)
    assert.ok(sfx.SFX_NAMES.includes(spec.sound), `${skill.id} : le bruitage « ${spec.sound} » existe`)
  }
  // ses attaques propres ont des animations que personne d'autre n'utilise
  for (const name of ['tripleBite', 'hellBreath', 'hellInferno', 'hellHowl']) {
    assert.ok(fx.FX_NAMES.includes(name), `${name} existe`)
    assert.ok(!Object.values(fx.SKILL_FX).some((spec) => spec.fx === name), `${name} n’est qu’à Cerbère`)
  }
  for (const id of Object.keys(fx.BOSS_FX)) assert.ok(skills.some((skill) => skill.id === id), `${id} est encore une attaque de Cerbère`)
})

test('la cinématique d’un boss : un plan qui tient dans l’attente du moteur, des bruitages et des images qui existent', async () => {
  const { engine, data } = game
  const { existsSync } = await import('node:fs')
  const cine = await game.load('/src/ui/fx/bossCinematic.js')
  const sfx = await game.load('/src/ui/audio/sfx.js')

  for (const panels of [1, 3]) {
    const plan = cine.cinematicPlan({ panels })
    assert.deepEqual(plan.shots.map((shot) => shot.id), ['fall', 'wake', 'roar', 'name', 'out'], 'quatre plans, puis le fondu')
    assert.equal(plan.shots[0].at, 0)
    plan.shots.slice(1).forEach((shot, index) => assert.ok(shot.at >= plan.shots[index].at + 600, `${shot.id} : chaque plan dure`))
    assert.ok(plan.total > plan.shots.at(-1).at + 300, 'le fondu a le temps de finir')
    // le combat attend un peu plus longtemps que la scène : elle démarre un instant plus tard chez un invité
    assert.ok(engine.BOSS_CINEMATIC_MS >= plan.total + 300, `le moteur attend ${engine.BOSS_CINEMATIC_MS} ms pour une scène de ${plan.total} ms`)
    assert.ok(engine.BOSS_CINEMATIC_MS <= plan.total + 1000, 'sans traîner après la fin')
    for (const cue of plan.cues) {
      assert.ok(sfx.SFX_NAMES.includes(cue.sfx), `le bruitage « ${cue.sfx} » existe`)
      assert.ok(cue.at >= 0 && cue.at < plan.shots.at(-1).at, `« ${cue.sfx} » sonne pendant la scène`)
    }
    // un éclat par regard qui s'ouvre, pendant le gros plan
    const wake = plan.shots.find((shot) => shot.id === 'wake').at
    const roar = plan.shots.find((shot) => shot.id === 'roar').at
    const glints = plan.cues.filter((cue) => cue.sfx === 'cine-glint')
    assert.equal(glints.length, panels)
    for (const glint of glints) assert.ok(glint.at > wake && glint.at < roar, 'l’éclat tombe dans le gros plan')
    assert.equal(cine.closeUpTimings(panels).length, panels)
    for (const eye of cine.closeUpTimings(panels)) assert.ok(wake + eye.delay + eye.duration <= roar - 200, 'chaque œil est ouvert avant le plan suivant')
  }
  // mouvement réduit : le carton seul, plus court
  const calm = cine.cinematicPlan({ panels: 3, calm: true })
  assert.deepEqual(calm.shots.map((shot) => shot.id), ['name', 'out'])
  assert.ok(calm.total < cine.CINEMATIC_TOTAL_MS)
  for (const cue of calm.cues) assert.ok(sfx.SFX_NAMES.includes(cue.sfx))

  // chaque boss à paliers : une scène par phase qui s'ouvre, avec ses trois planches sur le disque
  let scenes = 0
  for (const template of Object.values(data.ENEMY_TEMPLATES)) {
    const pattern = template.pattern
    if (!pattern?.gates) continue
    assert.equal(pattern.cinematics?.length, pattern.phases.length, `${template.id} : une entrée par phase`)
    assert.equal(pattern.cinematics[0], null, 'pas de scène pour la première phase')
    pattern.cinematics.slice(1).forEach((scene, index) => {
      scenes += 1
      const label = `${template.id}, phase ${index + 2}`
      for (const part of ['wounded', 'closeUp', 'roar']) {
        const art = scene[part]
        assert.match(art.src, /^\/assets\/sprites\/[a-z0-9/-]+\.png$/, `${label} : ${part}`)
        assert.ok(existsSync(`.${art.src}`), `${label} : ${art.src} est sur le disque`)
        assert.ok(art.w > 0 && art.h > 0, `${label} : ${part} a une taille`)
      }
      assert.ok(scene.wounded.ground > 0 && scene.wounded.ground <= scene.wounded.h && scene.roar.ground > 0 && scene.roar.ground <= scene.roar.h, `${label} : la ligne du sol`)
      assert.ok(scene.closeUp.eyes > 0 && scene.closeUp.eyes < scene.closeUp.h, `${label} : la ligne des yeux`)
      assert.ok([1, 3].includes(scene.panels), `${label} : une tête ou trois`)
    })
  }
  assert.equal(scenes, 2, 'Cerbère : deux scènes')
})

test('la scène de mort d’un boss : son plan, ses bruitages, ses images', async () => {
  const { data } = game
  const { existsSync } = await import('node:fs')
  const cine = await game.load('/src/ui/fx/bossCinematic.js')
  const sfx = await game.load('/src/ui/audio/sfx.js')

  for (const panels of [1, 3]) {
    const plan = cine.cinematicPlan({ kind: 'death', panels })
    assert.deepEqual(plan.shots.map((shot) => shot.id), ['blow', 'dusk', 'drop', 'rest', 'out'], 'quatre plans, puis le fondu')
    assert.equal(plan.shots[0].at, 0)
    plan.shots.slice(1).forEach((shot, index) => assert.ok(shot.at >= plan.shots[index].at + 600, `${shot.id} : chaque plan dure`))
    assert.equal(plan.total, cine.DEATH_TOTAL_MS)
    assert.ok(plan.total > plan.shots.at(-1).at + 300 && plan.total <= 12000, 'une scène, pas un film')
    for (const cue of plan.cues) {
      assert.ok(sfx.SFX_NAMES.includes(cue.sfx), `le bruitage « ${cue.sfx} » existe`)
      assert.ok(cue.at >= 0 && cue.at < plan.shots.at(-1).at, `« ${cue.sfx} » sonne pendant la scène`)
    }
    // une plainte par regard qui s'éteint, pendant le gros plan ; tous éteints avant la chute
    const dusk = plan.shots.find((shot) => shot.id === 'dusk').at
    const drop = plan.shots.find((shot) => shot.id === 'drop').at
    const whimpers = plan.cues.filter((cue) => cue.sfx === 'cine-whimper')
    assert.equal(whimpers.length, panels)
    for (const whimper of whimpers) assert.ok(whimper.at > dusk && whimper.at < drop)
    const eyes = cine.closeUpTimings(panels, 'death')
    assert.equal(eyes.length, panels)
    for (const eye of eyes) assert.ok(dusk + eye.delay + eye.duration <= drop - 200, 'chaque regard est éteint avant le plan suivant')
    // les regards ne s'éteignent pas au même rythme qu'ils se sont allumés
    assert.notDeepEqual(eyes, cine.closeUpTimings(panels, 'phase'))
  }
  const calm = cine.cinematicPlan({ kind: 'death', panels: 3, calm: true })
  assert.deepEqual(calm.shots.map((shot) => shot.id), ['rest', 'out'])
  assert.ok(calm.total < cine.DEATH_TOTAL_MS)

  const scene = data.ENEMY_TEMPLATES.boss_cerberus.pattern.deathScene
  for (const part of ['stand', 'closeUp', 'fall']) {
    const art = scene[part]
    assert.match(art.src, /^\/assets\/sprites\/cerberus\/[a-z0-9-]+\.png$/, part)
    assert.ok(existsSync(`.${art.src}`), `${art.src} est sur le disque`)
    assert.ok(art.w > 0 && art.h > 0)
  }
  assert.ok(scene.stand.ground > 0 && scene.fall.ground > 0 && scene.closeUp.eyes > 0)
})
