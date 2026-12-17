/**
 * Le jeu à plusieurs : la session de l'hôte et celle d'un invité.
 *
 * L'hôte est le seul à faire tourner le moteur. Un invité lui envoie ses intentions (« act » :
 * le nom d'une fonction du moteur et ses arguments), l'hôte les exécute au nom du personnage de
 * l'invité et renvoie le résultat ; il diffuse à tous les changements de la campagne (« patch »)
 * et ce qui se passe tout seul dans le monde (« events »).
 *
 * Messages (JSON) :
 *   invité → hôte   hello { proto, build, device, name }
 *                   claim { pid } | claim { create: { name, classId } } | claim { sheet } (son propre personnage)
 *                   act { id, name, args }   resync   ping { at }   bye
 *   hôte → invité   campaign { info, characters, canCreate }   welcome { pid, seq, state }   refuse { reason }
 *                   patch { seq, ops }   events { list }   result { id, value, error }   pong { at }
 *                   roster { players }   notice { text }   bye { reason }
 */
import { applyOps, copyValue, diffState } from './patch.js'
import { newRoomCode } from './transports.js'

/**
 * 2 : l'état des PNJ est par joueur (`metBy`, `completedBy`…).
 * 3 : en combat de groupe, un seul joueur a la main à la fois (`turnOf`, `order`) ; avis d'échange.
 * Hôte et invités doivent lire la campagne pareil : une autre version est refusée poliment.
 */
export const PROTOCOL = 5

/** Taille au-delà de laquelle une fiche de personnage reçue d'un invité n'est même pas examinée. */
const SHEET_MAX_CHARS = 400000

/** La fiche envoyée par un invité, si elle a une taille raisonnable ; sinon null. */
function sheetOf(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }
  try {
    return JSON.stringify(value).length <= SHEET_MAX_CHARS ? value : null
  } catch {
    return null
  }
}

/** Ce que l'hôte ne diffuse pas : ses minuteurs, et le temps de jeu qui change à chaque instant. */
const NOT_SHARED = ['clock', 'metadata.playTimeMs']

/**
 * Les fonctions du moteur qu'un invité peut demander, toutes de la forme fn(run, pid, …) : le
 * personnage qui agit est toujours celui de l'invité, jamais un autre.
 */
export const GUEST_ACTIONS = new Set([
  'attemptMove',
  'usePortalAtPosition',
  'activateLever',
  'freeAlly',
  'useConsumable',
  'craftItem',
  'skipCombatIntro',
  'skipBossCinematic',
  'answerQte', 'useFieldSkill',
  'enterHub',
  'navigateToMap',
  'startNextLevel',
  'upgradeItem',
  'upgradeItemRarity',
  'insertSpiritStone',
  'removeSpiritStone',
  'identifySpiritStone',
  'addSocketToItem',
  'startHarvest',
  'stopHarvest',
  'placeBomb',
  'igniteBarrel',
  'useObstacle',
  'resetPuzzle',
  'upgradeTool',
  'openNearbyChest',
  'claimChallengeReward',
  'performChallengeRoll',
  'startTwentyOne',
  'playTwentyOne',
  'leaveTwentyOne',
  'buyWanderingItem',
  'answerNpcRiddle',
  'turnInQuest',
  'healAtNpc',
  'buyConsumable',
  'activateLunarShrine',
  'resetPassiveTree',
  'acceptQuest',
  'playerUseSkill',
  'playerNormalAttack',
  'fleeCombat',
  'endPlayerTurn',
  'equipItem',
  'unequipItem',
  'sellItem',
  'recycleItem',
  'unlockPassive',
  'dismissLevelUpModal',
  'appendLog',
  'clearPendingLoot',
  'markNpcMet',
  'markNpcHintGiven',
  'getWanderingMerchantStock',
  'selectCombatTarget',
  'selectHealTarget',
  'cookRation',
  'resurrectAlly',
  'giveUpAfterDeath',
  'takeFromLootBag',
  'proposeGroupTravel',
  'answerGroupTravel',
  'cancelGroupTravel',
  'giveToAlly',
  'sendChat',
  'freePrisoner',
  'interruptRitual',
  'defendAltar',
  'helpArtisan',
  'contributeToBuilding',
  'takeStoredItem',
  'reforgeItem',
  'chooseReforge',
  'startDuel',
  'finishDuel',
  'sellMaterial',
])

