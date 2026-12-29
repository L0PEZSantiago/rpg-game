/*
 * Outils de test : de quoi mettre tout de suite sous les yeux chaque fonctionnalité du jeu, sans
 * attendre que le hasard la tire — un étage avec telle règle, tel événement, tel défi à plusieurs, le
 * Passeur, la Salle des Enfers… Ils s'ouvrent depuis le menu, derrière un identifiant et un mot de passe.
 *
 * Ce verrou tient les curieux à l'écart, rien de plus : tout se passe sur l'appareil du joueur, et
 * quelqu'un qui lit le code du jeu peut le contourner. Le mot de passe n'est pas écrit ici, seulement
 * son empreinte.
 *
 * Les outils ne passent que par ce que le moteur expose (`engine`), et par l'état de la campagne : un
 * étage « neuf » est simplement recréé jusqu'à ce que le hasard donne ce qu'on demande.
 * À plusieurs, seul l'hôte s'en sert : c'est lui qui tient la campagne.
 */
import { BUILDINGS, DUELIST, MAP_ORDER, MAPS, REFORGE_RULES, reforgeStoneKey } from './data'

const ADMIN_ID = 'admin'
const ADMIN_SALT = 'voile-brise|outils-de-test|'
const ADMIN_HASH = '35376cc1f1615422d339fddc4a09edd28a4a01c3c1437cfecaa0f51ce10c8892'

/** Empreinte SHA-256 d'un texte, en hexadécimal (écrite ici pour marcher aussi hors connexion sécurisée, où le navigateur n'en fournit pas). */
export function sha256(message) {
  const rotr = (x, n) => (x >>> n) | (x << (32 - n))
  const primes = []
  for (let n = 2; primes.length < 64; n += 1) if (primes.every((p) => n % p)) primes.push(n)
  const frac = (x) => ((x - Math.floor(x)) * 2 ** 32) >>> 0
  const K = primes.map((p) => frac(Math.cbrt(p)))
  const H = primes.slice(0, 8).map((p) => frac(Math.sqrt(p)))
  const data = [...new TextEncoder().encode(String(message))]
  const bits = data.length * 8
  data.push(0x80)
  while (data.length % 64 !== 56) data.push(0)
  for (let shift = 56; shift >= 0; shift -= 8) data.push(shift >= 32 ? Math.floor(bits / 2 ** shift) & 0xff : (bits >>> shift) & 0xff)
  for (let offset = 0; offset < data.length; offset += 64) {
    const w = []
    for (let i = 0; i < 64; i += 1) {
      if (i < 16) {
        w[i] = ((data[offset + i * 4] << 24) | (data[offset + i * 4 + 1] << 16) | (data[offset + i * 4 + 2] << 8) | data[offset + i * 4 + 3]) >>> 0
      } else {
        const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3)
        const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10)
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0
      }
    }
    let [a, b, c, d, e, f, g, h] = H
    for (let i = 0; i < 64; i += 1) {
      const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0
      h = g
      g = f
      f = e
      e = (d + t1) >>> 0
      d = c
      c = b
      b = a
      a = (t1 + t2) >>> 0
    }
    ;[a, b, c, d, e, f, g, h].forEach((value, i) => {
      H[i] = (H[i] + value) >>> 0
    })
  }
  return H.map((value) => value.toString(16).padStart(8, '0')).join('')
}

/** Vrai si cet identifiant et ce mot de passe ouvrent les outils de test. */
export function checkAdmin(id, password) {
  return String(id ?? '').trim().toLowerCase() === ADMIN_ID && sha256(ADMIN_SALT + String(password ?? '')) === ADMIN_HASH
}

const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const ok = (message) => ({ ok: true, message })
const fail = (message) => ({ ok: false, message })

/** La carte du parcours où l'outil travaille : celle du héros si elle convient (`from` : son rang minimal), sinon la première qui convient. */
function progressionMap(run, pid, from = 1) {
  const index = MAP_ORDER.indexOf(run.players[pid].mapId)
  return MAP_ORDER[Math.max(from, Math.min(index, MAP_ORDER.length - 2))] ?? MAP_ORDER[from]
}

