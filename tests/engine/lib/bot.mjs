/**
 * Joueur automatique pour les tests du moteur.
 *
 * Il enchaîne des actions tirées au hasard (avec son propre générateur, à graine fixée)
 * à travers une « session » : l'objet qui lie un moteur, une partie et un personnage
 * (voir session.mjs). Il ne cherche pas à bien jouer mais à passer partout : déplacements,
 * combats, coffres, PNJ, artisanat, forge, quêtes, portails, campement, rechargement.
 * Pour aller loin sans stratégie, il triche ouvertement (or, matériaux, soins, téléportation).
 *
 *   const bot = createBot({ session, data, rng })
 *   const entry = bot.step()      // { action, result }
 */

const DIRS = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0],
]

export function createBot({ session: S, data, rng }) {
  const pick = (list) => (list.length ? list[Math.floor(rng() * list.length)] : null)
  const roll = (probability) => rng() < probability
  const int = (min, max) => min + Math.floor(rng() * (max - min + 1))

  const equipmentOf = (me) => [
    ...me.inventory.filter((item) => item.kind === 'equipment'),
    ...Object.values(me.equipment).filter(Boolean),
  ]

  /** Suite donnée à un portail, comme le fait l'interface (campement, niveau suivant, zone secrète). */
  function followPortal(result) {
    if (!result?.exitChoice) return result
    if (result.portalType === 'secret' && result.targetMapId) {
      return roll(0.5) ? S.call('enterHub', result.targetMapId) : S.call('navigateToMap', result.targetMapId)
    }
    return roll(0.5) ? S.call('enterHub', null) : S.call('startNextLevel')
  }

  function placeNear(entity) {
    const map = S.map()
    const tiles = S.mapState().tiles
    const around = DIRS.map(([dx, dy]) => ({ x: entity.x + dx, y: entity.y + dy })).filter((cell) =>
      data.mapIsWalkable(map, cell.x, cell.y, tiles),
    )
    S.setPos(roll(0.7) && around.length ? pick(around) : { x: entity.x, y: entity.y })
  }

  /* ── Combat ── */
  function combatStep() {
    const battle = S.combat()
    if (battle.actor === 'enemy') return ['runEnemyTurn', S.call('runEnemyTurn')]
    if (battle.actor === 'summon') return ['runSummonTurn', S.call('runSummonTurn')]
    const r = rng()
    const me = S.me()
    if (r < 0.42) {
      const skill = pick(S.call('unlockedSkills'))
      return ['playerUseSkill', skill ? S.call('playerUseSkill', skill.id) : null]
    }
    if (r < 0.68) return ['playerNormalAttack', S.call('playerNormalAttack')]
    if (r < 0.76) {
      const item = pick(me.inventory.filter((entry) => entry.kind === 'consumable'))
      return ['useConsumable', item ? S.call('useConsumable', item.id) : null]
    }
    if (r < 0.8) return ['fleeCombat', [S.call('getFleeChance'), S.call('fleeCombat')]]
    if (r < 0.82) return ['playerMoveCombat', S.call('playerMoveCombat', 'up')]
    if (r < 0.86) return ['cheat:heal', S.call('syncVitals', true)]
    if (r < 0.88) {
      me.hp = 1
      return ['cheat:nearDeath', null]
    }
    return ['endPlayerTurn', S.call('endPlayerTurn')]
  }

  /* ── Objets, artisanat, forge ── */
  function inventoryStep() {
    const me = S.me()
    const r = rng()
    if (r < 0.2) {
      const item = pick(me.inventory.filter((entry) => entry.kind === 'equipment'))
      return ['equipItem', item ? S.call('equipItem', item.id) : null]
    }
    if (r < 0.28) return ['unequipItem', S.call('unequipItem', pick(['weapon', 'armor', 'trinket']))]
    if (r < 0.4) {
      const item = pick(me.inventory.filter((entry) => entry.kind === 'consumable'))
      return ['useConsumable', item ? S.call('useConsumable', item.id) : null]
    }
    if (r < 0.48) {
      const item = pick(me.inventory)
      return ['sellItem', item ? [S.call('sellValueForItem', item), S.call('sellItem', item.id)] : null]
    }
    if (r < 0.56) {
      const item = pick(me.inventory.filter((entry) => entry.kind === 'equipment'))
      return ['recycleItem', item ? S.call('recycleItem', item.id) : null]
    }
    if (r < 0.68) {
      const recipe = pick(data.RECIPES)
      return [
        'craftItem',
        recipe
          ? [
              S.call('recipeMaterialRequirements', recipe.id),
              S.call('canCraft', recipe.id),
              S.call('craftItem', recipe.id, roll(0.5) ? { quality: pick(['normal', 'good', 'excellent', 'perfect']) } : {}),
            ]
          : null,
      ]
    }
    if (r < 0.78) {
      const item = pick(equipmentOf(me))
      return ['upgradeItem', item ? [S.call('upgradeCostInfo', item.id), S.call('upgradeItem', item.id, roll(0.3))] : null]
    }
    if (r < 0.84) {
      const item = pick(equipmentOf(me))
      return [
        'upgradeItemRarity',
        item ? [S.call('rarityUpgradeCostInfo', item.id), S.call('upgradeItemRarity', item.id)] : null,
      ]
    }
    if (r < 0.88) {
      const stone = S.call('buildSpiritStone', pick(data.RARITY_ORDER))
      me.inventory.push(stone)
      return ['cheat:spiritStone', [stone.rarity, S.call('identifyXpCostForStone', stone)]]
    }
    if (r < 0.92) {
      const stone = pick(me.inventory.filter((entry) => entry.kind === 'spirit_stone'))
      return ['identifySpiritStone', stone ? S.call('identifySpiritStone', stone.id) : null]
    }
    const item = pick(equipmentOf(me))
    if (!item) return ['socket', null]
    const atNpc = roll(0.5)
    const stone = pick(me.inventory.filter((entry) => entry.kind === 'spirit_stone'))
    const socketIndex = int(0, 2)
    const kind = rng()
    if (kind < 0.3) return ['addSocketToItem', S.call('addSocketToItem', item.id)]
    if (kind < 0.5) return ['socketInfoForItem', S.call('socketInfoForItem', item.id, { atNpc })]
    if (kind < 0.85) {
      return ['insertSpiritStone', stone ? S.call('insertSpiritStone', item.id, socketIndex, stone.id, { atNpc }) : null]
    }
    return ['removeSpiritStone', S.call('removeSpiritStone', item.id, socketIndex)]
  }

  function questStep() {
    const quest = pick(data.QUESTS)
    if (!quest) return ['quest', null]
    const r = rng()
    if (r < 0.35) return ['acceptQuest', S.call('acceptQuest', quest.id)]
    if (r < 0.7) return ['questProgress', [S.call('questProgress', quest.id), S.call('isQuestComplete', quest.id)]]
    return ['turnInQuest', S.call('turnInQuest', quest.id)]
  }

  function passiveStep() {
    const me = S.me()
    if (roll(0.08)) return ['resetPassiveTree', S.call('resetPassiveTree')]
    const playerClass = data.CLASS_DEFINITIONS.find((entry) => entry.id === me.classId)
    const passive = pick(playerClass?.passives ?? [])
    return ['unlockPassive', passive ? S.call('unlockPassive', passive.id) : null]
  }

  function cheatStep() {
    const me = S.me()
    const r = rng()
    if (r < 0.25) {
      me.gold += 800
      return ['cheat:gold', null]
    }
    if (r < 0.5) {
      for (const key of Object.keys(me.materials)) me.materials[key] += int(0, 6)
      return ['cheat:materials', null]
    }
    if (r < 0.75) return ['cheat:xp', S.call('claimChallengeReward', int(0, 50), int(200, 2500))]
    if (r < 0.9) return ['cheat:heal', S.call('syncVitals', true)]
    S.mapState().bossDefeated = true
    return ['cheat:bossDefeated', null]
  }

  function readStep() {
    const me = S.me()
    const map = S.map()
    const item = pick(me.inventory)
    return [
      'reads',
      [
        S.call('derivedStats'),
        S.call('progressSummary'),
        S.call('nextLevelInfo'),
        S.call('maxRarityForRun'),
        S.call('nearbyInteractions').map((entry) => entry.key),
        S.call('nearbyNpc')?.id ?? null,
        Boolean(S.call('nearbyResource')),
        Boolean(S.call('nearbyChest')),
        S.call('nearbyLever')?.id ?? null,
        S.call('isTileDiscovered', S.mapId(), int(0, map.width - 1), int(0, map.height - 1)),
        S.call('currentMap')?.id ?? null,
        item ? S.call('itemDisplayName', item) : null,
      ],
    ]
  }

  /* ── PNJ ── */
  function npcStep(npc) {
    const out = [npc.role]
    if (npc.role === 'gambler') {
      // une partie de 21 : coups au hasard jusqu'au bout, ou une table quittée en cours de route
      const stake = pick(S.call('twentyOneStakes', npc.id))
      const started = stake ? S.call('startTwentyOne', npc.id, stake) : null
      out.push(stake ?? null, started?.ok ?? null)
      for (let guard = 0; guard < 30 && started?.ok && rng() > 0.05; guard += 1) {
        const played = S.call('playTwentyOne', pick(['one', 'two', 'stand']))
        if (!played?.ok || played.game.turn === 'over') break
      }
      out.push(S.call('leaveTwentyOne'))
      return ['npc', out]
    }
    if (npc.artisan) {
      // un artisan du campement : en cage (on trouve parfois la clé), ou qui demande des matériaux (on en a parfois)
      const artisan = data.ARTISANS[npc.artisan]
      if (npc.role === 'prisoner') {
        const event = S.mapState().event
        if (event && roll(0.5)) event.key = true
        out.push(S.call('freePrisoner', npc.id)?.ok ?? null)
      } else {
        if (roll(0.5)) for (const [material, quantity] of Object.entries(artisan.wants ?? {})) S.me().materials[material] = (S.me().materials[material] ?? 0) + quantity
        out.push(S.call('helpArtisan', npc.id)?.ok ?? null)
      }
      out.push(S.call('artisanAtCamp', npc.artisan))
      return ['npc', out]
    }
    if (npc.role === 'runic_forge') {
      // la forge runique : on y tente ses recettes (éclat de boss, éclat de stabilité)
      out.push(S.call('atRunicForge'))
      for (const recipe of data.RECIPES.filter((entry) => entry.category === 'runic' || entry.runic)) {
        out.push(S.call('canCraft', recipe.id), S.call('craftItem', recipe.id)?.ok ?? null)
      }
      return ['npc', out]
    }
    const r = rng()
    if (r < 0.2) out.push(S.call('healAtNpc'))
    else if (r < 0.4) {
      const riddle = S.call('getNpcRiddle', npc.id)
      const option = pick(riddle?.options ?? [])
      out.push(riddle?.id ?? null, S.call('answerNpcRiddle', npc.id, option?.id ?? 'none'))
    } else if (r < 0.55) {
      const quest = pick(S.call('availableQuestsForNpc', npc.id))
      out.push(quest ? S.call('acceptQuest', quest.id) : null)
    } else if (r < 0.7) {
      const result = S.call('performChallengeRoll', npc.id)
      out.push(result)
      if (result?.ok && result.won) out.push(S.call('claimChallengeReward', result.gold, result.xp))
    } else if (r < 0.85) {
      const stock = S.call('getWanderingMerchantStock', npc.id)
      const item = pick(stock)
      out.push(stock.length, item ? S.call('buyWanderingItem', npc.id, item.id) : null)
    } else if (r < 0.93) out.push(S.call('activateLunarShrine'))
    else out.push(S.call('buyConsumable', pick(data.CONSUMABLES_SHOP)?.id))
    return ['npc', out]
  }

  /** Va se placer près d'une entité de la carte puis interagit avec elle. */
  function visitStep() {
    const map = S.map()
    const state = S.mapState()
    const kinds = []
    if (state.npcs.length) kinds.push('npc')
    if (state.chests.some((chest) => !chest.opened)) kinds.push('chest')
    if (state.resources.some((resource) => resource.charges > 0)) kinds.push('resource')
    const levers = [...(map.levers ?? []), ...(state.obstacleLevers ?? [])]
    if (levers.length) kinds.push('lever')
    if ((state.obstacles ?? []).length) kinds.push('obstacle')
    if (state.enemies.some((enemy) => enemy.alive)) kinds.push('enemy')
    const portals = [state.exit, state.secretPortal, state.backPortal, state.campPortal].filter(Boolean)
    if (portals.length) kinds.push('portal')
    const kind = pick(kinds)
    if (!kind) return ['visit', null]

    if (kind === 'npc') {
      const npc = pick(state.npcs)
      placeNear(npc)
      return npcStep(npc)
    }
    if (kind === 'chest') {
      const chest = pick(state.chests.filter((entry) => !entry.opened))
      placeNear(chest)
      return ['openNearbyChest', S.call('openNearbyChest', roll(0.5) ? chest : null)]
    }
    if (kind === 'resource') {
      const resource = pick(state.resources.filter((entry) => entry.charges > 0))
      placeNear(resource)
      const target = roll(0.5) ? resource : null
      // (se mettre à récolter — l'horloge fait le reste, s'il ne bouge pas —, lâcher, ou tout prendre d'une traite)
      if (roll(0.4)) return ['startHarvest', S.call('startHarvest', target)]
      if (roll(0.2)) return ['stopHarvest', [S.call('startHarvest', target), S.call('stopHarvest')]]
      return ['harvestNearbyAllCharges', S.call('harvestNearbyAllCharges', target)]
    }
    if (kind === 'lever') {
      const lever = pick(levers)
      placeNear(lever)
      return ['activateLever', S.call('activateLever', lever.id)]
    }
    if (kind === 'obstacle') {
      // un pont à bâtir, un brasero, une galerie obscure, une porte runique : il essaie ; un rocher : il s'y cogne
      const obstacle = pick(state.obstacles)
      placeNear(obstacle)
      if (roll(0.3)) {
        const me = S.me()
        return ['attemptMove', S.call('attemptMove', Math.sign(obstacle.x - me.position.x), Math.sign(obstacle.y - me.position.y))]
      }
      return ['useObstacle', S.call('useObstacle', obstacle.id)]
    }
    if (kind === 'enemy') {
      const enemy = pick(state.enemies.filter((entry) => entry.alive))
      placeNear(enemy)
      return ['startCombat', S.call('startCombat', enemy)]
    }
    const portal = pick(portals)
    S.setPos({ x: portal.x, y: portal.y })
    return ['usePortalAtPosition', followPortal(S.call('usePortalAtPosition'))]
  }

  /** Ce que l'interface fait tourner sur un minuteur : ennemis et marchands errants. */
  function worldTickStep() {
    const state = S.mapState()
    const enemy = pick(state.enemies.filter((entry) => entry.alive))
    const out = []
    if (enemy) {
      const options = S.enemyMoveOptions(enemy)
      const choice = pick(options)
      out.push(options.length)
      if (choice) {
        S.moveEnemy(enemy, choice.nx, choice.ny)
        const position = S.pos()
        if (Math.abs(choice.nx - position.x) + Math.abs(choice.ny - position.y) === 1) {
          out.push(S.call('startCombat', enemy))
        }
      }
      out.push(S.isCellFree(enemy.x + 1, enemy.y), Boolean(S.enemyAt(enemy.x, enemy.y)))
    }
    if (!S.combat()) out.push(S.stepNpcs())
    return ['worldTick', out]
  }

  function travelStep() {
    const r = rng()
    if (r < 0.45) {
      const mapId = pick(data.MAP_ORDER)
      return ['navigateToMap', S.call('navigateToMap', mapId)]
    }
    if (r < 0.6) {
      const secret = pick(Object.keys(data.MAPS).filter((id) => data.MAPS[id].isSecret || data.MAPS[id].isSecretRoom))
      return ['navigateToMap:secret', secret ? S.call('navigateToMap', secret) : null]
    }
    if (r < 0.7) return ['navigateToMap:return', S.call('navigateToMap', 'return')]
    return ['enterHub', S.call('enterHub', roll(0.3) ? S.mapId() : null)]
  }

  function exploreStep() {
    const r = rng()
    if (r < 0.34) {
      const [dx, dy] = pick(DIRS)
      const result = S.call('attemptMove', dx, dy, { deferPortalTransition: roll(0.5) })
      if (result?.portalPrompt && roll(0.7)) return ['attemptMove:portal', followPortal(S.call('usePortalAtPosition'))]
      return ['attemptMove', followPortal(result)]
    }
    if (r < 0.44) return worldTickStep()
    if (r < 0.62) return visitStep()
    if (r < 0.72) return inventoryStep()
    if (r < 0.77) return questStep()
    if (r < 0.82) return passiveStep()
    if (r < 0.88) return cheatStep()
    if (r < 0.92) return travelStep()
    if (r < 0.96) return readStep()
    if (r < 0.985) return ['reload', S.reload()]
    return ['appendLog', S.call('appendLog', `note ${int(1, 999)}`)]
  }

  /** Au campement : un chantier (avec, parfois, de quoi le payer), une refonte, ou la vieille malle. */
  function campStep() {
    const me = S.me()
    if (roll(0.5)) {
      const id = pick(data.BUILDING_IDS)
      const plan = S.call('buildingPlanOf', id)
      if (roll(0.6)) {
        for (const [material, quantity] of Object.entries(plan?.missing ?? {})) me.materials[material] = (me.materials[material] ?? 0) + int(0, quantity + 1)
      }
      return ['contributeToBuilding', [id, plan?.next ?? null, S.call('contributeToBuilding', id)?.ok ?? null, S.call('buildingLevelOf', id)]]
    }
    const storage = S.call('campStorageOf')
    if (roll(0.6)) {
      // une refonte : une pièce au hasard (portée ou dans le sac), une pierre au hasard — qu'il a parfois —, un bonus gardé de temps en temps
      const item = pick([...me.inventory, ...Object.values(me.equipment ?? {})].filter((entry) => entry?.kind === 'equipment'))
      const rarity = pick(data.REFORGE_RULES.rarities)
      if (roll(0.5)) me.materials[data.reforgeStoneKey(rarity)] = (me.materials[data.reforgeStoneKey(rarity)] ?? 0) + 1
      if (me.pendingReforge && roll(0.5)) return ['chooseReforge', [S.call('chooseReforge', int(0, 1))?.ok ?? null]]
      const lock = roll(0.3) ? pick(Object.keys(item?.bonusStats ?? {})) ?? null : null
      return ['reforgeItem', [rarity, item ? S.call('reforgeItem', item.id, rarity, lock)?.ok ?? null : null]]
    }
    const item = pick(storage.items)
    return ['takeStoredItem', [storage.used, item ? S.call('takeStoredItem', item.id)?.ok ?? null : null]]
  }

  function hubStep() {
    const r = rng()
    if (r < 0.42) return inventoryStep()
    if (r < 0.52) return questStep()
    if (r < 0.59) return passiveStep()
    if (r < 0.66) return cheatStep()
    if (r < 0.73) return readStep()
    if (r < 0.81) return campStep()
    if (r < 0.85) return ['reload', S.reload()]
    return ['startNextLevel', S.call('startNextLevel')]
  }

  /** À plusieurs : relever un allié tombé à côté de soi, ou, à terre, finir par abandonner. */
  function groupStep() {
    const me = S.me()
    if (me.dead) {
      return roll(0.3) ? ['giveUpAfterDeath', S.call('giveUpAfterDeath')] : ['wait', null]
    }
    const fallen = S.run.playerOrder.map((id) => S.run.players[id]).find((other) => other.dead && other.id !== me.id)
    if (fallen && (me.materials.resurrection_stone ?? 0) > 0 && roll(0.5)) {
      return ['resurrectAlly', S.call('resurrectAlly', fallen.id)]
    }
    // un allié se bat sur la carte : on va l'aider (on rejoint son combat en s'approchant de l'ennemi)
    if (!S.combat() && S.phase() !== 'hub' && roll(0.25)) {
      const fight = S.run.combats.find((combat) => combat.mapId === me.mapId && !combat.participants.includes(me.id))
      const enemy = fight && S.mapState().enemies.find((entry) => entry.id === fight.enemyRefId)
      if (enemy) {
        placeNear(enemy)
        return ['startCombat:rejoindre', S.call('startCombat', enemy)]
      }
    }
    return null
  }

  function step() {
    if (S.over()) return ['over', null]
    const group = groupStep()
    if (group) return group
    if (S.levelUp() && roll(0.7)) return ['dismissLevelUpModal', S.call('dismissLevelUpModal')]
    if (S.loot() && !S.combat() && roll(0.7)) return ['clearLoot', S.clearLoot()]
    if (S.combat()) return combatStep()
    if (S.phase() === 'hub') return hubStep()
    return exploreStep()
  }

  return {
    step() {
      let action = 'error'
      let result
      try {
        ;[action, result] = step()
      } catch (error) {
        result = `!${error?.message ?? error}`
      }
      return { action, result }
    },
  }
}