/** Ce qui désigne une chose de la carte voyage par ses coordonnées : l'hôte retrouve la sienne. */
function resolveArgs(engine, run, pid, name, args) {
  if (name === 'openNearbyChest' || name === 'startHarvest') {
    const target = args[0]
    if (target && typeof target === 'object') {
      const state = engine.currentMapState(run, pid)
      const list = name === 'openNearbyChest' ? state.chests : state.resources
      args[0] = list.find((entry) => entry.x === target.x && entry.y === target.y) ?? null
    } else {
      args[0] = null
    }
  }
  if (name === 'appendLog') {
    args[0] = String(args[0] ?? '').slice(0, 300)
  }
  if (name === 'selectHealTarget') {
    // l'identifiant d'un allié, rien d'autre
    args[0] = String(args[0] ?? '').slice(0, 80)
    args.length = 1
  }
  if (name === 'cookRation') args.length = 0
  if (name === 'identifySpiritStone') {
    // la pierre, et la façon de la lire : contre de l'expérience (chez le PNJ) ou avec une loupe
    args[0] = String(args[0] ?? '').slice(0, 80)
    args[1] = args[1] === 'loupe' ? 'loupe' : 'xp'
    args.length = 2
  }
  if (name === 'igniteBarrel' || name === 'useObstacle' || name === 'resetPuzzle' || name === 'useFieldSkill' || name === 'upgradeTool' || name === 'helpArtisan' || name === 'contributeToBuilding' || name === 'takeStoredItem') {
    // un identifiant, rien d'autre
    args[0] = String(args[0] ?? '').slice(0, 80)
    args.length = 1
  }
  if (name === 'reforgeItem') {
    // la pièce, la rareté de la pierre, et le bonus à garder s'il y en a un
    const lock = typeof args[2] === 'string' ? args[2].slice(0, 80) : null
    args[0] = String(args[0] ?? '').slice(0, 80)
    args[1] = String(args[1] ?? '').slice(0, 20)
    args[2] = lock
    args.length = 3
  }
  if (name === 'startDuel') {
    // le Boutefeu, rien d'autre
    args[0] = String(args[0] ?? '').slice(0, 80)
    args.length = 1
  }
  if (name === 'finishDuel') {
    // gagné ou perdu, rien d'autre
    args[0] = args[0] === true
    args.length = 1
  }
  if (name === 'chooseReforge') {
    // le premier tirage ou le second, rien d'autre
    args[0] = args[0] === 1 ? 1 : 0
    args.length = 1
  }
  if (name === 'sellMaterial') {
    // un matériau, un nombre entier d'unités
    const material = typeof args[0] === 'string' ? args[0].slice(0, 80) : ''
    const quantity = Math.floor(Number(args[1]))
    args.length = 0
    args.push(material, Number.isFinite(quantity) ? quantity : 0)
  }
  if (name === 'placeBomb') args.length = 0
  if (name === 'attemptMove') {
    // un pas, d'une case, dans une des quatre directions : rien d'autre ne vient d'un invité
    const dx = Math.sign(Number(args[0]) || 0)
    const dy = dx ? 0 : Math.sign(Number(args[1]) || 0)
    // (`pull` : il recule en tenant le bloc qui est dans son dos — vrai ou faux, rien d'autre)
    const pull = args[2]?.pull === true
    args.length = 0
    // (`paced` : la cadence de marche du moteur vaut pour chaque invité, quoi qu'envoie son écran)
    args.push(dx, dy, { deferPortalTransition: true, paced: true, ...(pull ? { pull: true } : {}) })
  }
  if (name === 'proposeGroupTravel') {
    // deux destinations seulement : le campement, ou la carte suivante
    const to = args[0] === 'hub' ? 'hub' : 'next'
    args.length = 0
    args.push(to)
  }
  if (name === 'claimChallengeReward') {
    // pas plus que ce qu'un défi aux dés peut rapporter
    args[0] = Math.max(0, Math.min(200, Math.floor(Number(args[0]) || 0)))
    args[1] = Math.max(0, Math.min(250, Math.floor(Number(args[1]) || 0)))
  }
  return args
}

const cleanName = (text, fallback = 'Aventurier') =>
  String(text ?? '')
    .replace(/[\u0000-\u001f<>]/g, '')
    .trim()
    .slice(0, 24) || fallback