/** Le héros et ceux qui explorent la même carte que lui : c'est eux qu'un étage refait emmène. */
function movers(engine, run, pid) {
  const me = run.players[pid]
  return engine.playerList(run).filter((player) => player.id === pid || (!player.away && !player.dead && player.phase !== 'hub' && player.mapId === me.mapId))
}

/**
 * Refait l'étage `mapId` jusqu'à ce que `wanted(state)` soit vrai (400 essais au plus) et y pose le
 * groupe. `prepare(counters)` règle les compteurs de la campagne avant chaque essai (pour forcer un
 * événement, une forge…). Les journaux ne gardent que la dernière arrivée. Rend l'étage, ou null.
 */
function rerollFloor({ engine, run, pid }, mapId, wanted, prepare = null) {
  const group = movers(engine, run, pid)
  const logs = new Map(group.map((player) => [player.id, [...(player.eventLog ?? [])]]))
  const counters = JSON.stringify(run.world.spawnCounters ?? {})
  for (let attempt = 0; attempt < 400; attempt += 1) {
    run.world.spawnCounters = JSON.parse(counters)
    prepare?.(run.world.spawnCounters)
    delete run.world.maps[mapId]
    if (run.clock?.maps) delete run.clock.maps[mapId]
    for (const player of group) {
      delete player.snared
      player.dead = false
      player.phase = 'exploring'
      player.eventLog = [...logs.get(player.id)]
      engine.navigateToMap(run, player.id, mapId)
    }
    const state = run.world.maps[mapId]
    if (state && wanted(state)) return state
  }
  return null
}

/** Dévoile tout l'étage au héros (la nuit et la brume gardent leurs règles de vue). */
function revealAll({ engine, run, pid }) {
  const mapId = run.players[pid].mapId
  const map = engine.mapOf(run, mapId)
  for (let y = 0; y < map.height; y += 1) {
    for (let x = 0; x < map.width; x += 1) engine.revealAround(run, mapId, x, y, 1)
  }
}

/** Pose le héros sur une case de sol libre à côté de `cell` (à `gap` cases si on ne veut pas le toucher). Vrai si c'est fait. */
function standNear({ engine, run, pid }, cell, gap = 1, { exact = false } = {}) {
  const me = run.players[pid]
  const state = run.world.maps[me.mapId]
  const busy = new Set([state.exit, state.secretPortal, state.backPortal, state.campPortal, ...state.npcs, ...state.traps.filter((trap) => !trap.triggered), ...state.enemies.filter((enemy) => enemy.alive), ...engine.playersOnMap(run, me.mapId).filter((player) => player.id !== pid).map((player) => player.position)]
    .filter(Boolean).map((entry) => `${entry.x},${entry.y}`))
  // (`exact` : à `gap` cases tout juste, ou rien)
  for (const reach of exact ? [gap] : [gap, gap + 1, gap + 2]) {
    for (const [dx, dy] of AROUND) {
      const spot = { x: cell.x + dx * reach, y: cell.y + dy * reach }
      const calm = !state.enemies.some((enemy) => enemy.alive && Math.abs(enemy.x - spot.x) + Math.abs(enemy.y - spot.y) <= 1)
      if (state.tiles[spot.y]?.[spot.x] === '.' && !busy.has(`${spot.x},${spot.y}`) && (calm || gap > 1)) {
        me.position = spot
        engine.revealAround(run, me.mapId, spot.x, spot.y, 3)
        return true
      }
    }
  }
  return false
}

