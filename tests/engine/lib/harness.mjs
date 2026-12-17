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
 *
 * Le campement des campagnes d'essai est déjà bâti (forge, apothicaire, atelier, coffre au niveau 1) :
 * les tests mesurent leurs règles sans avoir à ramener d'abord les artisans, et les étages naissent
 * sans cage d'artisan. Pour le campement nu du vrai jeu : `createRun({ …, camp: 'bare' })`, ou
 * `useGame({ camp: 'bare' })` pour tout un fichier (voir camp.test.mjs).
 */
export function useGame({ camp = 'built' } = {}) {
  const game = {}
  before(async () => {
    const enginePath = process.env.ENGINE_PATH
    const loaded = await loadGame(enginePath ? { enginePath } : undefined)
    Object.assign(game, loaded, {
      engine: { ...loaded.engine, createRun: (options) => loaded.engine.createRun({ camp, ...options }) },
    })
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

/** Ce qui cloche dans les obstacles de la carte `mapId` (liste vide si tout va bien). */
function obstacleProblems(engine, run, mapId, state) {
  const problems = []
  const tileAt = (cell) => state.tiles?.[cell.y]?.[cell.x]
  const works = (state.resources ?? []).filter((entry) => ['rubble', 'brambles', 'web', 'grate', 'ford', 'mound'].includes(entry.type))
  for (const work of works) {
    const standing = work.charges > 0
    if (standing === Boolean(work.cleared)) problems.push(`${work.type} en ${work.x},${work.y} : ${work.charges} charge(s), dégagé = ${Boolean(work.cleared)}`)
    if (work.type === 'mound') continue
    const wanted = work.type === 'ford' ? (standing ? '~' : '.') : (standing ? '%' : '.')
    // (une case rouverte peut avoir été refermée par la herse d'un piège : c'est toujours du sol)
    if (tileAt(work) !== wanted && !(wanted === '.' && tileAt(work) === '=')) problems.push(`${work.type} en ${work.x},${work.y} : la case vaut « ${tileAt(work)} », attendu « ${wanted} »`)
  }
  const closedTile = { bridge: '~', drawbridge: '~', rope: '~', dark: '%', rune_door: '%', slab: '%', rock: '%', secret_wall: '#' }
  for (const obstacle of state.obstacles ?? []) {
    if (!(obstacle.kind in closedTile)) continue
    const open = obstacle.kind === 'rock' ? false : Boolean(obstacle.open)
    const wanted = open ? '.' : closedTile[obstacle.kind]
    if (tileAt(obstacle) !== wanted && !(wanted === '.' && tileAt(obstacle) === '=')) problems.push(`${obstacle.kind} en ${obstacle.x},${obstacle.y} : la case vaut « ${tileAt(obstacle)} », attendu « ${wanted} »`)
    if (obstacle.kind === 'rope' && obstacle.open && obstacle.broken) problems.push(`pont de cordes en ${obstacle.x},${obstacle.y} : rompu et pourtant ouvert`)
  }
  for (const lever of state.obstacleLevers ?? []) {
    const target = [...(state.obstacles ?? []), ...(state.resources ?? [])].find((entry) => entry.id === lever.opens)
    if (!target) problems.push(`levier en ${lever.x},${lever.y} : il ne commande plus rien`)
    else if (state.levers?.[lever.id] && !(target.open || target.cleared)) problems.push(`levier en ${lever.x},${lever.y} : actionné, et ce qu'il commande est resté fermé`)
  }
  if (!Array.isArray(state.fx) || state.fx.length > 8) problems.push(`effets à montrer : ${state.fx?.length}`)
  // les blocs et leurs énigmes : chaque bloc sur une case fermée de son dallage, jamais deux au même
  // endroit ; une énigme résolue a ouvert tout ce qu'elle commande, et ses plaques restent enfoncées
  if (!Array.isArray(state.blocks) || !Array.isArray(state.puzzles)) problems.push('blocs et énigmes : listes absentes')
  else {
    const spots = new Set()
    for (const block of state.blocks) {
      const puzzle = state.puzzles.find((entry) => entry.id === block.puzzle)
      const where = `bloc en ${block.x},${block.y}`
      if (!puzzle) problems.push(`${where} : sans énigme`)
      else {
        if (!puzzle.area.some(([x, y]) => x === block.x && y === block.y)) problems.push(`${where} : hors de son dallage`)
        if (!puzzle.area.some(([x, y]) => x === block.home?.[0] && y === block.home?.[1])) problems.push(`${where} : sa place n'est pas sur le dallage`)
      }
      if (tileAt(block) !== '%') problems.push(`${where} : la case vaut « ${tileAt(block)} », attendu « % »`)
      if (spots.has(`${block.x},${block.y}`)) problems.push(`${where} : deux blocs au même endroit`)
      spots.add(`${block.x},${block.y}`)
      if ((state.enemies ?? []).some((enemy) => enemy.alive && enemy.x === block.x && enemy.y === block.y)) problems.push(`${where} : un monstre est dessous`)
    }
    for (const puzzle of state.puzzles) {
      const mine = (ids) => (state.obstacles ?? []).filter((entry) => ids.includes(entry.id))
      const plates = mine(puzzle.plates)
      if (!plates.length || plates.length !== puzzle.plates.length || plates.some((plate) => plate.kind !== 'plate' || plate.puzzle !== puzzle.id)) problems.push(`énigme ${puzzle.id} : ses plaques ne sont plus là`)
      if (plates.filter((plate) => plate.heavy).length !== 1) problems.push(`énigme ${puzzle.id} : ${plates.filter((plate) => plate.heavy).length} plaque(s) lourde(s), il en faut une`)
      if (state.blocks.filter((block) => block.puzzle === puzzle.id).length < plates.length) problems.push(`énigme ${puzzle.id} : moins de blocs que de plaques`)
      if (mine(puzzle.opens).length !== puzzle.opens.length) problems.push(`énigme ${puzzle.id} : ce qu'elle ouvre n'est plus là`)
      if (!puzzle.opens.length && !puzzle.chests.length) problems.push(`énigme ${puzzle.id} : elle n'ouvre rien`)
      if (!puzzle.rune || tileAt({ x: puzzle.rune[0], y: puzzle.rune[1] }) !== '.' || puzzle.area.some(([x, y]) => x === puzzle.rune[0] && y === puzzle.rune[1])) problems.push(`énigme ${puzzle.id} : sa rune n'est pas sur du sol, hors du dallage`)
      if (puzzle.solved) {
        if (mine(puzzle.opens).some((entry) => !entry.open)) problems.push(`énigme ${puzzle.id} : résolue, et ce qu'elle ouvre est resté fermé`)
        if (plates.some((plate) => !plate.down)) problems.push(`énigme ${puzzle.id} : résolue, et une plaque est remontée`)
        for (const [x, y] of puzzle.chests) if (!(state.chests ?? []).some((chest) => chest.risen && chest.x === x && chest.y === y)) problems.push(`énigme ${puzzle.id} : résolue, et son coffre n'est pas sorti`)
      } else {
        if (mine(puzzle.opens).some((entry) => entry.open)) problems.push(`énigme ${puzzle.id} : pas résolue, et ce qu'elle ouvre l'est déjà`)
        if ((state.chests ?? []).some((chest) => chest.risen && puzzle.chests.some(([x, y]) => chest.x === x && chest.y === y))) problems.push(`énigme ${puzzle.id} : pas résolue, et son coffre est déjà sorti`)
      }
    }
  }
  // les murs à la bombe : un mur abattu est du sol (jamais le bord de la carte, jamais deux fois le même),
  // et chaque boss a sa salle, dont les murs tiennent
  if (!Array.isArray(state.brokenWalls) || !Array.isArray(state.bossRooms)) problems.push('murs à la bombe : listes absentes')
  else {
    const rows = state.tiles ?? []
    const seen = new Set()
    for (const cell of state.brokenWalls) {
      const [x, y] = Array.isArray(cell) ? cell : []
      const tile = rows[y]?.[x]
      if (tile === undefined || tile === '#') problems.push(`mur abattu en ${x},${y} : la case vaut « ${tile} »`)
      else if (x <= 0 || y <= 0 || y >= rows.length - 1 || x >= String(rows[y]).length - 1) problems.push(`mur abattu en ${x},${y} : c'est le bord de la carte`)
      if (seen.has(`${x},${y}`)) problems.push(`mur abattu en ${x},${y} : noté deux fois`)
      seen.add(`${x},${y}`)
    }
    const bosses = (state.enemies ?? []).filter((enemy) => enemy.isBoss)
    // (une salle par boss posé sur la carte ; elle reste quand il est mort)
    if (state.bossRooms.length < bosses.length) problems.push(`${state.bossRooms.length} salle(s) de boss pour ${bosses.length} boss`)
  }
  // un obstacle retarde, il n'enferme pas : si la sortie se rejoint obstacles ouverts (herses levées, murs
  // à levier ouverts), elle se rejoint aussi avec les seuls outils de départ
  if (state.exit && state.start && !engine.exitStaysOpen(run, mapId)) {
    const map = engine.mapOf(run, mapId)
    const plan = openPlan(state).map((row) => [...row.replaceAll('=', '.')])
    const levers = [...(map?.levers ?? []), ...(state.cacheLevers ?? []), ...(state.coop?.levers ?? [])]
    for (const wall of [...levers.flatMap((lever) => lever.opensWalls ?? []), ...(map?.leverPuzzle?.opensWalls ?? [])]) {
      if (plan[wall.y]?.[wall.x] === '#') plan[wall.y][wall.x] = '.'
    }
    const seen = new Set([`${state.start.x},${state.start.y}`])
    const queue = [[state.start.x, state.start.y]]
    while (queue.length) {
      const [x, y] = queue.pop()
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (plan[ny]?.[nx] !== '.' || seen.has(`${nx},${ny}`)) continue
        seen.add(`${nx},${ny}`)
        queue.push([nx, ny])
      }
    }
    if (seen.has(`${state.exit.x},${state.exit.y}`)) problems.push('la sortie ne se rejoint plus avec les seuls outils de départ')
  }
  return problems
}

/**
 * Le plan d'un étage, obstacles ouverts : éboulis, ronces, toiles et grilles dégagés, ponts bâtis ou
 * abaissés, galeries éclairées, fissures des salles fermées tombées, passage clé franchi. C'est le
 * plan qui dit ce qu'on rejoint à pied — un obstacle retarde, il n'enferme pas (voir obstacles.test.mjs
 * pour la règle elle-même). Les murs fissurés ordinaires et les murs à levier restent des murs.
 */
export function openPlan(state) {
  const rows = state.tiles.map((row) => [...String(row)].map((tile) => (tile === '%' ? '.' : tile)))
  const open = (x, y) => {
    if (rows[y]?.[x] !== undefined) rows[y][x] = '.'
  }
  for (const [x, y] of state.passage?.cells ?? []) open(x, y)
  for (const obstacle of state.obstacles ?? []) {
    if (['bridge', 'drawbridge', 'rope', 'secret_wall'].includes(obstacle.kind)) open(obstacle.x, obstacle.y)
  }
  for (const resource of state.resources ?? []) {
    if (resource.type === 'ford') open(resource.x, resource.y)
  }
  for (const crack of state.cracks ?? []) {
    if (crack.hides === 'room') open(crack.x, crack.y)
  }
  return rows.map((row) => row.join(''))
}

/**
 * Le plan d'un étage tel qu'on y marche pour de bon : obstacles tels qu'ils sont, et un pont de cordes
 * encore tendu compte pour rompu. C'est le plan sur lequel le jeu pose un joueur qui arrive : jamais
 * au-delà d'un passage clé, d'un pont, d'une galerie encore fermés.
 */
export function arrivalPlan(state) {
  const rows = state.tiles.map((row) => [...String(row)])
  for (const rope of (state.obstacles ?? []).filter((entry) => entry.kind === 'rope' && entry.open)) rows[rope.y][rope.x] = '~'
  return rows.map((row) => row.join(''))
}

/**
 * Le nombre de pas, à pied, de `from` à chaque case de la carte qu'on peut atteindre : une table
 * « x,y » → pas. Sert à dire si un joueur est posé loin d'un autre, murs compris. Obstacles ouverts
 * (voir openPlan) ; `closed` : tels qu'ils sont, fermés compris ; `arrival` : le plan où l'on arrive (arrivalPlan).
 */
export function walkSteps(game, run, mapId, from, { closed = false, arrival = false } = {}) {
  const map = game.engine.mapOf(run, mapId)
  const state = run.world.maps[mapId]
  const tiles = closed ? state.tiles : arrival ? arrivalPlan(state) : openPlan(state)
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
  // (obstacles tels qu'ils sont : le plan sur lequel le jeu pose celui qui arrive)
  const steps = walkSteps(game, run, mapId, from, { arrival: true })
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

/**
 * Retire les obstacles d'un étage (voir obstacles.test.mjs) : tout ce qu'ils fermaient est ouvert, il
 * n'y a plus ni passage clé, ni pont, ni levier d'obstacle, ni tertre.
 */
export function withoutObstacles(state) {
  if (!state?.tiles) return state
  state.tiles = openPlan(state)
  state.resources = (state.resources ?? []).filter((entry) => !['rubble', 'brambles', 'web', 'grate', 'ford', 'mound'].includes(entry.type))
  state.cracks = (state.cracks ?? []).filter((crack) => crack.hides !== 'room')
  state.barrels = (state.barrels ?? []).filter((barrel) => !barrel.passage)
  for (const lever of state.obstacleLevers ?? []) delete state.levers?.[lever.id]
  // (un mur à mécanisme redevient un simple mur ; les blocs et leurs énigmes partent avec le reste)
  state.chests = (state.chests ?? []).filter((chest) => !chest.risen)
  state.obstacles = []
  state.obstacleLevers = []
  state.blocks = []
  state.puzzles = []
  delete state.passage
  return state
}

/** Un étage ramené aux règles de base : ni modificateur, ni événement (élite retiré, dormeurs réveillés), ni défi à plusieurs, ni obstacle. */
export function plainFloor(state) {
  withoutCoop(state)
  withoutObstacles(state)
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

/**
 * Un étage n'a que deux ou trois personnages, tirés au hasard (décision de l'utilisateur, 2026-12-10) :
 * pour un test qui a besoin d'un PNJ précis, celui de l'étage `mapId` qui répond à `match` — ou, s'il
 * n'y est pas, une copie de `model` posée sur une case libre qu'on rejoint à pied depuis le départ,
 * à l'écart des murs (une case voisine libre, au moins). Rend le PNJ.
 */
export function npcOn(run, mapId, match, model) {
  const state = run.world.maps[mapId]
  const here = state.npcs.find(match)
  if (here) return here
  const key = (entity) => `${entity.x},${entity.y}`
  const taken = new Set(
    [state.start, state.exit, state.secretPortal, state.backPortal, state.campPortal, ...state.npcs, ...state.chests, ...state.resources, ...state.enemies, ...(state.traps ?? []), ...(state.obstacles ?? []), ...(state.obstacleLevers ?? []), ...(state.barrels ?? []), ...Object.values(run.players).map((player) => player.position)]
      .filter(Boolean)
      .map(key),
  )
  // (à pied depuis le départ, obstacles fermés : jamais derrière un passage)
  const plan = state.tiles.map(String)
  const seen = new Set([key(state.start)])
  const queue = [state.start]
  const open = (x, y) => plan[y]?.[x] === '.'
  for (let at = 0; at < queue.length; at += 1) {
    const { x, y } = queue[at]
    const free = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => open(x + dx, y + dy) && !taken.has(`${x + dx},${y + dy}`))
    if (at > 0 && !taken.has(`${x},${y}`) && state.tiles[y][x] === '.' && free.length >= 2) {
      const npc = { ...model, x, y }
      state.npcs.push(npc)
      return npc
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = { x: x + dx, y: y + dy }
      if (open(next.x, next.y) && !seen.has(key(next))) {
        seen.add(key(next))
        queue.push(next)
      }
    }
  }
  throw new Error(`pas de case libre pour ${model.name} sur ${mapId}`)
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

  // le campement : tous les bâtiments connus, à un niveau possible ; un chantier ne garde que ce que
  // demande le niveau suivant ; un objet n'est qu'une fois dans le coffre ; un artisan installé n'est
  // plus sur aucune carte (les places du coffre : voir camp.test.mjs)
  const camp = run.world.camp
  if (!camp?.buildings || !Array.isArray(camp.storage)) fail('pas de campement')
  else {
    for (const id of Object.keys(camp.buildings)) {
      const building = camp.buildings[id]
      const plan = engine.buildingPlanOf(run, null, id)
      if (!building || !plan) {
        fail(`campement : bâtiment ${id} absent`)
        continue
      }
      if (!Number.isInteger(building.level) || building.level < 0 || building.level > plan.maxLevel) fail(`campement : ${id} au niveau ${building.level}`)
      for (const [material, given] of Object.entries(building.paid ?? {})) {
        if (!(given > 0) || given > (plan.cost[material] ?? 0)) fail(`campement : ${id} a reçu ${given} ${material} pour ${plan.cost[material] ?? 0}`)
      }
    }
    if (new Set(camp.storage.map((item) => item.id)).size !== camp.storage.length) fail('campement : objet en double dans le coffre')
  }

  for (const [mapId, state] of Object.entries(run.world.maps ?? {})) {
    for (const npc of state.npcs ?? []) {
      if (npc.role === 'gambler' && !(npc.purse >= 0)) fail(`${mapId} : le joueur de dés ${npc.name} a une bourse de ${npc.purse}`)
      if (npc.artisan && engine.artisanAtCamp(run, npc.artisan)) fail(`${mapId} : ${npc.name} est encore là alors qu'il a rejoint le campement`)
    }
    // un boss par carte ; deux seulement là où le second a été posé, dans une campagne à plusieurs
    const bosses = (state.enemies ?? []).filter((enemy) => enemy.isBoss)
    if (bosses.length > (state.twinBoss ? 2 : 1)) fail(`${mapId} : ${bosses.length} boss`)
    if (state.twinBoss && run.playerOrder.length < 2) fail(`${mapId} : second boss dans une campagne solo`)
    // les obstacles : un obstacle debout tient sa case fermée, un obstacle levé la laisse ouverte ; et
    // quoi qu'il arrive, la sortie se rejoint avec les seuls outils de départ (voir obstacles.test.mjs)
    for (const problem of obstacleProblems(engine, run, mapId, state)) fail(`${mapId} : ${problem}`)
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
