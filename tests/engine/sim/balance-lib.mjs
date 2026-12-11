/**
 * Joueur automatique « appliqué » et mesures du simulateur d'équilibrage (voir balance.mjs).
 *
 *   const { fights } = playCampaign({ engine, data, classId: 'mage', seed: 1, profile: PROFILES.normal })
 *   const chiffres = summarize(fights.filter((fight) => !fight.boss), 4)
 *
 * Il joue la campagne carte après carte : coffres, récoltes, meilleur équipement, améliorations,
 * passifs, puis chaque monstre et le boss, en repartant de tous ses points de vie et de mana à
 * chaque combat. Un « tour » est un tour du joueur : ceux du monstre ne comptent pas, une action
 * bonus de rapidité non plus.
 */
import { installDeterminism } from '../lib/seed.mjs'

const PID = 'p1'
const DUMMY_HP = 10_000_000
const DUMMY_TURNS = 5

export const PROFILES = {
  normal: { id: 'normal', label: 'normal', offense: 1, toughness: 0.7, minUpgradeRate: 0.75, farm: 0, secrets: false },
  optimise: { id: 'optimise', label: 'optimisé', offense: 1, toughness: 0.25, minUpgradeRate: 0.4, farm: 2, secrets: true },
}

/* ── Joueur automatique ──────────────────────────────────────────────────────────────────── */

const OFFENSE_WEIGHTS = {
  damagePercent: 1,
  attackPercent: 1,
  critChanceFlat: 0.5,
  critDamageFlat: 0.18,
  highHpDamagePercent: 0.7,
  highManaDamagePercent: 0.7,
  lowHpDamagePercent: 0.2,
  dotPercent: 0.3,
  bossDamagePercent: 0.1,
  speedPercent: 0.3,
  apFlat: 0.17,
  manaCostReductionPercent: 0.15,
  cooldownReductionPercent: 0.3,
  manaRegenFlat: 0.004,
}
const TOUGHNESS_WEIGHTS = {
  maxHpPercent: 1,
  defensePercent: 0.5,
  damageReductionPercent: 1.5,
  dodgeChanceFlat: 1,
  parryChanceFlat: 0.5,
  lifeStealPercent: 0.5,
  lifeRegenFlat: 0.01,
  healingDonePercent: 0.2,
  healingTakenPercent: 0.2,
  statusResistFlat: 0.2,
  maxManaPercent: 0.1,
}