/** Les outils, rangés par famille, pour l'écran : [{ title, note?, tools: [{ id, label, hint, group? }] }]. `group` : seulement à plusieurs. */
export function testTools(engine) {
  const modifiers = Object.values(engine.FLOOR_MODIFIERS).map((entry) => ({ id: `mod:${entry.id}`, label: entry.name, hint: entry.text }))
  const events = Object.values(engine.FLOOR_EVENTS).filter((entry) => entry.id !== 'mist').map((entry) => ({ id: `event:${entry.id}`, label: entry.name, hint: entry.text }))
  const challenges = Object.values(engine.COOP_CHALLENGES).map((entry) => ({ id: `coop:${entry.id}`, label: entry.name, hint: entry.text, group: true }))
  return [
    { title: 'Règles d’étage', note: 'Refait l’étage avec cette règle, et t’y pose.', tools: modifiers },
    { title: 'Événements', note: 'Refait l’étage avec cet événement, et te pose à côté.', tools: events },
    {
      title: 'À plusieurs',
      note: 'Il faut au moins deux joueurs dans la campagne.',
      tools: [
        ...challenges,
        { id: 'snare', label: 'Piège à mâchoires', hint: 'Un piège juste à côté de toi : marche dessus, un allié doit te libérer.', group: true },
        { id: 'twin', label: 'Deux boss', hint: 'La quatrième carte, gardée par deux boss.', group: true },
      ],
    },
    {
      title: 'Cartes et lieux',
      tools: [
        { id: 'trap:arrow', label: 'Salve de flèches', hint: 'Déclenche la dalle voisine et esquive de côté.' },
        { id: 'trap:boulder', label: 'Rocher lancé', hint: 'Déclenche la chute du rocher à côté de toi.' },
        { id: 'switchback', label: 'Rigole à virages', hint: 'Fais rouler la pierre jusqu’à la dalle.' },
        { id: 'paving', label: 'Dallage à trois blocs', hint: 'Trois plaques à enfoncer près de la rune.' },
        { id: 'wardrobe', label: 'Essayage des huit classes', hint: 'Essaie les armes et les tenues sans modifier ton sac.' },
        { id: 'gearGallery', label: 'Catalogue d’équipement', hint: 'Toutes les pièces par rareté et par emplacement.' },
        { id: 'atlas', label: 'Caméra et mini-carte', hint: 'Ouvre le plan avec le champ de la caméra et les alliés, sans dévoiler l’étage.' },
        { id: 'assembled', label: 'Étage assemblé', hint: 'Un étage fait de quatre salles et de couloirs.' },
        { id: 'cache', label: 'Cache secrète', hint: 'Te pose à côté du levier qui fait sortir un coffre.' },
        { id: 'forge', label: 'Forge runique', hint: 'Un étage avec une forge runique, toi à côté.' },
        { id: 'keeper', label: 'Le Passeur', hint: 'Une zone secrète où le Passeur attend avec son énigme.' },
        { id: 'hell', label: 'Salle des Enfers', hint: 'Droit chez Cerbère.' },
        { id: 'hell:2', label: 'Cerbère : vers la phase 2', hint: 'Cerbère à bout de souffle : ton premier coup ouvre sa deuxième phase (cinématique).' },
        { id: 'hell:3', label: 'Cerbère : vers la phase 3', hint: 'Cerbère dans sa deuxième phase, à bout de souffle : ton premier coup ouvre la troisième.' },
        { id: 'hell:end', label: 'Cerbère : la fin', hint: 'Cerbère dans sa dernière phase, à bout de souffle : un coup et il tombe.' },
        { id: 'hell:rain', label: 'Cerbère : pluie de météores', hint: 'Cerbère dans sa deuxième phase, en pleine forme : il annonce sa pluie de météores dès son premier tour.' },
        { id: 'hell:rain3', label: 'Cerbère : pluie finale', hint: 'Cerbère dans sa dernière phase, en pleine forme : sa pluie la plus dure, annoncée dès son premier tour.' },
        { id: 'next', label: 'Carte suivante', hint: 'Passe à la carte suivante du parcours.' },
      ],
    },
    {
      title: 'Campement',
      tools: [
        { id: 'camp:artisans', label: 'Artisans au campement', hint: 'Le forgeron, l’herboriste, l’artificier et l’enchanteresse rejoignent le campement.' },
        { id: 'camp:up', label: 'Bâtiments +1 niveau', hint: 'Chaque bâtiment ouvert monte d’un niveau.' },
        { id: 'camp:mats', label: 'Matériaux de chantier', hint: 'Trente de chaque matériau que demandent les chantiers, et trois éclats de boss.' },
        { id: 'camp:stones', label: 'Pierres de refonte', hint: 'Trois pierres de refonte de chaque rareté, pour la table d’enchantement.' },
        { id: 'camp:trunk', label: 'Vieille malle', hint: 'Trois objets dans la vieille malle du campement, comme dans une campagne qui avait un coffre commun.' },
      ],
    },
    {
      title: 'Héros',
      tools: [
        { id: 'heal', label: 'Soins complets', hint: 'Vie et mana au maximum.' },
        { id: 'level', label: '+3 niveaux', hint: 'Assez d’expérience pour trois niveaux.' },
        { id: 'gold', label: '+1000 or', hint: 'Mille pièces d’or.' },
        { id: 'supplies', label: 'Torches et éclats', hint: 'Trois torches, cinq éclats de boss, cinq éclats de stabilité.' },
        { id: 'unique', label: 'Pièce unique', hint: 'Une pièce de l’arsenal flamboyant des Enfers, pour ta classe — et de quoi la forger.' },
        { id: 'reveal', label: 'Dévoiler l’étage', hint: 'Toute la carte devient connue.' },
        { id: 'clear', label: 'Vider l’étage', hint: 'Plus aucun monstre de base : il ne reste que le boss.' },
        { id: 'boss', label: 'Vaincre le boss', hint: 'Le boss de l’étage tombe, la sortie s’ouvre.' },
        { id: 'duelist', label: 'Duel des mèches', hint: 'Le Boutefeu apparaît à côté de toi, prêt pour une partie.' },
      ],
    },
    {
      title: 'Bestiaire',
      tools: [
        { id: 'zone:boss_bone_emperor', label: 'Empereur des os', hint: 'Recrée les Catacombes. Le Chœur des damnés ouvre le combat.' },
        { id: 'zone:boss_crypt_warden', label: 'Gardien des cryptes', hint: 'Recrée les Cryptes. Le Dernier glas ouvre le combat.' },
        { id: 'ice-golem', label: 'Golem de glace', hint: 'Recrée les Abysses de cristal et dévoile la carte avec un Golem de glace.' },
      ],
    },
    {
      title: 'Combat tactique',
      tools: [
        { id: 'tactic:crystal', label: 'Briser la posture', hint: 'Un cristal et un golem à faire vaciller.' },
        { id: 'tactic:pillar', label: 'Cibler le golem', hint: 'Brise sa carapace ou fais tomber le pilier.' },
        { id: 'tactic:barrel', label: 'Ennemis solidaires', hint: 'Un garde et un mage défendent le golem près du tonneau.' },
      ],
    },
  ]
}

