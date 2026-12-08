/**
 * Outillage commun des tests du moteur : chargement du jeu, campagnes d'essai,
 * et la liste des règles qu'une campagne doit toujours respecter.
 */
import process from 'node:process'
import { after, before } from 'node:test'
import { loadGame } from './load.mjs'
import { installDeterminism, mulberry32 } from './seed.mjs'
import { sessionFor } from './session.mjs'
import { createBot } from './bot.mjs'

/**
 * Charge le jeu une fois pour tout le fichier de test. `game.engine` et `game.data` sont prêts dans les tests.
 * La variable d'environnement ENGINE_PATH fait tester une autre copie du moteur
 * (par exemple /src/game/engine.essai.js), sans toucher au fichier que sert le jeu.
 */
export function useGame() {
  const game = {}
  before(async () => {
    const enginePath = process.env.ENGINE_PATH
    Object.assign(game, await loadGame(enginePath ? { enginePath } : undefined))
  })
  after(async () => {
    await game.close?.()
  })
  return game
}

/** Lance `body` avec un hasard et une horloge fixés par `seed`, puis remet tout en place. */
export function seeded(seed, body) {
  const restore = installDeterminism(seed)
  try {
    return body()
  } finally {
    restore()
  }
}

/**
 * Le nombre de pas, à pied, de `from` à chaque case de la carte qu'on peut atteindre : une table
 * « x,y » → pas. Sert à dire si un joueur est posé loin d'un autre, murs compris.
 */
export function walkSteps(game, run, mapId, from) {
  const map = game.engine.mapOf(run, mapId)
  const tiles = run.world.maps[mapId].tiles
  const steps = new Map([[`${from.x},${from.y}`, 0]])
  const queue = [from]
  for (let head = 0; head < queue.length; head += 1) {
    const cell = queue[head]
    const next = steps.get(`${cell.x},${cell.y}`) + 1
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cell.x + dx
      const y = cell.y + dy
      if (steps.has(`${x},${y}`) || !game.data.mapIsWalkable(map, x, y, tiles)) continue
      steps.set(`${x},${y}`, next)
      queue.push({ x, y })
    }
  }
  return steps
}

/**
 * À quel point `cell` est loin de `from` : ses pas, et la part qu'ils font du plus long trajet
 * possible depuis `from` sur cette carte (1 = la case la plus éloignée de toutes).
 */
export function farness(game, run, mapId, from, cell) {
  const steps = walkSteps(game, run, mapId, from)
  const longest = Math.max(...steps.values())
  const mine = steps.get(`${cell.x},${cell.y}`)
  return { steps: mine ?? -1, longest, share: mine === undefined || !longest ? 0 : mine / longest }
}

/**
 * Retire les modificateurs et les événements des étages déjà créés (brume, monstres enragés, élite…) :
 * pour mesurer les règles de base. Ils ont leurs tests à eux (floors.test.mjs, events.test.mjs).
 */
export function plainFloors(run) {
  for (const state of Object.values(run.world?.maps ?? {})) plainFloor(state)
  return run
}

/**
 * Retire le défi à plusieurs d'un étage (voir COOP_CHALLENGES) : la herse et le mur ajoutés redeviennent
 * du sol, le coffre du groupe et les leviers disparaissent.
 */
export function withoutCoop(state) {
  // (les pièges à mâchoires n'existent qu'à plusieurs : ils partent avec le reste)
  if (state?.traps) state.traps = state.traps.filter((trap) => trap.type !== 'snare')
  const coop = state?.coop
  if (!coop) return state
  for (const cell of [coop.gate, ...(coop.walls ?? [])]) {
    const row = state.tiles[cell.y]
    state.tiles[cell.y] = row.slice(0, cell.x) + '.' + row.slice(cell.x + 1)
  }
  state.chests = (state.chests ?? []).filter((chest) => chest.id !== coop.chestId)
  for (const lever of coop.levers ?? []) delete state.levers?.[lever.id]
  state.coop = null
  return state
}