/* ── Hôte ───────────────────────────────────────────────────────────────────────────────── */

/**
 * Session d'hôte. `getRun()` rend la campagne vivante, `hostPid()` le personnage de l'hôte, `raw(objet)`
 * l'objet sans enveloppe réactive (Vue), pour comparer vite. Les rappels :
 *   onChange()                  la liste des invités a changé (pour l'affichage)
 *   beforeGuestAction(pid, name)      une intention d'invité va être exécutée (donner l'heure au moteur)
 *   onGuestAction(pid, name, value)   une intention d'invité vient d'être exécutée (enregistrer…)
 *   describeCampaign()          { name, difficulty, … } montré à un invité qui arrive
 */
export function createHostSession({ engine, getRun, raw = (value) => value, build, hostPid, describeCampaign, onChange = () => {}, beforeGuestAction = () => {}, onGuestAction = () => {} }) {
  const guests = new Map()
  let room = null
  let base = null
  let seq = 0

  // les copies et les comparaisons lisent la campagne brute (sans la réactivité de l'interface)
  const shared = (run) => {
    const { clock, ...rest } = raw(run)
    void clock
    const copy = copyValue(rest)
    if (copy.metadata) {
      delete copy.metadata.playTimeMs
    }
    return copy
  }

  const send = (guest, message) => guest.peer.send(JSON.stringify(message))
  const seated = () => [...guests.values()].filter((guest) => guest.pid)

  function roster() {
    const run = getRun()
    return seated().map((guest) => ({ pid: guest.pid, name: run?.players?.[guest.pid]?.name ?? guest.name, rtt: guest.rtt ?? null }))
  }

  function broadcast(message) {
    const text = JSON.stringify(message)
    for (const guest of seated()) {
      guest.peer.send(text)
    }
  }

  /** Envoie aux invités ce qui a changé depuis le dernier envoi. */
  function flush() {
    const run = getRun()
    if (!run) {
      return 0
    }
    if (!base) {
      base = shared(run)
      return 0
    }
    if (!seated().length) {
      base = null
      return 0
    }
    const ops = diffState(base, raw(run), { exclude: NOT_SHARED })
    if (!ops.length) {
      return 0
    }
    applyOps(base, ops)
    seq += 1
    broadcast({ t: 'patch', seq, ops })
    return ops.length
  }

  /**
   * Installe un invité sur son personnage. `gather` : il arrive par le salon, donc sur la carte de
   * l'hôte, à l'autre bout (une reconnexion automatique après une coupure le laisse où il était).
   */
  function seat(guest, pid, { gather = true } = {}) {
    const run = getRun()
    for (const other of guests.values()) {
      if (other !== guest && other.pid === pid) {
        // le même personnage revient par un nouveau lien : l'ancien était mort sans le savoir
        other.pid = null
        other.peer.close()
      }
    }
    const player = run.players[pid]
    player.device = guest.device
    if (gather && !player.away) {
      // revenu par le salon avant que l'hôte ait vu tomber son ancien lien : c'est tout de même une
      // arrivée — il quitte ce qu'il faisait (un combat, comme une fuite) et rejoint l'hôte
      engine.setPlayerPresence(run, pid, false)
    }
    engine.setPlayerPresence(run, pid, true, gather ? { join: hostPid() } : {})
    // les autres reçoivent l'arrivée ; le nouveau venu reçoit tout, à jour
    flush()
    guest.pid = pid
    base = base ?? shared(run)
    send(guest, { t: 'welcome', pid, seq, state: base })
    broadcast({ t: 'roster', players: roster() })
    onChange()
  }

  function hello(guest, message) {
    if (message.proto !== PROTOCOL || message.build !== build) {
      send(guest, { t: 'refuse', reason: 'Vous n’avez pas la même version du jeu que l’hôte : mettez-le à jour des deux côtés.' })
      setTimeout(() => guest.peer.close(), 500)
      return
    }
    const run = getRun()
    guest.device = String(message.device ?? '').slice(0, 80)
    guest.name = cleanName(message.name)
    if (!run) {
      send(guest, { t: 'refuse', reason: 'Aucune partie n’est ouverte chez l’hôte.' })
      return
    }
    if (run.metadata?.isTutorial) {
      send(guest, { t: 'refuse', reason: 'L’hôte est dans le tutoriel, qui se joue seul.' })
      return
    }
    const known = ownCharacter(guest)
    if (known && message.resume) {
      // le lien a sauté puis revient tout seul : on reprend où l'on était, sans rien demander
      seat(guest, known.id, { gather: false })
      return
    }
    // arrivée par le salon : le joueur choisit — son personnage de cette campagne s'il en a un (`mine`),
    // un personnage sans joueur, le sien venu de sa propre sauvegarde, ou un nouveau
    const taken = new Set(seated().filter((other) => other.device !== guest.device).map((other) => other.pid))
    const characters = run.playerOrder
      .filter((id) => id !== hostPid())
      .map((id) => run.players[id])
      .filter((player) => !taken.has(player.id))
      .map((player) => ({ pid: player.id, name: player.name, classId: player.classId, level: player.level }))
    send(guest, {
      t: 'campaign',
      info: describeCampaign(),
      characters,
      mine: known?.id ?? null,
      canCreate: run.playerOrder.length < engine.MAX_PLAYERS,
    })
  }

  /** Le personnage que cet appareil a déjà dans la campagne (hors celui de l'hôte), ou null. */
  function ownCharacter(guest) {
    const run = getRun()
    if (!guest.device || !run) {
      return null
    }
    return run.playerOrder.map((id) => run.players[id]).find((player) => player.device === guest.device && player.id !== hostPid()) ?? null
  }

  /**
   * Le joueur arrive avec un autre personnage que celui qu'il avait ici : l'ancien n'est plus le sien.
   * Il reste dans la campagne, endormi, et n'importe qui peut le reprendre.
   */
  function releaseOwnCharacter(guest) {
    const run = getRun()
    const previous = ownCharacter(guest)
    if (!previous) {
      return
    }
    for (const other of guests.values()) {
      if (other !== guest && other.pid === previous.id) {
        other.pid = null
        other.peer.close()
      }
    }
    engine.setPlayerPresence(run, previous.id, false)
    previous.device = null
  }

  function claim(guest, message) {
    const run = getRun()
    if (guest.pid || !guest.device || !run) {
      return
    }
    if (message.pid) {
      const player = run.players[message.pid]
      // un ancien lien du même appareil ne bloque pas : seat() le ferme
      const taken = seated().some((other) => other.pid === message.pid && other.device !== guest.device)
      if (!player || message.pid === hostPid() || taken) {
        send(guest, { t: 'refuse', reason: 'Ce personnage n’est pas disponible.' })
        return
      }
      if (ownCharacter(guest)?.id !== player.id) {
        releaseOwnCharacter(guest)
      }
      seat(guest, player.id)
      return
    }
    if (run.playerOrder.length >= engine.MAX_PLAYERS) {
      send(guest, { t: 'refuse', reason: 'La campagne est complète (quatre personnages) : reprends un personnage existant.' })
      return
    }
    let created = null
    if (message.sheet !== undefined) {
      // son propre personnage, venu de sa sauvegarde : la fiche est vérifiée et nettoyée par le moteur
      const sheet = sheetOf(message.sheet)
      const problems = sheet ? (engine.sheetProblems?.(sheet) ?? ['fiche illisible']) : ['fiche trop lourde']
      if (problems.length) {
        send(guest, { t: 'refuse', reason: `Ce personnage ne peut pas rejoindre la partie (${problems[0]}).` })
        return
      }
      releaseOwnCharacter(guest)
      created = engine.addPlayer(run, { join: hostPid(), sheet })
    } else {
      const wanted = message.create ?? {}
      releaseOwnCharacter(guest)
      created = engine.addPlayer(run, { name: cleanName(wanted.name, guest.name), classId: String(wanted.classId ?? ''), join: hostPid() })
    }
    if (!created) {
      send(guest, { t: 'refuse', reason: 'La campagne est complète.' })
      return
    }
    // un nouveau venu dans une campagne avancée n'arrive pas au niveau 1
    engine.catchUpLevel?.(run, created.id)
    // déjà posé sur la carte de l'hôte par addPlayer
    seat(guest, created.id, { gather: false })
  }

  function act(guest, message) {
    const reply = (value, error = null) => {
      flush()
      send(guest, { t: 'result', id: message.id, value: copyValue(value) ?? null, error })
    }
    const run = getRun()
    const name = String(message.name ?? '')
    if (!guest.pid || !run?.players?.[guest.pid]) {
      reply(null, 'Pas de personnage.')
      return
    }
    if (!GUEST_ACTIONS.has(name) || typeof engine[name] !== 'function') {
      reply(null, 'Action inconnue.')
      return
    }
    const args = resolveArgs(engine, run, guest.pid, name, Array.isArray(message.args) ? copyValue(message.args.slice(0, 6)) : [])
    let value
    try {
      beforeGuestAction(guest.pid, name)
      value = engine[name](run, guest.pid, ...args)
    } catch (error) {
      console.error('[coop] action refusée', name, error)
      reply(null, 'Action impossible.')
      return
    }
    onGuestAction(guest.pid, name, value)
    reply(value)
  }

  function leave(guest) {
    guests.delete(guest.peer.id)
    const run = getRun()
    if (guest.pid && run?.players?.[guest.pid] && !seated().some((other) => other.pid === guest.pid)) {
      engine.setPlayerPresence(run, guest.pid, false)
      onGuestAction(guest.pid, 'left', null)
    }
    broadcast({ t: 'roster', players: roster() })
    onChange()
  }

  function accept(peer) {
    const guest = { peer, pid: null, device: '', name: '', rtt: null }
    guests.set(peer.id, guest)
    peer.onmessage = (text) => {
      let message
      try {
        message = JSON.parse(text)
      } catch {
        return
      }
      if (!message || typeof message.t !== 'string') {
        return
      }
      if (message.t === 'hello') hello(guest, message)
      else if (message.t === 'claim') claim(guest, message)
      else if (message.t === 'act') act(guest, message)
      else if (message.t === 'resync' && guest.pid) {
        flush()
        send(guest, { t: 'welcome', pid: guest.pid, seq, state: base ?? shared(getRun()) })
      } else if (message.t === 'ping') {
        guest.rtt = typeof message.rtt === 'number' ? message.rtt : guest.rtt
        send(guest, { t: 'pong', at: message.at })
      } else if (message.t === 'bye') peer.close()
    }
    peer.onclose = () => leave(guest)
    onChange()
  }

  return {
    get code() {
      return room?.code ?? null
    },
    get open() {
      return Boolean(room)
    },
    guests: () => roster(),
    async open(transport) {
      if (room) {
        return room.code
      }
      let lastError = null
      for (let attempt = 0; attempt < 4 && !room; attempt += 1) {
        const code = newRoomCode()
        try {
          room = await transport.host(code)
          room.code = code
        } catch (error) {
          lastError = error
          if (error?.code !== 'taken') {
            break
          }
        }
      }
      if (!room) {
        throw lastError ?? new Error('Impossible d’ouvrir le salon.')
      }
      room.onpeer = accept
      base = null
      onChange()
      return room.code
    },
    flush,
    /** Ce que le monde a fait tout seul (tickWorld) : les invités l'animent. */
    shareEvents(list) {
      if (!list.length || !seated().length) {
        return
      }
      flush()
      broadcast({ t: 'events', list: copyValue(list) })
    },
    notice(text) {
      broadcast({ t: 'notice', text: String(text).slice(0, 200) })
    },
    close(reason = 'L’hôte a fermé la partie.') {
      for (const guest of [...guests.values()]) {
        try {
          send(guest, { t: 'bye', reason })
        } catch {
          // lien déjà tombé
        }
        guest.peer.close()
      }
      guests.clear()
      room?.close()
      room = null
      base = null
      onChange()
    },
  }
}