/**
 * Lance l'outil `id` pour le joueur `pid`. `ctx` : { engine, run, pid }. Rend { ok, message } — le
 * message dit ce qui a été fait, ou pourquoi rien ne l'a été.
 */
export function runTestTool(ctx, id) {
  const { engine, run, pid } = ctx
  const me = run.players?.[pid]
  if (!me) return fail('Aucune campagne en cours.')
  if (run.combats?.length) return fail('Pas pendant un combat.')
  const [family, name] = String(id).split(':')
  const many = engine.isGroupCampaign(run)

  if (family === 'trap' && ['arrow', 'boulder'].includes(name)) {
    let target
    const state = rerollFloor(ctx, MAP_ORDER[2], floor => {
      target = floor.traps.find(t => t.type === name && standNear(ctx, t, 1, { exact: true }))
      return Boolean(target)
    })
    if (!state) return fail('Aucun couloir libre sur cet étage.')
    const side = target.x > me.position.x ? 'à droite' : target.x < me.position.x ? 'à gauche' : target.y > me.position.y ? 'en bas' : 'en haut'
    return ok(`Dalle juste ${side}.`)
  }
  if (id === 'switchback') {
    const state = rerollFloor(ctx, MAP_ORDER[15], floor => {
      const rock = floor.obstacles.find(o => o.kind === 'rock' && o.lane.length > 3)
      return rock && standNear(ctx, rock)
    })
    return state ? ok('Rigole à deux virages.') : fail('Rigole introuvable.')
  }
  if (id === 'paving') {
    const state = rerollFloor(ctx, MAP_ORDER[15], floor => floor.puzzles.some(puzzle =>
      puzzle.plates.length === 3 && standNear(ctx, { x: puzzle.rune[0], y: puzzle.rune[1] })))
    return state ? ok('Trois plaques près de la rune.') : fail('Dallage introuvable.')
  }

  if (id === 'wardrobe' || id === 'gearGallery') return { ...ok('Arsenal ouvert.'), openWardrobe: true, gallery: id === 'gearGallery' }
  if (id === 'atlas') {
    if (me.phase === 'hub') return fail('Rejoins un étage pour ouvrir la carte.')
    return { ...ok('Plan de l’étage ouvert.'), openAtlas: true }
  }

  if (family === 'zone') {
    const mapId = name === 'boss_bone_emperor' ? 'whispering_catacombs' : name === 'boss_crypt_warden' ? 'crypts_descendantes' : null
    if (!mapId) return fail('Boss inconnu.')
    const match = enemy => enemy.templateId === name && enemy.alive
    const state = rerollFloor(ctx, mapId, floor => floor.enemies.some(match))
    if (!state) return fail('Ce boss est introuvable.')
    const boss = state.enemies.find(match)
    boss.step = 1
    revealAll(ctx)
    standNear(ctx, boss, 2)
    return ok('Le boss prépare son attaque de zone dès le premier tour.')
  }

  if (family === 'tactic' && ['crystal', 'pillar', 'barrel'].includes(name)) {
    const floor = rerollFloor(ctx, MAP_ORDER[7], state => state.enemies.filter(e => !e.isBoss && e.alive).length >= 3)
    if (!floor) return fail('Aucune salle disponible.')
    const [target, guard, mage] = floor.enemies.filter(e => !e.isBoss && e.alive)
    Object.assign(target, { templateId: 'crystal_golem', currentHp: 220, shaken: true })
    standNear(ctx, target)
    engine.syncVitals(run, pid, true)
    engine.startCombat(run, pid, target)
    const battle = engine.combatOf(run, pid)
    if (!battle) return fail('Combat indisponible.')
    battle.scenery = name
    if (name === 'crystal') battle.posture = 2
    if (name === 'barrel') {
      battle.enemyHp = Math.ceil(battle.enemyHp * 0.55)
      for (const [other, templateId] of [[guard, 'bone_guard'], [mage, 'crypt_mage']]) {
        other.templateId = templateId
        engine.addFoe(run, pid, battle, other)
      }
    }
    return ok('Le golem entre en scène.')
  }
  if (id === 'ice-golem') {
    const state = rerollFloor(ctx, 'crystal_abyss', floor =>
      floor.enemies.some(enemy => enemy.templateId === 'crystal_golem' && enemy.alive))
    if (!state) return fail('Aucun golem sur cet étage.')
    revealAll(ctx)
    return ok('Un Golem de glace rôde dans les Abysses de cristal.')
  }

  if (family === 'mod') {
    const def = engine.FLOOR_MODIFIERS[name]
    if (!def) return fail('Règle inconnue.')
    const state = rerollFloor(ctx, progressionMap(run, pid), (floor) => floor.modifiers.includes(name))
    if (!state) return fail('Le hasard n’a pas voulu : réessaie.')
    // cette règle seule, pour bien la voir (ce qui est déjà posé — pièges, marchand — reste)
    state.modifiers = [name]
    if (name !== 'thick_mist') delete state.storm
    if (name !== 'night' && name !== 'thick_mist' && name !== 'stalkers') revealAll(ctx)
    return ok(`${def.name} : ${def.text}`)
  }

  if (family === 'event') {
    const def = engine.FLOOR_EVENTS[name]
    if (!def || name === 'mist') return fail('Événement inconnu.')
    const state = rerollFloor(ctx, progressionMap(run, pid), (floor) => floor.event?.kind === name, (counters) => {
      counters.eventBag = [name]
    })
    if (!state) return fail('Le hasard n’a pas voulu : réessaie.')
    state.modifiers = []
    delete state.storm
    revealAll(ctx)
    const event = state.event
    const target = name === 'elite' ? state.enemies.find((enemy) => enemy.id === event.enemyId)
      : name === 'sleepers' ? state.enemies.find((enemy) => enemy.asleep)
        : name === 'treasure' ? event.clues[0]
          : state.npcs.find((npc) => npc.id === event.npcId)
    if (target) standNear(ctx, target, name === 'elite' || name === 'sleepers' ? 3 : name === 'treasure' ? 2 : 1)
    return ok(`${def.name} : ${def.text}`)
  }

  if (family === 'coop' || id === 'snare' || id === 'twin') {
    if (!many) return fail('Il faut au moins deux joueurs dans la campagne.')
    if (id === 'twin') {
      const state = rerollFloor(ctx, MAP_ORDER[3], (floor) => floor.enemies.filter((enemy) => enemy.isBoss && enemy.alive).length >= 2)
      if (!state) return fail('Le hasard n’a pas voulu : réessaie.')
      revealAll(ctx)
      return ok('Deux boss gardent cette carte : il faut vaincre les deux pour ouvrir la sortie.')
    }
    if (id === 'snare') {
      // (un étage où l'on tient sur une case voisine du piège : le message dit « juste à côté »)
      const besideSnare = (floor) => {
        const trap = floor.traps.find((entry) => entry.type === 'snare')
        return Boolean(trap) && standNear(ctx, trap, 1, { exact: true })
      }
      const state = rerollFloor(ctx, progressionMap(run, pid, 0), besideSnare)
      if (!state) return fail('Le hasard n’a pas voulu : réessaie.')
      state.modifiers = []
      delete state.storm
      revealAll(ctx)
      const trap = state.traps.find((entry) => entry.type === 'snare')
      standNear(ctx, trap, 1, { exact: true })
      const side = trap.x > me.position.x ? 'à droite' : trap.x < me.position.x ? 'à gauche' : trap.y > me.position.y ? 'en bas' : 'en haut'
      return ok(`Piège à mâchoires : il est sur la case juste ${side} de toi. Marche dessus, puis fais venir un allié.`)
    }
    const def = engine.COOP_CHALLENGES[name]
    if (!def) return fail('Défi inconnu.')
    const state = rerollFloor(ctx, progressionMap(run, pid, 0), (floor) => floor.coop?.kind === name)
    if (!state) return fail('Le hasard n’a pas voulu : réessaie.')
    state.modifiers = []
    delete state.storm
    revealAll(ctx)
    standNear(ctx, state.coop.gate)
    return ok(`${def.name} : ${def.text}`)
  }

  if (id === 'assembled') {
    for (const mapId of [...new Set([progressionMap(run, pid), ...MAP_ORDER.slice(1, 7)])]) {
      const map = MAPS[mapId]
      if (!map?.exit || map.noVariants || map.leverPuzzle || (map.levers ?? []).length) continue
      const state = rerollFloor(ctx, mapId, (floor) => Array.isArray(floor.assembled))
      if (!state) continue
      revealAll(ctx)
      return ok(`Étage assemblé à partir de quatre salles : ${state.assembled.join(', ')}.`)
    }
    return fail('Aucun étage n’a pu être assemblé : réessaie.')
  }

  if (id === 'cache') {
    const mapId = [progressionMap(run, pid), ...MAP_ORDER.slice(1, 7)].find((entry) => !(MAPS[entry].levers ?? []).length)
    const state = rerollFloor(ctx, mapId, (floor) => (floor.cacheLevers ?? []).length > 0)
    if (!state) return fail('Le hasard n’a pas voulu : réessaie.')
    standNear(ctx, state.cacheLevers[0])
    return ok('Cache secrète : le levier est à côté de toi. Actionne-le, il te dira où sort le coffre.')
  }

  if (id === 'forge') {
    const mapId = MAP_ORDER[Math.max(4, Math.min(MAP_ORDER.indexOf(me.mapId), MAP_ORDER.length - 2))]
    const state = rerollFloor(ctx, mapId, (floor) => floor.npcs.some((npc) => npc.role === 'runic_forge'), (counters) => {
      counters.runicForgeSeen = true
      counters.sinceRunicForge = 5
    })
    if (!state) return fail('Le hasard n’a pas voulu : réessaie.')
    standNear(ctx, state.npcs.find((npc) => npc.role === 'runic_forge'))
    return ok('Forge runique : elle est à côté de toi. On y reforge les éclats.')
  }

  if (id === 'keeper') {
    if (MAPS[me.mapId]?.isSecret || MAPS[me.mapId]?.isSecretRoom) engine.navigateToMap(run, pid, 'return')
    const group = movers(engine, run, pid)
    for (let attempt = 0; attempt < 6; attempt += 1) {
      run.world.spawnCounters ??= {}
      // (pour l'essai : Cerbère n'est pas « déjà vaincu », et le Passeur est dû)
      run.world.spawnCounters.hellDone = false
      run.world.spawnCounters.sinceHellKeeper = 10
      const zone = engine.generateProceduralSecretDungeon(run, pid)
      for (const player of group) engine.navigateToMap(run, player.id, zone)
      const state = run.world.maps[zone]
      const keeper = state?.npcs.find((npc) => npc.role === 'hell_keeper')
      if (!keeper) continue
      revealAll(ctx)
      standNear(ctx, keeper)
      return ok(`${keeper.name} t’attend dans cette zone secrète. Parle-lui : une seule tentative pour son énigme.`)
    }
    return fail('Le Passeur ne s’est pas montré : réessaie.')
  }

  if (family === 'hell') {
    // 'hell' tout court : Cerbère intact ; 'hell:2', 'hell:3', 'hell:end' : au bord de sa phase suivante
    const step = name === undefined ? null : { 2: 0, 3: 1, end: 2, rain: 1, rain3: 2 }[name]
    if (step === undefined) return fail('Outil inconnu.')
    if (MAPS[me.mapId]?.isSecret || MAPS[me.mapId]?.isSecretRoom) engine.navigateToMap(run, pid, 'return')
    const group = movers(engine, run, pid)
    const hall = engine.generateHellHall(run, pid)
    for (const player of group) engine.navigateToMap(run, player.id, hall)
    revealAll(ctx)
    const cerberus = run.world.maps[hall].enemies.find((enemy) => enemy.isBoss)
    if (step === null || !cerberus) {
      return ok('Salle des Enfers : Cerbère garde la sortie. Le portail derrière toi permet de rebrousser chemin.')
    }
    cerberus.phase = step
    if (name === 'rain') {
      return ok('Salle des Enfers : Cerbère est dans sa deuxième phase, en pleine forme. Il annonce sa pluie de météores dès son premier tour.')
    }
    if (name === 'rain3') {
      // (la pluie est la deuxième attaque de sa dernière rotation : il la reprend à ce pas)
      cerberus.step = 1
      return ok('Salle des Enfers : Cerbère est dans sa dernière phase, en pleine forme. Il annonce sa pluie la plus dure dès son premier tour.')
    }
    cerberus.currentHp = 1
    return ok(step === 2
      ? 'Salle des Enfers : Cerbère est dans sa dernière phase, à bout de souffle. Un coup et il tombe.'
      : `Salle des Enfers : Cerbère est à bout de souffle. Ton premier coup ouvre sa phase ${step + 2}.`)
  }

  if (family === 'camp') {
    const camp = run.world.camp
    if (!camp) return fail('Cette campagne n’a pas encore de campement : recharge-la.')
    if (name === 'artisans') {
      const waiting = Object.values(BUILDINGS).filter((def) => def.artisan && engine.buildingLevelOf(run, def.id) < 1)
      for (const def of waiting) engine.unlockBuilding(run, def.id)
      return ok(waiting.length ? `Ouverts : ${waiting.map((def) => def.name).join(', ')}.` : 'Tous les artisans sont déjà au campement.')
    }
    if (name === 'up') {
      const raised = []
      for (const def of Object.values(BUILDINGS)) {
        const building = camp.buildings[def.id]
        // (un bâtiment à artisan attend son artisan : il ne se bâtit pas)
        if (!building || building.level >= def.maxLevel || (building.level < 1 && !def.build)) continue
        building.level += 1
        building.paid = {}
        raised.push(`${def.name} ${building.level}`)
      }
      return ok(raised.length ? `Niveaux : ${raised.join(', ')}.` : 'Aucun bâtiment ouvert ne peut monter plus haut.')
    }
    if (name === 'mats') {
      const wanted = new Set(Object.values(BUILDINGS).flatMap((def) => Object.values(def.levels).flatMap((level) => Object.keys(level.cost ?? {}))))
      for (const material of wanted) me.materials[material] = (me.materials[material] ?? 0) + (material === 'boss_shard' ? 3 : 30)
      return ok('Trente de chaque matériau de chantier, et trois éclats de boss.')
    }
    if (name === 'stones') {
      for (const rarity of REFORGE_RULES.rarities) me.materials[reforgeStoneKey(rarity)] = (me.materials[reforgeStoneKey(rarity)] ?? 0) + 3
      return ok('Trois pierres de refonte de chaque rareté.')
    }
    if (name === 'trunk') {
      camp.storage.push(engine.buildUniqueItem(run, pid), engine.buildSpiritStone(run, pid, 'rare'), engine.buildSpiritStone(run, pid, 'epic'))
      return ok('Trois objets attendent dans la vieille malle, près de la tente.')
    }
    return fail('Outil inconnu.')
  }

  if (id === 'next') {
    const index = MAP_ORDER.indexOf(me.mapId)
    const target = MAP_ORDER[Math.min(MAP_ORDER.length - 1, Math.max(0, index) + 1)]
    if (target === me.mapId) return fail('C’est déjà la dernière carte.')
    for (const player of movers(engine, run, pid)) engine.navigateToMap(run, player.id, target)
    return ok(`Te voilà sur ${MAPS[target].name}.`)
  }

  if (id === 'heal') {
    engine.syncVitals(run, pid, true)
    return ok('Vie et mana au maximum.')
  }
  if (id === 'level') {
    for (let n = 0; n < 3; n += 1) engine.claimChallengeReward(run, pid, 0, Math.max(1, (me.nextXp ?? 100) - (me.xp ?? 0)))
    engine.syncVitals(run, pid, true)
    return ok(`Niveau ${me.level}.`)
  }
  if (id === 'gold') {
    me.gold += 1000
    return ok('+1000 or.')
  }
  if (id === 'supplies') {
    me.inventory.push({ id: `torche_test_${Date.now()}_${me.inventory.length}`, kind: 'consumable', name: 'Torche runique', effect: 'vision_boost', quantity: 3, rarity: 'common', value: 30, icon: '/assets/Icons/torche-runique.png' })
    me.materials.boss_shard = (me.materials.boss_shard ?? 0) + 5
    me.materials.stability_shard = (me.materials.stability_shard ?? 0) + 5
    return ok('Trois torches, cinq éclats de boss et cinq éclats de stabilité.')
  }
  if (id === 'unique') {
    const relic = engine.buildUniqueItem(run, pid)
    me.inventory.push(relic)
    me.gold += 5000
    for (const material of ['ore', 'boss_shard', 'obsidian_fragment', 'stability_shard']) me.materials[material] = (me.materials[material] ?? 0) + 20
    return ok(`${relic.name} dans ton sac, avec 5000 or et vingt de chaque matériau de forge.`)
  }
  const state = run.world.maps[me.mapId]
  if (id === 'reveal') {
    revealAll(ctx)
    return ok('Tout l’étage est dévoilé.')
  }
  if (id === 'clear') {
    for (const enemy of state.enemies) if (!enemy.isBoss) enemy.alive = false
    return ok('Plus aucun monstre de base sur l’étage.')
  }
  if (id === 'duelist') {
    if (me.phase === 'hub') return fail('Rejoins un étage pour y faire venir le Boutefeu.')
    const taken = (x, y) =>
      [...state.npcs, ...state.chests, ...state.resources, ...(state.obstacles ?? []), ...state.enemies.filter((enemy) => enemy.alive)].some((entry) => entry.x === x && entry.y === y) ||
      Object.values(run.players).some((player) => player.mapId === me.mapId && player.position?.x === x && player.position?.y === y)
    const spots = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]
      .map(([dx, dy]) => ({ x: me.position.x + dx, y: me.position.y + dy }))
      .filter((spot) => state.tiles[spot.y]?.[spot.x] === '.' && !taken(spot.x, spot.y))
    if (!spots.length) return fail('Pas de place à côté de toi : fais un pas et recommence.')
    state.npcs = state.npcs.filter((npc) => npc.role !== 'duelist')
    state.npcs.push({ id: `duelist-test-${Date.now().toString(36)}`, name: DUELIST.name, role: 'duelist', portrait: DUELIST.portrait, dialogue: DUELIST.dialogue, completedBy: [], x: spots[0].x, y: spots[0].y })
    return ok(`${DUELIST.name} t’attend à côté de toi.`)
  }
  if (id === 'boss') {
    for (const enemy of state.enemies) if (enemy.isBoss) enemy.alive = false
    state.bossDefeated = true
    return ok('Le boss est tombé : la sortie est ouverte.')
  }
  return fail('Outil inconnu.')
}