/** Un étage sans règle spéciale : ni modificateur, ni brume qui se referme, ni monstre furtif (ce qui est posé reste posé). */
export function calmFloor(state) {
  state.modifiers = []
  delete state.storm
  for (const enemy of state.enemies ?? []) delete enemy.stealth
  return state
}

/** Un étage ramené aux règles de base : ni modificateur, ni événement (élite retiré, dormeurs réveillés), ni défi à plusieurs. */
export function plainFloor(state) {
  withoutCoop(state)
  calmFloor(state)
  state.event = null
  state.enemies = (state.enemies ?? []).filter((enemy) => !enemy.elite && !enemy.wave)
  for (const enemy of state.enemies) {
    delete enemy.asleep
    delete enemy.jailer
  }
  state.npcs = (state.npcs ?? []).filter((npc) => !['prisoner', 'ritual', 'defense_altar'].includes(npc.role))
  return state
}

/** Copie d'une campagne telle qu'elle serait écrite dans la sauvegarde. */
export const saved = (run) => JSON.parse(JSON.stringify(run))

/** Une session et un joueur automatique par personnage, sur la même campagne. */
export function botsFor(game, holder, seed) {
  return holder.run.playerOrder.map((pid, index) => {
    const session = sessionFor(game.engine, holder, pid)
    return { pid, session, bot: createBot({ session, data: game.data, rng: mulberry32(seed + 1000 * (index + 1)) }) }
  })
}

const WEAPON_TYPES = ['sword', 'axe', 'dagger', 'bow', 'staff', 'sickle', 'scepter', 'instrument', 'mace']
const LEGACY_RUN_KEYS = ['player', 'combat', 'phase', 'pendingLootModal', 'levelUpModal', 'eventLog', 'hubReturnMapId']
const LEGACY_WORLD_KEYS = ['playerPosition', 'currentMapId', 'currentMapIndex', 'returnMapId']

/**
 * Ce qui doit rester vrai à tout moment d'une campagne, quel que soit le nombre de personnages.
 * Renvoie la liste des règles enfreintes (vide si tout va bien).
 */