function createPlayer({ engine, data, run, profile, classId, options = {}, where = { mapIndex: 0 } }) {
  const me = engine.playerOf(run, PID)
  const playerClass = data.CLASS_DEFINITIONS.find((entry) => entry.id === classId)
  const attackSkills = playerClass.skills.filter((skill) => ['damage', 'control', 'execute', 'dot', 'lifesteal', 'heal_and_damage', 'debuff'].includes(skill.effect))
  const magicShare = attackSkills.filter((skill) => skill.isMagic).length / Math.max(1, attackSkills.length)
  const call = (name, ...args) => engine[name](run, PID, ...args)

  /** Ce que vaut le personnage, pour comparer deux équipements. */
  function powerIndex() {
    const stats = call('derivedStats')
    const offense = stats.attack * (1 + stats.damagePercent + stats.magicDamagePercent * magicShare) * (1 + stats.critChance * stats.critDamage)
    const toughness = (stats.maxHp * (1 + (stats.defense * 5) / 100)) / (1 - stats.damageReductionPercent) / (1 - stats.dodgeChance * 0.8)
    return offense ** profile.offense * toughness ** profile.toughness
  }

  function passiveScore(passive) {
    let offense = 0
    let toughness = 0
    for (const [stat, value] of Object.entries(passive.bonuses ?? {})) {
      if (stat === 'spellPowerPercent' || stat === 'magicDamagePercent') offense += value * magicShare
      else if (stat in OFFENSE_WEIGHTS) offense += value * OFFENSE_WEIGHTS[stat]
      else if (stat in TOUGHNESS_WEIGHTS) toughness += value * TOUGHNESS_WEIGHTS[stat]
    }
    return offense * profile.offense + toughness * profile.toughness + 0.0001
  }

  function spendPassives() {
    while (me.passivePoints > 0) {
      const open = playerClass.passives.filter((passive) => !me.unlockedPassives.includes(passive.id) && (!passive.requires || me.unlockedPassives.includes(passive.requires)))
      if (!open.length) return
      open.sort((a, b) => passiveScore(b) - passiveScore(a))
      if (!call('unlockPassive', open[0].id).ok) return
    }
  }

  function equipBest() {
    for (const slot of ['weapon', 'armor', 'trinket']) {
      let best = me.equipment[slot]?.id ?? null
      let bestScore = best ? powerIndex() : -1
      const candidates = me.inventory.filter((item) => item.kind === 'equipment' && item.slot === slot).map((item) => item.id)
      for (const id of candidates) {
        if (!call('equipItem', id).ok) continue
        const score = powerIndex()
        if (score > bestScore) {
          best = id
          bestScore = score
        }
      }
      if (best && me.equipment[slot]?.id !== best) call('equipItem', best)
    }
  }

  function sellSpareGear() {
    for (const item of me.inventory.filter((entry) => entry.kind === 'equipment')) call('sellItem', item.id)
  }

  function upgradeGear() {
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const wanted = Object.values(me.equipment)
        .filter(Boolean)
        .map((item) => ({ item, info: call('upgradeCostInfo', item.id) }))
        .filter(({ info }) => info?.canAfford && info.successRate >= profile.minUpgradeRate)
        .sort((a, b) => a.info.goldCost - b.info.goldCost)[0]
      if (!wanted) return
      call('upgradeItem', wanted.item.id, false)
    }
  }

  /** La faucille se fabrique dès qu'on a de quoi : sans elle, les herbes cueillies à la main donnent moitié moins de rare. */
  function craftTools() {
    if ((me.tools?.sickle ?? 0) > 0 || !call('toolUpgradeOf', 'sickle')?.enough) return
    // (le joueur automatique ne joue pas ses passages au campement : on fait comme s'il y était)
    const phase = me.phase
    me.phase = 'hub'
    call('upgradeTool', 'sickle')
    me.phase = phase
  }

  /* ── « Fabrique » : le joueur automatique monte sa forge, ses outils, et forge son équipement ── */

  const RARITY_RANK = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic', 'unique']
  const rankOf = (rarity) => Math.max(0, RARITY_RANK.indexOf(rarity))
  /** Ce qu'il a fait, et sur quelle carte (rang) : pièces forgées, niveaux de la forge, rangs des outils. */
  const works = { forged: [], forge: {}, tools: {} }
  /** (le joueur automatique ne joue pas ses allers-retours au campement : on fait comme s'il y était) */
  const atCamp = (work) => {
    const phase = me.phase
    me.phase = 'hub'
    try {
      return work()
    } finally {
      me.phase = phase
    }
  }
  const upgradeToolTo = (toolId, top) => {
    for (let guard = 0; guard < 4 && (me.tools?.[toolId] ?? 0) < top; guard += 1) {
      if (!call('upgradeTool', toolId).ok) return
      works.tools[`${toolId}${me.tools[toolId]}`] ??= where.mapIndex
    }
  }

  /**
   * Un passage au campement d'un joueur qui veut forger : la pioche suit (elle ouvre gemmes, cristal
   * et ossements), puis la forge monte — au niveau 2 dès que possible, au niveau 3 une fois les
   * pièces rares faites —, puis il forge, palier le plus haut d'abord, la première pièce de chaque
   * palier quoi qu'il porte et les suivantes quand elles valent mieux que ce qu'il a ; la faucille
   * (pour la soie du bout du jeu) passe après. Il vend ses gemmes en trop.
   */
  function workAtCamp() {
    atCamp(() => {
      upgradeToolTo('sickle', 1)
      upgradeToolTo('pickaxe', 3)
      const forgeLevel = () => engine.buildingLevelOf(run, 'forge')
      const tierDone = (rarity) => works.forged.some((piece) => piece.rarity === rarity)
      if (forgeLevel() >= 1 && (forgeLevel() < 2 || tierDone('rare'))) {
        const before = forgeLevel()
        call('contributeToBuilding', 'forge')
        if (forgeLevel() > before) works.forge[forgeLevel()] ??= where.mapIndex
      }
      upgradeToolTo('pickaxe', 3)
      const recipes = engine.recipesFor(classId).filter((recipe) => recipe.result.kind === 'equipment')
      for (const rarity of ['legendary', 'epic', 'rare', 'uncommon']) {
        for (const slot of ['weapon', 'armor', 'trinket']) {
          const recipe = recipes.find((entry) => entry.rarity === rarity && entry.result.slot === slot)
          if (!recipe || call('recipeLockOf', recipe.id) || !call('canCraft', recipe.id)) continue
          // (jamais deux fois la même pièce : si la première n'a pas été portée, la suivante ne le serait pas non plus)
          if (works.forged.some((piece) => piece.rarity === rarity && piece.slot === slot)) continue
          if (tierDone(rarity) && rankOf(me.equipment[slot]?.rarity) >= rankOf(rarity)) continue
          // (le jeu de la forge : « bonne » facture quand on rate, « parfaite » quand on réussit ses trois frappes)
          const made = call('craftItem', recipe.id, { quality: options.fabrique === 'parfait' ? 'perfect' : 'good' })
          if (made.ok) works.forged.push({ mapIndex: where.mapIndex, rarity, slot, id: made.item.id })
        }
      }
      upgradeToolTo('sickle', 4)
      const spare = (me.materials.gem ?? 0) - 3
      if (spare > 0) call('sellMaterial', 'gem', spare)
    })
  }

  function prepare() {
    me.pendingLootModal = null
    me.levelUpModal = null
    spendPassives()
    equipBest()
    if (options.fabrique) {
      workAtCamp()
      equipBest()
      // (ce qui vient d'être forgé est-il porté ? sinon c'est que le butin valait mieux)
      for (const piece of works.forged) piece.worn ??= Object.values(me.equipment).some((item) => item?.id === piece.id)
    }
    sellSpareGear()
    craftTools()
    upgradeGear()
  }

  /* ── En combat ── */

  const manaCostOf = (skill, stats) => Math.max(0, Math.floor((skill.manaCost ?? 0) * (1 - stats.manaCostReductionPercent)))

  /** Ce qu'un sort vaut en dégâts, en « attaques normales » (une attaque normale vaut 1). */
  function skillValue(skill, context) {
    const { stats, battle } = context
    const power = Math.max(skill.power ?? 1, skill.apCost / stats.normalAttackCost)
    const magic = skill.isMagic ? 1 + stats.magicDamagePercent : 1
    switch (skill.effect) {
      case 'damage':
      case 'control':
      case 'lifesteal':
      case 'heal_and_damage':
        return (skill.power ?? 1) > 0 ? power * magic : 0
      case 'debuff':
        return (skill.power ?? 0) > 0 ? power * magic + 0.3 : 0.3
      case 'execute':
        return power * (battle.enemyHp / battle.enemyStats.maxHp <= 0.35 ? 1 + (skill.executeBonus ?? 0.5) : 1)
      case 'dot': {
        const impact = (skill.impactPower ?? 0) > 0 ? Math.max(skill.impactPower, power * 0.45) : 0
        const running = battle.enemyEffects.find((effect) => effect.type === 'dot' && effect.kind === (skill.dotKind ?? 'corruption'))
        // le poison ignore l'armure : il vaut plus que son chiffre ; le relancer ne fait que le prolonger
        const ticks = running && running.turns > 1 ? 0 : Math.min(skill.dotTurns ?? 3, 3)
        return impact * magic + power * 0.7 * (1 + stats.dotPercent) * ticks * 1.3
      }
      default:
        return 0
    }
  }

  /** Meilleure suite d'actions pour les PA du tour ; renvoie la première. */
  function bestAction(context) {
    const { stats, battle } = context
    const skills = call('unlockedSkills').filter((skill) => (battle.playerCooldowns[skill.id] ?? 0) <= 0)
    let best = { value: 0, first: null }
    const explore = (ap, mana, used, value, first) => {
      if (value > best.value) best = { value, first }
      if (ap >= stats.normalAttackCost) explore(ap - stats.normalAttackCost, mana, used, value + 1, first ?? { type: 'attack' })
      for (const skill of skills) {
        if (used.has(skill.id) || ap < skill.apCost) continue
        const cost = manaCostOf(skill, stats)
        if (mana < cost) continue
        const worth = skillValue(skill, context)
        if (worth <= 0) continue
        const cooldown = Math.floor((skill.cooldown ?? 0) * (1 - stats.cooldownReductionPercent))
        const nextUsed = cooldown > 0 || skill.effect === 'dot' ? new Set(used).add(skill.id) : used
        explore(ap - skill.apCost, mana - cost, nextUsed, value + worth, first ?? { type: 'skill', id: skill.id })
      }
    }
    explore(battle.playerAp, me.mana, new Set(), 0, null)
    return best.first
  }

  /** Une action du joueur. Renvoie false quand il n'y a plus rien à faire : il faut finir le tour. */
  function act() {
    const battle = engine.combatOf(run, PID)
    const stats = call('derivedStats')
    const context = { stats, battle }
    // la Purification (guérisseur) : quand les maux à venir pèsent lourd, ou qu'une altération le paralyse
    const cleanse = call('unlockedSkills').find(
      (skill) => skill.effect === 'cleanse' && (battle.playerCooldowns[skill.id] ?? 0) <= 0 && battle.playerAp >= skill.apCost && me.mana >= manaCostOf(skill, stats),
    )
    if (cleanse) {
      const pending = battle.playerEffects.filter((effect) => effect.type === 'dot').reduce((sum, effect) => sum + effect.value * Math.max(1, effect.turns ?? 1), 0)
      const crippled = battle.playerEffects.some((effect) => effect.type === 'debuff' && ['stun', 'sleep', 'fear'].includes(effect.stat) && (effect.turns ?? 0) > 0)
      if ((pending >= stats.maxHp * 0.15 || crippled) && call('playerUseSkill', cleanse.id).ok) return true
    }
    if (me.hp / stats.maxHp < 0.35) {
      const heal = call('unlockedSkills').find(
        (skill) => skill.effect === 'heal' && (battle.playerCooldowns[skill.id] ?? 0) <= 0 && battle.playerAp >= skill.apCost && me.mana >= manaCostOf(skill, stats),
      )
      if (heal && call('playerUseSkill', heal.id).ok) return true
      const potion = me.inventory.find((item) => item.kind === 'consumable' && ['heal_50', 'heal_80', 'heal_45_mana_35'].includes(item.effect))
      if (potion && call('useConsumable', potion.id).ok) return true
    }
    const action = bestAction(context)
    if (!action) return false
    const result = action.type === 'attack' ? call('playerNormalAttack') : call('playerUseSkill', action.id)
    return Boolean(result?.ok)
  }

  return { me, call, prepare, act, powerIndex, works }
}