/* ── Invité ─────────────────────────────────────────────────────────────────────────────── */

/**
 * Session d'invité. Les rappels :
 *   onCampaign({ info, characters, canCreate })   choisir son personnage → session.claim(…)
 *   onWelcome(pid, state)        la campagne entière, au début ou après une resynchronisation
 *   onPatch(ops)                 des changements à appliquer à la campagne
 *   onEvents(list)               ce que le monde a fait tout seul, à animer
 *   onRoster(players)            qui est là
 *   onStatus(status, detail)     'connecting' | 'choosing' | 'playing' | 'reconnecting' | 'refused' | 'closed' | 'lost'
 *   onNotice(text)
 */
export function createGuestSession({ transport, code, device, name, build, ...hooks }) {
  const call = (hook, ...args) => hooks[hook]?.(...args)
  const pending = new Map()
  let peer = null
  let pid = null
  let seq = 0
  let nextId = 1
  let closedByUs = false
  let pingTimer = null
  let rtt = null

  const send = (message) => peer?.send(JSON.stringify(message))

  function failPending(reason) {
    for (const entry of pending.values()) {
      clearTimeout(entry.timer)
      entry.reject(new Error(reason))
    }
    pending.clear()
  }

  function onMessage(text) {
    let message
    try {
      message = JSON.parse(text)
    } catch {
      return
    }
    switch (message?.t) {
      case 'campaign':
        call('onStatus', 'choosing')
        call('onCampaign', message)
        break
      case 'welcome':
        pid = message.pid
        seq = message.seq
        call('onWelcome', pid, message.state)
        call('onStatus', 'playing')
        break
      case 'patch':
        if (!pid) {
          return
        }
        if (message.seq !== seq + 1) {
          send({ t: 'resync' })
          return
        }
        seq = message.seq
        call('onPatch', message.ops)
        break
      case 'events':
        call('onEvents', message.list ?? [])
        break
      case 'result': {
        const entry = pending.get(message.id)
        if (entry) {
          pending.delete(message.id)
          clearTimeout(entry.timer)
          if (message.error) entry.resolve({ ok: false, reason: message.error })
          else entry.resolve(message.value)
        }
        break
      }
      case 'roster':
        call('onRoster', message.players ?? [])
        break
      case 'pong':
        rtt = Math.round(performance.now() - message.at)
        call('onLatency', rtt)
        break
      case 'notice':
        call('onNotice', message.text)
        break
      case 'refuse':
        closedByUs = true
        call('onStatus', 'refused', message.reason)
        peer?.close()
        break
      case 'bye':
        closedByUs = true
        call('onStatus', 'closed', message.reason)
        peer?.close()
        break
      default:
    }
  }

  async function connect(attempts = 1) {
    let lastError = null
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      try {
        peer = await transport.join(code)
        break
      } catch (error) {
        lastError = error
        peer = null
        if (attempt + 1 < attempts) {
          await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)))
        }
      }
    }
    if (!peer) {
      throw lastError ?? new Error('Connexion impossible.')
    }
    peer.onmessage = onMessage
    peer.onclose = () => {
      clearInterval(pingTimer)
      failPending('Connexion perdue.')
      if (closedByUs) {
        return
      }
      call('onStatus', 'reconnecting')
      reconnect()
    }
    // resume : on était déjà en jeu, c'est une reconnexion après une coupure (pas un passage par le salon)
    send({ t: 'hello', proto: PROTOCOL, build, device, name, resume: Boolean(pid) })
    clearInterval(pingTimer)
    pingTimer = setInterval(() => send({ t: 'ping', at: performance.now(), rtt }), 3000)
    // sous Node (tests), une session oubliée ne retient pas le programme ; sans effet dans un navigateur
    pingTimer?.unref?.()
  }

  async function reconnect() {
    try {
      await connect(6)
    } catch {
      call('onStatus', 'lost', 'La connexion avec l’hôte est perdue.')
    }
  }

  return {
    get pid() {
      return pid
    },
    get rtt() {
      return rtt
    },
    async start() {
      call('onStatus', 'connecting')
      await connect(2)
    },
    claim(choice) {
      send({ t: 'claim', ...choice })
    },
    /** Demande à l'hôte d'exécuter une fonction du moteur pour ce personnage ; rend son résultat. */
    act(name, args = []) {
      if (!peer?.open || !pid) {
        return Promise.resolve({ ok: false, reason: 'Pas de connexion avec l’hôte.' })
      }
      const id = nextId
      nextId += 1
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id)
          resolve({ ok: false, reason: 'L’hôte ne répond pas.' })
        }, 15000)
        pending.set(id, { resolve, reject, timer })
        send({ t: 'act', id, name, args: copyValue(args) })
      }).catch(() => ({ ok: false, reason: 'Connexion perdue.' }))
    },
    leave() {
      closedByUs = true
      clearInterval(pingTimer)
      try {
        send({ t: 'bye' })
      } catch {
        // lien déjà tombé
      }
      peer?.close()
      failPending('Partie quittée.')
    },
  }
}
