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
    for (const item of [...(player.inventory ?? []), player.equipment?.weapon, ...(player.pendingLootModal?.items ?? [])]) {
      if (item?.kind === 'equipment' && item.slot === 'weapon' && !WEAPON_TYPES.includes(item.weaponType)) {
        fail(`${id} : ${item.name} a un type d'arme inconnu (${item.weaponType})`)
      }
    }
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