/* ── Une campagne ────────────────────────────────────────────────────────────────────────── */

function planFactor(plan, key, index) {
  const list = plan?.[key]
  if (!list) return 1
  return list[Math.min(index, list.length - 1)] ?? 1
}

export function playCampaign({ engine, data, classId, seed, profile, options = {} }) {
  const restore = installDeterminism(seed)
  const fights = []
  try {
    const run = engine.createRun({ name: 'Essai', classId, difficulty: options.difficulte ?? 'normal' })
    /** La carte (rang) où en est la campagne : ce que le joueur fabrique est daté par elle. */
    const where = { mapIndex: 0 }
    const player = createPlayer({ engine, data, run, profile, classId, options, where })
    const { me, call } = player

    /*
     * Avant un combat. Par défaut le héros repart de tous ses points de vie et de mana : on mesure la
     * durée d'un combat, pas l'usure. Avec « ressources gardées », rien ne remonte tout seul, comme
     * en jeu : il boit ses potions quand il est entamé, et quand il est trop blessé pour repartir
     * (moins de la moitié de sa vie, ou moins de 90 % devant un boss) il va se faire soigner : un « repos ».
     */
    const recover = (enemy) => {
      if (options.ressources !== 'garde') {
        call('syncVitals', true)
        return { rested: false, potions: 0 }
      }
      call('syncVitals')
      let potions = 0
      const drink = (effects, needed) => {
        for (let guard = 0; guard < 30 && needed(call('derivedStats')); guard += 1) {
          const item = me.inventory.find((entry) => entry.kind === 'consumable' && effects.includes(entry.effect))
          if (!item || !call('useConsumable', item.id).ok) break
          potions += 1
        }
      }
      const floor = enemy.isBoss ? 0.9 : 0.5
      drink(['heal_50', 'heal_80', 'heal_45_mana_35'], (stats) => me.hp < stats.maxHp * Math.max(floor, 0.7))
      drink(['mana_60', 'heal_45_mana_35'], (stats) => me.mana < stats.maxMana * 0.4)
      const rested = me.hp < call('derivedStats').maxHp * floor
      if (rested) call('syncVitals', true)
      return { rested, potions }
    }

    /*
     * Les attaques à réflexes (Cerbère) : le joueur automatique y répond avec l'adresse `reflexes`
     * (0 : il rate tout, 1 : il réussit tout). Au bon moment : parfait avec la chance adresse², amorti
     * sinon avec la chance adresse ; pluie de météores : chaque flèche réussie avec la chance adresse.
     */
    const answerReflexes = () => {
      const qte = engine.openQte?.(run, PID)
      if (!qte || qte.done || qte.answers[PID] !== undefined) return false
      const skill = options.reflexes ?? 0
      if (qte.kind === 'arrows') {
        call('answerQte', qte.seq, qte.arrows.filter(() => Math.random() < skill).length)
      } else {
        const roll = Math.random()
        call('answerQte', qte.seq, roll < skill * skill ? 'perfect' : roll < skill ? 'good' : 'miss')
      }
      return true
    }

    /**
     * Le siège d'un autel sur la carte `zoneId` : trois vagues enchaînées puis le meneur, dans le même
     * combat. Le héros s'y présente comme devant un boss (soigné s'il est trop entamé).
     */
    const siege = (zoneId, mapIndex) => {
      const state = run.world.maps[zoneId]
      const before = recover({ isBoss: true })
      me.pendingLootModal = null
      me.levelUpModal = null
      me.position = { ...state.start }
      const npc = { id: `sim_altar_${mapIndex}`, name: 'Autel assiégé', role: 'defense_altar', x: me.position.x, y: me.position.y }
      state.npcs.push(npc)
      state.event = { kind: 'altar', status: 'active', npcId: npc.id, wave: 0, waves: engine.EVENT_RULES.altarWaves, templates: (data.MAPS[zoneId].enemies ?? []).map((spawn) => spawn.templateId) }
      const stats = call('derivedStats')
      const deathsBefore = me.deaths
      const hpStart = me.hp
      const potionsStart = me.inventory.filter((item) => item.kind === 'consumable').reduce((sum, item) => sum + (item.quantity ?? 1), 0)
      const record = { mapIndex, siege: true, boss: false, secret: false, templateId: 'siege', level: me.level, playerMaxHp: stats.maxHp, turns: 0, enemyTurns: 0, won: false, wave: 0, hpLost: 0, lowestHp: 1, rested: before.rested, potions: 0, cumulative: [], modifiers: [], phase: 0 }
      if (!call('defendAltar', npc.id).ok) return null
      let turnOpen = false
      let lowest = me.hp
      for (let guard = 0; guard < 6000; guard += 1) {
        const battle = engine.combatOf(run, PID)
        if (!battle) break
        record.wave = Math.max(record.wave, battle.siege?.wave ?? 0)
        if (battle.actor === 'enemy') {
          turnOpen = false
          record.enemyTurns += 1
          call('runEnemyTurn')
          lowest = Math.min(lowest, me.hp)
          continue
        }
        if (!turnOpen) {
          turnOpen = true
          record.turns += 1
        }
        if (!player.act()) call('endPlayerTurn')
        lowest = Math.min(lowest, me.hp)
      }
      record.won = state.event.status === 'done'
      const died = me.deaths > deathsBefore
      record.hpLost = died ? 1 : Math.max(0, (hpStart - me.hp) / stats.maxHp)
      record.lowestHp = died ? 0 : Math.max(0, lowest / stats.maxHp)
      record.potions = potionsStart - me.inventory.filter((item) => item.kind === 'consumable').reduce((sum, item) => sum + (item.quantity ?? 1), 0)
      fights.push(record)
      if (options.immortel && run.gameOver && !run.victory) {
        run.gameOver = false
        run.hardcoreDeath = false
      }
      // l'autel s'efface : la campagne continue comme s'il n'avait pas été là
      state.event = null
      state.npcs = state.npcs.filter((entry) => entry !== npc)
      state.enemies = state.enemies.filter((enemy) => !enemy.wave)
      if (me.mapId !== zoneId) call('navigateToMap', zoneId)
      me.position = { ...state.start }
      me.pendingLootModal = null
      call('syncVitals', true)
      player.prepare()
      return record
    }

    const fight = (enemy, mapIndex, secret = false, recorded = true) => {
      const before = recover(enemy)
      me.pendingLootModal = null
      me.levelUpModal = null
      const template = data.ENEMY_TEMPLATES[enemy.templateId]
      const deathsBefore = me.deaths
      call('startCombat', enemy)
      let battle = engine.combatOf(run, PID)
      if (!battle) return null

      // multiplicateurs à l'essai
      const kind = enemy.isBoss ? 'boss' : 'basic'
      const hpFactor = planFactor(options.plan, `${kind}Hp`, mapIndex)
      const attackFactor = planFactor(options.plan, `${kind}Attack`, mapIndex)
      if (hpFactor !== 1 || attackFactor !== 1) {
        const ratio = battle.enemyHp / battle.enemyStats.maxHp
        battle.enemyStats = { ...battle.enemyStats, maxHp: Math.floor(battle.enemyStats.maxHp * hpFactor), attack: Math.floor(battle.enemyStats.attack * attackFactor) }
        battle.enemyHp = Math.max(1, Math.floor(battle.enemyStats.maxHp * ratio))
      }
      const enemyMaxHp = battle.enemyStats.maxHp
      const dummy = options.mannequin && !enemy.isBoss && recorded
      if (dummy) {
        battle.enemyStats = { ...battle.enemyStats, maxHp: DUMMY_HP }
        battle.enemyHp = DUMMY_HP
      }

      const stats = call('derivedStats')
      const record = {
        mapIndex,
        secret,
        modifiers: [...(run.world.maps[me.mapId]?.modifiers ?? [])],
        elite: Boolean(enemy.elite),
        asleep: Boolean(enemy.asleep),
        templateId: enemy.templateId,
        boss: Boolean(enemy.isBoss),
        level: me.level,
        enemyHp: enemyMaxHp,
        enemyAttack: battle.enemyStats.attack,
        playerMaxHp: stats.maxHp,
        playerAttack: stats.attack,
        turns: 0,
        enemyTurns: 0,
        // points de vie que les tours des ennemis ont enlevés au héros, au total (soins non déduits)
        taken: 0,
        // part des points de vie du monstre qui lui reste à la fin (0 : vaincu)
        enemyLeft: 1,
        won: false,
        hpLost: 0,
        manaSpent: 0,
        lowestHp: 1,
        cumulative: [],
        rested: before.rested,
        potions: before.potions,
        manaAtStart: stats.maxMana ? me.mana / stats.maxMana : 1,
        // la phase la plus avancée qu'a atteinte un boss à paliers (Cerbère) : 0, 1 ou 2
        phase: battle.patternPhase ?? 0,
      }
      const manaStart = me.mana
      const hpStart = me.hp
      let turnOpen = false
      let lowest = me.hp
      for (let guard = 0; guard < 4000; guard += 1) {
        battle = engine.combatOf(run, PID)
        if (!battle) break
        record.enemyLeft = battle.enemyHp / battle.enemyStats.maxHp
        record.phase = Math.max(record.phase, battle.patternPhase ?? 0)
        if (battle.actor === 'enemy') {
          turnOpen = false
          record.enemyTurns += 1
          if (answerReflexes()) record.reflexes = (record.reflexes ?? 0) + 1
          const hpBefore = me.hp
          call('runEnemyTurn')
          // ce que le tour des ennemis a coûté (ses coups, puis les maux au début du tour du héros)
          record.taken += Math.max(0, hpBefore - me.hp)
          lowest = Math.min(lowest, me.hp)
          continue
        }
        if (!turnOpen) {
          turnOpen = true
          record.turns += 1
          if (dummy) {
            record.cumulative.push(DUMMY_HP - battle.enemyHp)
            if (record.turns > DUMMY_TURNS) {
              // fin de la mesure : le monstre retrouve des points de vie normaux, presque à terre
              battle.enemyStats = { ...battle.enemyStats, maxHp: enemyMaxHp }
              battle.enemyHp = 1
            }
          }
        }
        if (!player.act()) call('endPlayerTurn')
        lowest = Math.min(lowest, me.hp)
      }
      record.won = !enemy.alive
      if (record.won) record.enemyLeft = 0
      // (pour comprendre un combat : `journal: 'gabarit'` garde ce qu'en dit le journal du héros)
      if (options.journal === enemy.templateId) record.journal = me.eventLog.slice(0, 110).reverse()
      const died = me.deaths > deathsBefore
      record.hpLost = died ? 1 : Math.max(0, (hpStart - me.hp) / stats.maxHp)
      record.lowestHp = died ? 0 : Math.max(0, lowest / stats.maxHp)
      record.manaSpent = stats.maxMana ? Math.max(0, (manaStart - me.mana) / stats.maxMana) : 0
      if (dummy) record.turns = null
      if (recorded) fights.push(record)
      if (options.immortel && run.gameOver && !run.victory) {
        // hardcore : la mort arrête la campagne ; pour mesurer les cartes suivantes, on la laisse continuer
        run.gameOver = false
        run.hardcoreDeath = false
      }

      if (enemy.alive) {
        // défaite : le monstre est achevé hors mesure, pour que la campagne continue
        for (let retry = 0; retry < 4 && enemy.alive; retry += 1) {
          enemy.currentHp = 1
          call('syncVitals', true)
          call('startCombat', enemy)
          const again = engine.combatOf(run, PID)
          if (again) again.enemyHp = 1
          for (let guard = 0; guard < 400 && engine.combatOf(run, PID); guard += 1) {
            if (engine.combatOf(run, PID).actor === 'enemy') call('runEnemyTurn')
            else if (!player.act()) call('endPlayerTurn')
          }
        }
        if (enemy.alive) {
          enemy.alive = false
          call('claimChallengeReward', 0, template.xpReward ?? 0)
        }
      }
      player.prepare()
      return record
    }

    /** Fouille une zone : coffres, récoltes, puis tous les monstres et le boss. */
    const clearZone = (zoneId, mapIndex, secret) => {
      const state = run.world.maps[zoneId]
      if (!state) return
      const backHere = () => {
        if (me.mapId === zoneId) return
        // un coffre béni a aspiré le héros dans une salle secrète : il la fouille et revient
        clearZone(me.mapId, mapIndex, true)
        call('navigateToMap', 'return')
        if (me.mapId !== zoneId) call('navigateToMap', zoneId)
      }
      player.prepare()
      // « monstres d'abord » : le joueur croise les monstres avant d'avoir trouvé les coffres de la carte
      if (options.ordre === 'monstres') {
        for (const enemy of state.enemies.filter((entry) => entry.alive && !entry.isBoss)) fight(enemy, mapIndex, secret)
      }
      // (le simulateur ne dégage pas les obstacles : ce qu'ils cachent — coffres des zones et des recoins,
      // bourses, coffres enfouis, filons scellés — est du butin en plus, qu'il ne compte pas ; il mesure
      // le parcours de celui qui va droit au but)
      const hidden = (entry) => Boolean(entry.zone) || /^chest_(zone|nook|buried)/.test(entry.id ?? '') || Boolean(data.OBSTACLE_WORKS[entry.type])
      for (let pass = 0; pass <= (secret ? 0 : profile.farm); pass += 1) {
        for (const chest of state.chests) {
          if (hidden(chest)) continue
          if (pass === 0 && chest.opened) continue
          chest.opened = false
          me.position = { x: chest.x, y: chest.y }
          call('openNearbyChest', chest)
          me.pendingLootModal = null
          backHere()
        }
        player.prepare()
      }
      for (const resource of state.resources) {
        if (hidden(resource)) continue
        me.position = { x: resource.x, y: resource.y }
        call('harvestNearbyAllCharges', resource)
      }
      me.position = { ...state.start }
      player.prepare()
      for (const enemy of state.enemies.filter((entry) => entry.alive && !entry.isBoss)) fight(enemy, mapIndex, secret)
      // un autel assiégé, si on le demande (`autels: [cartes]`) : après les monstres, avant le boss
      if (!secret && options.autels?.includes(mapIndex)) siege(zoneId, mapIndex)
      for (const enemy of state.enemies.filter((entry) => entry.alive && entry.isBoss)) fight(enemy, mapIndex, secret)
      // les artisans du campement croisés ici : la cage s'ouvre (le geôlier est tombé avec les autres),
      // l'artificier reçoit son salpêtre si on en a assez — comme le ferait un joueur qui nettoie l'étage
      for (const npc of state.npcs.filter((entry) => entry.artisan)) {
        me.position = { x: npc.x, y: npc.y }
        call(npc.role === 'prisoner' ? 'freePrisoner' : 'helpArtisan', npc.id)
      }
      me.position = { ...state.start }
    }

    for (let mapIndex = 0; mapIndex < data.MAP_ORDER.length; mapIndex += 1) {
      const mapId = data.MAP_ORDER[mapIndex]
      where.mapIndex = mapIndex
      if (mapIndex > 0) call('navigateToMap', mapId)
      // étages sans modificateur, sauf si on les demande (`modificateurs: true`, ou une liste à imposer)
      if (Array.isArray(options.modificateurs)) run.world.maps[mapId].modifiers = mapIndex > 0 ? [...options.modificateurs] : []
      else if (!options.modificateurs) run.world.maps[mapId].modifiers = []
      // … et sans événement (élite, dormeurs), sauf si on les demande (`evenements: true`)
      if (!options.evenements) {
        const floor = run.world.maps[mapId]
        // (la cage d'un artisan du campement reste : ce n'est pas un événement tiré au hasard)
        if (!floor.event?.artisan) floor.event = null
        floor.enemies = floor.enemies.filter((enemy) => !enemy.elite)
        for (const enemy of floor.enemies) delete enemy.asleep
        floor.npcs = floor.npcs.filter((npc) => npc.artisan || !['prisoner', 'ritual', 'defense_altar'].includes(npc.role))
      }
      if (options.niveau === 'carte') {
        const wanted = Number.parseInt(String(data.MAPS[mapId].levelRange ?? '1').split('-')[0], 10) || 1
        for (let guard = 0; guard < 80 && me.level < wanted; guard += 1) call('claimChallengeReward', 0, me.nextXp - me.xp)
      }
      const state = run.world.maps[mapId]
      if (profile.secrets && state.secretPortal) {
        // le donjon secret de la carte, comme après avoir résolu l'énigme qui l'ouvre
        const dungeonId = call('generateProceduralSecretDungeon')
        call('navigateToMap', dungeonId)
        if (me.mapId === dungeonId) {
          clearZone(dungeonId, mapIndex, true)
          call('navigateToMap', 'return')
        }
        if (me.mapId !== mapId) call('navigateToMap', mapId)
      }
      clearZone(mapId, mapIndex, false)
      if (run.gameOver) break
      if (options.enfers?.includes(mapIndex)) {
        // la Salle des Enfers, comme après avoir résolu l'énigme du Passeur depuis cette carte
        const hallId = call('generateHellHall')
        call('navigateToMap', hallId)
        if (me.mapId === hallId) {
          clearZone(hallId, mapIndex, true)
          call('navigateToMap', 'return')
        }
        if (me.mapId !== mapId) call('navigateToMap', mapId)
      }
    }
    return { fights, level: me.level, deaths: me.deaths, works: player.works, materials: { ...me.materials }, tools: { ...me.tools } }
  } finally {
    restore()
  }
}