export function campaignProblems(engine, run) {
  const problems = []
  const fail = (message) => problems.push(message)

  if (run.saveVersion !== engine.SAVE_VERSION) fail(`version de sauvegarde ${run.saveVersion}`)
  for (const key of LEGACY_RUN_KEYS) if (key in run) fail(`champ d'avant le coop encore présent : run.${key}`)
  for (const key of LEGACY_WORLD_KEYS) if (key in run.world) fail(`champ d'avant le coop encore présent : run.world.${key}`)

  const ids = Object.keys(run.players)
  if (ids.length !== run.playerOrder.length || run.playerOrder.some((id) => !run.players[id])) fail('playerOrder ne correspond pas à players')
  if (new Set(run.playerOrder).size !== run.playerOrder.length) fail('personnage en double dans playerOrder')
  if (ids.length < 1 || ids.length > engine.MAX_PLAYERS) fail(`${ids.length} personnages`)

  for (const id of run.playerOrder) {
    const player = run.players[id]
    if (!player) continue
    if (player.id !== id) fail(`${id} : fiche étiquetée ${player.id}`)
    const map = engine.currentMap(run, id)
    if (!map) {
      fail(`${id} : carte inconnue ${player.mapId}`)
      continue
    }
    if (!run.world.maps[player.mapId]) fail(`${id} : sa carte ${player.mapId} n'a pas d'état dans le monde`)
    const { x, y } = player.position ?? {}
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= map.width || y >= map.height) {
      fail(`${id} : position ${JSON.stringify(player.position)} hors de ${map.id}`)
    }
    if (!['exploring', 'hub'].includes(player.phase)) fail(`${id} : phase ${player.phase}`)
    if (!Array.isArray(player.eventLog)) fail(`${id} : pas de journal`)
    if (!Array.isArray(player.inventory)) fail(`${id} : pas de sac`)
    if (!(player.hp >= 0)) fail(`${id} : ${player.hp} PV`)
    if (!Number.isFinite(player.gold) || player.gold < 0) fail(`${id} : ${player.gold} or`)
    const table = player.twentyOne
    if (table) {
      // une partie de 21 : des totaux qui sont la somme des dés, une issue seulement quand elle est finie
      if (!['player', 'npc', 'over'].includes(table.turn)) fail(`${id} : partie de 21 dans l'état ${table.turn}`)
      for (const hand of [table.player, table.npc]) {
        const total = (hand?.rolls ?? []).flat().reduce((sum, value) => sum + value, 0)
        if (!hand || hand.total !== total) fail(`${id} : partie de 21, total ${hand?.total} pour ${total} aux dés`)
      }
      if ((table.turn === 'over') !== Boolean(table.outcome)) fail(`${id} : partie de 21 ${table.turn} avec l'issue ${table.outcome}`)
      if (!(table.stake > 0)) fail(`${id} : partie de 21 sans mise`)
    }
    for (const item of [...(player.inventory ?? []), player.equipment?.weapon, ...(player.pendingLootModal?.items ?? [])]) {
      if (item?.kind === 'equipment' && item.slot === 'weapon' && !WEAPON_TYPES.includes(item.weaponType)) {
        fail(`${id} : ${item.name} a un type d'arme inconnu (${item.weaponType})`)
      }
    }
  }

  for (const [mapId, state] of Object.entries(run.world.maps ?? {})) {
    for (const npc of state.npcs ?? []) {
      if (npc.role === 'gambler' && !(npc.purse >= 0)) fail(`${mapId} : le joueur de dés ${npc.name} a une bourse de ${npc.purse}`)
    }
    // un boss par carte ; deux seulement là où le second a été posé, dans une campagne à plusieurs
    const bosses = (state.enemies ?? []).filter((enemy) => enemy.isBoss)
    if (bosses.length > (state.twinBoss ? 2 : 1)) fail(`${mapId} : ${bosses.length} boss`)
    if (state.twinBoss && run.playerOrder.length < 2) fail(`${mapId} : second boss dans une campagne solo`)
  }

  const fighters = new Set()
  const engaged = new Set()
  const combatIds = new Set()
  for (const combat of run.combats) {
    if (!combat.id || combatIds.has(combat.id)) fail(`combat sans identifiant propre : ${combat.id}`)
    combatIds.add(combat.id)
    if (!Array.isArray(combat.participants) || combat.participants.length < 1) {
      fail(`combat ${combat.id} sans participant`)
      continue
    }
    for (const pid of combat.participants) {
      const player = run.players[pid]
      if (!player) {
        fail(`combat ${combat.id} : participant inconnu ${pid}`)
        continue
      }
      if (fighters.has(pid)) fail(`${pid} est dans deux combats`)
      fighters.add(pid)
      if (player.mapId !== combat.mapId) fail(`combat ${combat.id} sur ${combat.mapId} mais ${pid} est sur ${player.mapId}`)
      if (player.phase === 'hub') fail(`${pid} se bat depuis le campement`)
    }
    const key = `${combat.mapId}/${combat.enemyRefId}`
    if (engaged.has(key)) fail(`l'ennemi ${key} est dans deux combats`)
    engaged.add(key)
    const enemy = run.world.maps[combat.mapId]?.enemies.find((entry) => entry.id === combat.enemyRefId)
    if (!enemy) fail(`combat ${combat.id} : ennemi ${key} introuvable sur la carte`)
    else if (!enemy.alive) fail(`combat ${combat.id} : ennemi ${key} déjà mort`)
  }

  try {
    JSON.stringify(run)
  } catch (error) {
    fail(`campagne non enregistrable : ${error.message}`)
  }
  return problems
}