/* ── Chiffres ────────────────────────────────────────────────────────────────────────────── */

export function quantile(sorted, q) {
  if (!sorted.length) return NaN
  const position = (sorted.length - 1) * q
  const low = Math.floor(position)
  const high = Math.ceil(position)
  return sorted[low] + (sorted[high] - sorted[low]) * (position - low)
}

export const mean = (list) => (list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : NaN)
const sortedBy = (list, pick) => list.map(pick).filter((value) => value != null && !Number.isNaN(value)).sort((a, b) => a - b)

export function summarize(fights, target) {
  const turns = sortedBy(fights, (fight) => fight.turns)
  return {
    fights: fights.length,
    level: mean(fights.map((fight) => fight.level)),
    enemyHp: mean(fights.map((fight) => fight.enemyHp)),
    enemyAttack: mean(fights.map((fight) => fight.enemyAttack)),
    turnsP10: quantile(turns, 0.1),
    turnsMedian: quantile(turns, 0.5),
    turnsMean: mean(turns),
    turnsP90: quantile(turns, 0.9),
    underTarget: turns.length ? turns.filter((value) => value < target).length / turns.length : NaN,
    winRate: mean(fights.map((fight) => (fight.won ? 1 : 0))),
    hpLost: mean(fights.map((fight) => fight.hpLost)),
    hpLostP90: quantile(sortedBy(fights, (fight) => fight.hpLost), 0.9),
    manaSpent: mean(fights.map((fight) => fight.manaSpent)),
    // « ressources gardées » : part des combats précédés d'un repos, potions bues avant un combat, mana au départ
    rests: mean(fights.map((fight) => (fight.rested ? 1 : 0))),
    potions: mean(fights.map((fight) => fight.potions ?? 0)),
    manaAtStart: mean(fights.map((fight) => fight.manaAtStart ?? 1)),
    // dégâts cumulés avant le tour k (mode mannequin) : k = 2, 3, 4, 5
    cumulative: [1, 2, 3, 4].map((k) => {
      const values = sortedBy(fights, (fight) => fight.cumulative?.[k])
      return values.length ? { median: quantile(values, 0.5), p75: quantile(values, 0.75), p90: quantile(values, 0.9) } : null
    }),
  }
}

