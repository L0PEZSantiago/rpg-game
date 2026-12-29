<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, toRaw, watch } from 'vue'
import {
  CLASS_DEFINITIONS,
  CONSUMABLES_SHOP,
  DIFFICULTY_CONFIG,
  WALK_RULES,
  ENEMY_TEMPLATES,
  MAIN_LORE,
  MAPS,
  MATERIAL_LABELS,
  MATERIAL_PRICES,
  QUESTS,
  RARITIES,
  REFORGE_RULES,
  reforgeStoneKey,
  RATIONS,
  RECIPES,
  RESOURCE_TABLE,
} from './game/data'
import { TUTORIAL_MAP_ID, EQUIPMENT_QUALITY, TRAP_TYPES, GATE_TILE, EQUIPMENT_BONUS_POOL, WEAPON_ATTACK_RANGES, craftedStatRanges, OBSTACLE_TILE, OBSTACLES, BLOCK_KINDS, WORK_TABLE } from './game/data'
import { CLASS_WEAPON_TYPES, WEAPON_TYPES, canWield, isWeapon, weaponWielders } from './game/data'
import TitleScreen from './ui/screens/TitleScreen.vue'
import { GameHud, QuantityStepper, RpgBar, RpgButton, RpgCheckbox, RpgIconButton, RpgModal, VirtualPad } from './ui/components'
import { useGameInput } from './ui/input/useGameInput'
import { topOverlay } from './ui/input/spatialNav'
import MapChart from './ui/cave/MapChart.vue'
import { partyBearing } from './ui/cave/atlas'
import CaveCanvas from './ui/cave/CaveCanvas.vue'
import InventoryPanel from './ui/screens/InventoryPanel.vue'
import LootPanel from './ui/screens/LootPanel.vue'
import MerchantPanel from './ui/screens/MerchantPanel.vue'
import PassiveTree from './ui/screens/PassiveTree.vue'
import SkillsPanel from './ui/screens/SkillsPanel.vue'
import CharacterSheet from './ui/screens/CharacterSheet.vue'
import LevelUpPanel from './ui/screens/LevelUpPanel.vue'
import NpcPanel from './ui/screens/NpcPanel.vue'
import DiceDuel from './ui/screens/DiceDuel.vue'
import TwentyOne from './ui/screens/TwentyOne.vue'
import SpectatorPanel from './ui/screens/SpectatorPanel.vue'
import ChatWidget from './ui/screens/ChatWidget.vue'
import ForgeGame from './ui/screens/ForgeGame.vue'
import CombatScreen from './ui/screens/CombatScreen.vue'
import StatusAuras from './ui/components/StatusAuras.vue'
import BossCinematic from './ui/components/BossCinematic.vue'
import SummonBadge from './ui/components/SummonBadge.vue'
import FieldSkillCard from './ui/components/FieldSkillCard.vue'
import { auraKindsOf } from './ui/fx/statusAuras'
import { biomeFor } from './ui/cave/biomes'
import { trialResult } from './game/data/bossTrials'
import { tacticsFor } from './game/tactics'
import { woundMask, woundedSprite } from './ui/heroes/woundedSprite'
import { fxForSkill, tacticFx } from './ui/fx/skillFx'
import HubScreen from './ui/screens/HubScreen.vue'
import CampScene from './ui/screens/CampScene.vue'
import QuestJournal from './ui/screens/QuestJournal.vue'
import ForgeBench from './ui/components/ForgeBench.vue'
import ToolBench from './ui/components/ToolBench.vue'
import BuildingWorks from './ui/components/BuildingWorks.vue'
import CampChest from './ui/components/CampChest.vue'
import EnchantBench from './ui/components/EnchantBench.vue'
import DuelArena from './ui/components/DuelArena.vue'
import RecipePicker from './ui/components/RecipePicker.vue'
import ItemPicker from './ui/components/ItemPicker.vue'
import ItemSheet from './ui/components/ItemSheet.vue'
import ItemSlot from './ui/components/ItemSlot.vue'
import SocketBench from './ui/components/SocketBench.vue'
import WinFrame from './ui/components/WinFrame.vue'
import { GLYPHS, passiveIcon, skillIcon, statIcon } from './ui/icons/glyphs'
import { MENU_ICONS } from './ui/icons/generated-icons'
import { trimmedIcon } from './ui/icons/trimIcon'
import { audioPrefs, installUiSfx, MONSTER_STRIKES, playSfx } from './ui/audio/sfx'
import { controlPrefs } from './ui/input/controlPrefs'
import './ui/screens/game-screen.css'
import {
  PASSIVE_RESET_RULES,
  addPlayer,
  availableQuestsForNpc,
  campaignSummary,
  characterSheet,
  recipesFor,
  canCraft,
  createRun,
  currentMap,
  currentMapState,
  derivedStats,
  enemyAtPosition,
  getFleeChance,
  getNpcRiddle,
  findRecipe,
  merchantStockFor,
  hydrateRun,
  isQuestComplete,
  isTileDiscovered,
  itemDisplayName,
  nearbyChest,
  nearbyInteractions,
  nearbyNpc,
  nearbyResource,
  nextLevelInfo,
  combatOf,
  tickWorld,
  walkStepMs,
  rarityUpgradeCostInfo,
  socketInfoForItem,
  identifyXpCostForStone,
  healTargetOf,
  rationBlock,
  progressSummary,
  questProgress,
  recipeMaterialRequirements,
  revealAround,
  runProblems,
  sellValueForItem,
  upgradeCostInfo,
  unlockedSkills,
  maxEnhancementLevel,
  stabilityShardCost,
  QTE_RULES,
  qteDuration,
  fieldSkillState,
  harvestPlan,
  harvestSecondsAt,
  toolUpgradeOf,
  buildingLevelOf,
  buildingPlanOf,
  campBatchOf,
  recipeLockOf,
  campStorageOf,
  reforgePlanOf,
} from './game/engine'
import {
  MAX_CAMPAIGNS,
  campaignInfo,
  deleteCampaign,
  exportRawDatabaseBase64,
  flushDatabase,
  importCampaign,
  initDatabase,
  listCampaigns,
  listRunHistory,
  loadCampaign,
  logRun,
  onCampaignWritten,
  saveCampaign,
} from './game/db'
import { campaignFileName, decodeCampaignFile, encodeCampaignFile, newCampaignId } from './game/campaignFile'
import * as gameEngine from './game/engine'
import { checkAdmin, runTestTool, testTools } from './game/debugTools'
import { CHAT_LIMITS, SAVE_VERSION, TWENTY_ONE, adoptGeneratedMaps, enemyInSight, floorCoopOf, floorEventOf, floorModifiersOf, floorStormOf, torchStepsLeft, brazierInReach, alliesInReach, fallenAlliesInReach, combatViewOf, gamblerCanPlay, isGroupCampaign, npcStateFor, setPlayerPresence, twentyOneStakes } from './game/engine'
import { GEAR_BY_ID, FIELD_RECHARGE_TEXT, FIELD_SKILLS, MAP_ORDER, RARITY_RANKING, SUMMONS, UNIQUE_RARITY } from './game/data'
import { CERBERUS_FORMS, MONSTER_SPRITES, monsterSheet, monsterSpritesForSource } from './game/data/monsterSprites.js'
import WarriorWardrobe from './ui/components/WarriorWardrobe.vue'
import { wornSprites } from './ui/heroes/wornSprites'
import { DUELIST, HERO_SPRITE_BODY, heroSpritesFromSource, isHeroSprite } from './game/data'
import { ARTISANS, BELT_MATERIALS, BUILDINGS, TOOLS, TOOL_IDS, TOOL_MAX_TIER, toolLabel } from './game/data'
import { createGuestSession, createHostSession } from './net/coop'
import { applyOps } from './net/patch'
import { deviceId, localTransport, normalizeRoomCode, webrtcTransport } from './net/transports'
import CoopPanel from './ui/screens/CoopPanel.vue'
import packageInfo from '../package.json'
import { toKey } from './game/utils'

const loading = ref(true)
const dbReady = ref(false)
const dbError = ref('')
/** Les campagnes enregistrées sur l'appareil (une par emplacement), la dernière jouée en premier. */
const campaigns = ref([])
/** L'emplacement de la campagne en cours, ou null à l'écran-titre. */
const currentCampaignId = ref(null)
/** Un avertissement à montrer à l'écran-titre (campagne illisible, appareil plein). */
const titleNotice = ref('')
/** Export ou import d'une campagne en cours à l'écran-titre. */
const transfer = reactive({ message: '', error: '', exportText: '', preview: null })
/** La campagne lue dans un fichier, en attente de confirmation : { id, run, saveCount }. */
let pendingImport = null
let exportFileName = ''
let transferTicket = 0
/** L'application Android ne sait pas télécharger un fichier : il y reste le code à copier. */
const canDownloadFiles = !window.Capacitor?.isNativePlatform?.()
const runHistory = ref([])
const run = ref(null)

/*
 * Le jeu à plusieurs. Cet appareil joue seul ('solo'), héberge une partie ('host') ou rejoint celle
 * d'un autre ('guest'). L'hôte fait tourner le moteur pour tout le monde ; un invité garde une copie
 * de la campagne, tenue à jour par l'hôte, et lui envoie ses actions (act).
 */
const coop = reactive({
  role: 'solo',
  /** Code du salon : celui que l'hôte donne, ou celui que l'invité a rejoint. */
  code: '',
  /** Hôte : 'opening' | 'open'. Invité : 'connecting' | 'choosing' | 'playing' | 'reconnecting'. */
  status: '',
  error: '',
  /** Hôte : les invités présents [{ pid, name, rtt }]. Invité : les autres invités. */
  guests: [],
  roster: [],
  /** Invité, avant de jouer : la campagne de l'hôte et les personnages qu'il peut reprendre. */
  offer: null,
  /** Le personnage de cet appareil quand ce n'est pas le premier de la campagne. */
  localPid: null,
  rtt: null,
  /** Les fenêtres du jeu à plusieurs : à l'écran-titre (lobby) et en jeu (salon). */
  lobbyOpen: false,
  roomOpen: false,
  /** Invité, avant de jouer : ses propres personnages, qu'il peut emmener dans la partie de l'hôte. */
  ownCharacters: [],
  /** Invité : le personnage choisi avant de se connecter — { own: campagne } ou { create: { name, classId } }. */
  pick: null,
  /** Invité : identifiant de la campagne chez l'hôte ; c'est aussi l'emplacement où elle est enregistrée ici. */
  campaignId: null,
  /** Invité : plus d'emplacement libre, la partie n'est pas enregistrée sur cet appareil (dit une fois). */
  saveRefused: false,
  /** Essai entre deux onglets du même navigateur, sans internet (développement). */
  sameDevice: import.meta.env.DEV && new URLSearchParams(window.location.search).has('local'),
})
let hostSession = null
let guestSession = null
let lastFlushAt = 0
const isDevBuild = import.meta.env.DEV

/**
 * Le personnage joué sur cet appareil. Une campagne peut en contenir plusieurs (run.players) :
 * l'interface n'affiche et ne pilote que celui-ci. En solo, c'est le seul.
 */
const heroId = computed(() => {
  if (!run.value) return null
  return coop.localPid && run.value.players?.[coop.localPid] ? coop.localPid : (run.value.playerOrder?.[0] ?? null)
})
const hero = computed(() => (heroId.value ? run.value.players[heroId.value] : null))
/**
 * Le combat auquel ce personnage participe, ou null, tel qu'il le voit : en groupe, ses points
 * d'action, ses effets et l'ennemi qu'il vise (avec `foes`, `party` et `group: true`).
 */
const heroCombat = computed(() => (heroId.value ? combatViewOf(run.value, heroId.value) : null))
/** En groupe : ce joueur a fini son tour, ou il est à terre. */
const heroWaiting = computed(() => {
  const view = heroCombat.value
  if (!view?.group) return false
  const self = view.party?.[heroId.value]
  if (self?.down) return true
  if (view.actor !== 'player') return false
  // un seul joueur a la main à la fois : on attend si l'on a déjà joué, ou si c'est le tour d'un autre
  return Boolean(self?.ready) || (view.turnOf != null && view.turnOf !== heroId.value)
})
/** La campagne compte plusieurs personnages (absents compris) : règles du jeu à plusieurs. */
const groupCampaign = computed(() => Boolean(run.value && isGroupCampaign(run.value)))

/*
 * La discussion du groupe : dès qu'un salon est ouvert (chez l'hôte) ou rejoint (chez un invité). Les
 * messages sont dans la partie, donc les mêmes chez tous ; on écrit par le moteur, comme pour agir.
 */
const chatOpen = ref(false)
const chatAvailable = computed(() => Boolean(run.value) && coop.role !== 'solo')
const chatMessages = computed(() => run.value?.chat ?? [])

async function sendChatMessage(text) {
  const result = await act('sendChat', text)
  if (result && result.ok === false && result.reason) setInfo(result.reason)
}

watch(chatAvailable, (available) => {
  if (!available) chatOpen.value = false
})

/**
 * Une action du joueur de cet appareil : une fonction du moteur, jouée pour son personnage. Chez un
 * invité, elle part chez l'hôte et rend une promesse du résultat ; ailleurs elle est jouée sur place.
 */
function act(name, ...args) {
  if (coop.role === 'guest') {
    return guestSession ? guestSession.act(name, args) : Promise.resolve({ ok: false, reason: 'Pas de connexion avec l’hôte.' })
  }
  if (!run.value || !heroId.value) {
    return { ok: false }
  }
  return gameEngine[name](run.value, heroId.value, ...args)
}

/** La version du jeu, que l'hôte et ses invités comparent avant de jouer ensemble. */
const GAME_BUILD = (() => {
  const text = JSON.stringify([ENEMY_TEMPLATES, CLASS_DEFINITIONS, MAP_ORDER, RECIPES])
  let hash = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return `${packageInfo.version}-${SAVE_VERSION}-${(hash >>> 0).toString(36)}`
})()

function makeTransport() {
  return coop.sameDevice ? localTransport() : webrtcTransport()
}

function describeCampaignForGuests() {
  const host = run.value.players[heroId.value]
  return {
    hostName: host?.name ?? '?',
    difficulty: run.value.metadata.difficultyLabel ?? run.value.metadata.difficulty,
    where: MAPS[host?.mapId]?.name ?? '',
    players: run.value.playerOrder.length,
    campaignId: currentCampaignId.value,
  }
}

/** Ouvre la partie en cours à d'autres joueurs : rend le code du salon à leur donner. */
async function openRoom() {
  if (!run.value || coop.role !== 'solo' || run.value.metadata?.isTutorial) {
    return
  }
  coop.error = ''
  coop.status = 'opening'
  const session = createHostSession({
    engine: gameEngine,
    getRun: () => run.value,
    raw: (value) => toRaw(value),
    build: GAME_BUILD,
    hostPid: () => heroId.value,
    describeCampaign: describeCampaignForGuests,
    onChange: () => {
      coop.guests = session.guests()
    },
    // avant d'exécuter ce qu'un invité demande, le moteur reçoit l'heure (la cadence de marche s'y mesure)
    beforeGuestAction: () => beatWorld(),
    // ce qu'un invité fait change la campagne de l'hôte : elle est enregistrée
    onGuestAction: () => persistRun(),
  })
  try {
    coop.code = await session.open(makeTransport())
    hostSession = session
    coop.role = 'host'
    coop.status = 'open'
  } catch (error) {
    coop.status = ''
    coop.error = error?.message ?? 'Impossible d’ouvrir le salon.'
  }
}

/** Ferme le salon : les invités sont prévenus, leurs personnages restent dans la campagne. */
function closeRoom() {
  if (!hostSession) {
    return
  }
  const session = hostSession
  hostSession = null
  session.close()
  coop.role = 'solo'
  coop.code = ''
  coop.status = ''
  coop.guests = []
  persistRun()
}

/** Rejoint la partie d'un autre joueur par le code de son salon. */
async function joinRoom({ code, name, classId, pick = null }) {
  if (run.value || guestSession) {
    return
  }
  coop.pick = pick
  const room = normalizeRoomCode(code)
  if (room.length < 4) {
    coop.error = 'Entre le code que l’hôte t’a donné.'
    return
  }
  coop.error = ''
  coop.offer = null
  coop.code = room
  coop.role = 'guest'
  const session = createGuestSession({
    transport: makeTransport(),
    code: room,
    device: deviceId(),
    name: name || creation.name,
    build: GAME_BUILD,
    onCampaign: (offer) => {
      coop.campaignId = offer.info?.campaignId ?? null
      // il a choisi la sauvegarde de cette partie-ci : il y reprend son personnage, sans autre question
      if (offer.mine && coop.campaignId && coop.pick?.own === coop.campaignId) {
        claimGuestCharacter({ pid: offer.mine })
        return
      }
      coop.ownCharacters = listOwnCharacters(coop.campaignId)
      // le personnage choisi avant de se connecter (une de ses sauvegardes, ou un nouveau)
      const picked = coop.pick?.own && coop.ownCharacters.some((entry) => entry.campaignId === coop.pick.own) ? coop.pick.own : null
      const fresh = !picked && coop.pick?.create ? coop.pick.create : null
      // rien d'autre à choisir chez l'hôte (pas de personnage à lui dans cette partie, aucun sans joueur) :
      // il entre tout de suite avec ce personnage
      if (!offer.mine && !offer.characters?.length && offer.canCreate && (picked || fresh)) {
        claimGuestCharacter(picked ? { own: picked } : { create: fresh })
        return
      }
      coop.offer = { ...offer, classId, picked }
    },
    onWelcome: (pid, state) => enterGuestGame(pid, state),
    onPatch: (ops) => applyHostPatch(ops),
    onEvents: (list) => handleWorldEvents(list),
    onRoster: (players) => {
      coop.roster = players
    },
    onLatency: (ms) => {
      coop.rtt = ms
    },
    onNotice: (text) => setInfo(text),
    onStatus: (status, detail) => guestStatus(status, detail),
  })
  guestSession = session
  try {
    await session.start()
  } catch (error) {
    if (guestSession === session) {
      guestSession = null
      coop.role = 'solo'
      coop.status = ''
    }
    coop.error = error?.message ?? 'Connexion impossible.'
  }
}

/** Dans une campagne enregistrée (telle qu'elle est écrite), le personnage de l'appareil `device`. */
function ownPlayerIn(snapshot, device) {
  if (!snapshot || typeof snapshot !== 'object') return null
  // sauvegarde d'avant le jeu à plusieurs : un seul héros
  if (!snapshot.players) return snapshot.player ?? null
  const order = Array.isArray(snapshot.playerOrder) ? snapshot.playerOrder : Object.keys(snapshot.players)
  const mine = order.find((pid) => snapshot.players[pid]?.device === device) ?? order[0]
  return snapshot.players[mine] ?? null
}

/**
 * Les personnages de cet appareil qu'on peut emmener dans la partie d'un autre : celui de chaque
 * campagne enregistrée (hors tutoriel, hors mort définitive, hors la copie de la campagne qu'on rejoint).
 */
function listOwnCharacters(exceptCampaignId) {
  if (!dbReady.value) return []
  const device = deviceId()
  const list = []
  for (const entry of listCampaigns()) {
    if (entry.id === exceptCampaignId || entry.summary?.isTutorial || entry.summary?.ended === 'hardcore_death') continue
    const player = ownPlayerIn(loadCampaign(entry.id)?.snapshot, device)
    if (!player || !CLASS_DEFINITIONS.some((definition) => definition.id === player.classId)) continue
    list.push({
      campaignId: entry.id,
      title: entry.summary?.title ?? 'Campagne',
      name: String(player.name ?? ''),
      classId: player.classId,
      level: Number(player.level) || 1,
    })
  }
  return list
}

/**
 * L'invité choisit son personnage : { pid } (un personnage de la campagne de l'hôte),
 * { own: identifiant d'une de ses campagnes } (il vient avec le sien : sa fiche part chez l'hôte,
 * sa sauvegarde d'origine ne change pas) ou { create: { name, classId } } (un nouveau).
 */
function claimGuestCharacter(choice) {
  if (choice?.own) {
    const sheet = characterSheet(ownPlayerIn(loadCampaign(choice.own)?.snapshot, deviceId()))
    if (!sheet) {
      coop.error = 'Ce personnage est introuvable sur cet appareil.'
      return
    }
    guestSession?.claim({ sheet })
    return
  }
  guestSession?.claim(choice)
}

/** En développement, deux onglets du même navigateur partagent une seule mémoire : l'invité n'y écrit pas. */
const guestSavesHere = !deviceId().startsWith('essai-') || new URLSearchParams(window.location.search).has('sauve')
let guestSaveTimer = null

/**
 * Chez un invité : la partie de l'hôte est enregistrée sur cet appareil, dans son propre emplacement
 * (elle porte le nom de la campagne de l'hôte et se reconnaît à ses plusieurs personnages : « Coop »).
 * Créée à l'arrivée, tenue à jour pendant la partie et au départ. On peut la reprendre seul, ou
 * l'héberger à son tour : chacun y retrouve son personnage.
 */
function saveGuestCampaign(source = run.value) {
  if (!guestSavesHere || !dbReady.value || !source || !coop.localPid) return false
  coop.campaignId ||= newCampaignId()
  const known = Boolean(campaignInfo(coop.campaignId))
  if (!known && listCampaigns().filter((entry) => !entry.summary?.isTutorial).length >= MAX_CAMPAIGNS) {
    if (!coop.saveRefused) {
      coop.saveRefused = true
      setInfo('Plus d’emplacement libre : cette partie n’est pas enregistrée sur cet appareil.')
    }
    return false
  }
  saveCampaign(coop.campaignId, toRaw(source))
  return true
}

/** Une opération qui touche aux cartes générées par la campagne (salles et donjons secrets). */
const isGeneratedMapOp = (op) => op?.p?.[0] === 'world' && op.p[1] === 'generatedMaps'

/**
 * L'invité applique des changements venus de l'hôte. Les cartes générées passent d'abord et sont
 * inscrites au registre de cet appareil : quand un personnage y arrive, la carte est déjà connue.
 */
function applyHostPatch(ops) {
  if (!run.value) return
  const maps = ops.filter(isGeneratedMapOp)
  if (!maps.length) {
    applyOps(run.value, ops)
    return
  }
  applyOps(run.value, maps)
  adoptGeneratedMaps(toRaw(run.value))
  applyOps(run.value, ops.filter((op) => !isGeneratedMapOp(op)))
}

function enterGuestGame(pid, state) {
  const arriving = !run.value
  coop.localPid = pid
  coop.offer = null
  coop.lobbyOpen = false
  // les cartes secrètes déjà générées chez l'hôte : à connaître avant le premier affichage
  adoptGeneratedMaps(state)
  run.value = state
  currentCampaignId.value = null
  syncMapPlayerToRun()
  if (arriving) {
    npcOpen.value = false
    closeMetaModals()
    showLocationToast(activeMap.value?.name ?? '')
    setInfo(`Tu as rejoint la partie de ${state.players[state.playerOrder[0]]?.name ?? 'l’hôte'}.`)
    // la partie a tout de suite sa sauvegarde sur cet appareil, puis elle est tenue à jour
    coop.saveRefused = false
    saveGuestCampaign()
    clearInterval(guestSaveTimer)
    guestSaveTimer = setInterval(() => saveGuestCampaign(), 45000)
  }
}

function guestStatus(status, detail) {
  coop.status = status
  if (status === 'reconnecting') {
    setInfo('Connexion perdue : reconnexion en cours…')
  } else if (status === 'playing' && run.value) {
    setInfo('Connecté.')
  } else if (status === 'refused' || status === 'closed' || status === 'lost') {
    const message = detail || (status === 'closed' ? 'L’hôte a fermé la partie.' : 'La connexion avec l’hôte est perdue.')
    leaveGuestGame(message)
  }
}

function openLobby() {
  coop.error = ''
  // ses personnages enregistrés : on choisit avec lequel rejoindre avant de se connecter
  coop.ownCharacters = listOwnCharacters(null)
  coop.lobbyOpen = true
}

function closeLobby() {
  // fermer la fenêtre pendant une connexion l'annule
  if (coop.role === 'guest' && !run.value) leaveGuestGame()
  coop.lobbyOpen = false
}

function cancelJoin() {
  leaveGuestGame()
  coop.error = ''
}

/** Héberger : une nouvelle campagne, ou une campagne de l'appareil, puis le salon s'ouvre. */
async function hostNewCampaign() {
  coop.lobbyOpen = false
  startNewGame()
  if (run.value) {
    // le code du salon d'abord ; les talents attendent (la pastille du menu le rappelle)
    passivesModalOpen.value = false
    await openRoom()
    coop.roomOpen = true
  }
}

async function hostSavedCampaign(campaignId) {
  coop.lobbyOpen = false
  continueSavedGame(campaignId)
  if (run.value) {
    await openRoom()
    coop.roomOpen = true
  }
}

/** Les autres joueurs de la campagne, pour le bandeau du groupe. */
const partyView = computed(() => {
  if (!run.value || run.value.playerOrder.length < 2) {
    return []
  }
  return run.value.playerOrder
    .filter((pid) => pid !== heroId.value)
    .map((pid) => {
      const player = run.value.players[pid]
      const maxHp = derivedStats(run.value, pid).maxHp
      const state = player.away ? 'away' : player.dead ? 'dead' : combatOf(run.value, pid) ? 'combat' : player.phase === 'hub' ? 'camp' : 'explore'
      return {
        pid,
        ...partyBearing(hero.value, player, run.value.playerOrder.indexOf(pid)),
        name: player.name,
        classId: player.classId,
        level: player.level,
        hp: player.hp,
        maxHp,
        state,
        stateLabel: { away: 'absent', dead: 'à terre', combat: 'en combat', camp: 'au campement', explore: '' }[state],
        here: player.mapId === hero.value?.mapId,
        where: MAPS[player.mapId]?.name ?? '',
        icon: `/assets/Icons/class_${player.classId}.svg`,
      }
    })
})

/**
 * Chaque classe a son personnage : deux joueurs se distinguent d'eux-mêmes. Une teinte ne sert plus
 * qu'à départager deux joueurs de la même classe — le premier arrivé garde ses couleurs.
 */
function classRank(pid) {
  const players = run.value?.players ?? {}
  const classId = players[pid]?.classId
  const twins = (run.value?.playerOrder ?? []).filter((id) => players[id]?.classId === classId)
  return Math.max(0, twins.indexOf(pid))
}

function sheetsFor(pid) {
  const player = run.value?.players?.[pid]
  return wornSprites(player, classRank(pid))
}

/** Le personnage d'un joueur sur la carte (de face) : { idleSrc, walkSrc }. */
function mapSpritesOf(pid) {
  const sprites = sheetsFor(pid)
  return sprites
    ? { idleSrc: sprites.mapIdle, walkSrc: sprites.mapWalk, pushSrc: sprites.mapPush, pullSrc: sprites.mapPull, heaveSrc: sprites.mapHeave }
    : { idleSrc: MAP_PLAYER_SPRITES.idle, walkSrc: MAP_PLAYER_SPRITES.walk }
}
/**
 * Ce qu'un joueur porte sur la carte, de son sort de terrain ou de celui d'un allié : furtif, effets
 * préparés pour le prochain combat (bouclier, hymne, seconde vie), compagnon à ses côtés.
 */
function fieldLookOf(player) {
  const buffs = player?.fieldBuffs ?? {}
  const kind = player?.summon ? SUMMONS[player.summon.kind] : null
  return {
    stealth: Boolean(player?.stealth),
    auras: ['shield', 'anthem', 'ward'].filter((key) => buffs[key]),
    summon: kind ? { kind: kind.id, src: kind.sprite, frames: kind.frames } : null,
  }
}
/** Le compagnon d'un joueur, pour la scène de combat : son image et sa vie ; `turn` : c'est son tour. */
function summonViewOf(player, turn = false) {
  const kind = player?.summon ? SUMMONS[player.summon.kind] : null
  const pet = player?.summon
  return kind ? { kind: kind.id, name: pet.name, src: kind.sprite, frames: kind.frames, hp: pet.hp, maxHp: pet.maxHp, strikes: pet.strikes ?? 0, guards: pet.guards ?? 0, lastHit: pet.lastHit ?? 0, lastTaken: pet.lastTaken ?? 0, turn } : null
}
/** Le tour d'un compagnon, pour le bandeau du tour : « Tour du tréant ». */
function summonTurnLabel(view) {
  return SUMMONS[run.value?.players?.[view?.summonOf]?.summon?.kind]?.turnLabel ?? 'Tour d’un compagnon'
}
/** Position affichée de chaque allié : elle glisse d'une case à l'autre comme celle du héros. */
const allyVisuals = reactive({})

function animateAllyStep(pid, to) {
  const visual = allyVisuals[pid]
  if (!visual || (visual.x === to.x && visual.y === to.y)) {
    allyVisuals[pid] = { x: to.x, y: to.y, walking: false, step: 0, mapId: visual?.mapId }
    return
  }
  const from = { x: visual.x, y: visual.y }
  if (Math.abs(from.x - to.x) + Math.abs(from.y - to.y) > 1) {
    allyVisuals[pid] = { ...visual, x: to.x, y: to.y, walking: false }
    return
  }
  const step = (visual.step ?? 0) + 1
  // (son pas dure le temps de sa propre cadence de marche : plus court s'il porte un bonus de vitesse)
  const stepMs = walkStepMs(run.value, pid)
  // (un rien plus court que le pas : le glissement est fini quand le pas suivant arrive par le réseau)
  const span = Math.round(stepMs * 0.95)
  Object.assign(visual, { walking: true, step, stepMs })
  const start = performance.now()
  const frame = (now) => {
    if (allyVisuals[pid] !== visual || visual.step !== step) return
    const t = Math.min(1, (now - start) / span)
    visual.x = from.x + (to.x - from.x) * t
    visual.y = from.y + (to.y - from.y) * t
    if (t < 1) {
      requestAnimationFrame(frame)
      return
    }
    visual.walking = false
  }
  requestAnimationFrame(frame)
}

watch(
  () => (run.value ? run.value.playerOrder.filter((pid) => pid !== heroId.value).map((pid) => `${pid}:${run.value.players[pid].mapId}:${run.value.players[pid].position.x},${run.value.players[pid].position.y}`).join('|') : ''),
  () => {
    if (!run.value) return
    for (const pid of run.value.playerOrder) {
      if (pid === heroId.value) continue
      const player = run.value.players[pid]
      const visual = allyVisuals[pid]
      if (!visual || visual.mapId !== player.mapId) {
        allyVisuals[pid] = { x: player.position.x, y: player.position.y, walking: false, step: 0, mapId: player.mapId }
      } else {
        animateAllyStep(pid, player.position)
      }
    }
  },
)

/** L'outil que lève chaque joueur qui vient de frapper une ressource : pid → { src, start, dx, dy }. */
const toolSwings = reactive({})

/** Les alliés présents sur la carte du héros, là où elle est découverte. */
const caveAllies = computed(() => {
  if (!run.value || !hero.value) return []
  const mapId = hero.value.mapId
  return run.value.playerOrder
    .filter((pid) => pid !== heroId.value)
    .map((pid) => ({ pid, player: run.value.players[pid] }))
    .filter(({ player }) => !player.away && player.phase !== 'hub' && player.mapId === mapId)
    .filter(({ player }) => isTileDiscovered(run.value, heroId.value, mapId, player.position.x, player.position.y))
    .map(({ pid, player }) => ({
      id: pid,
      name: player.name,
      color: partyView.value.find(member => member.pid === pid)?.color,
      x: allyVisuals[pid]?.x ?? player.position.x,
      y: allyVisuals[pid]?.y ?? player.position.y,
      walking: Boolean(allyVisuals[pid]?.walking),
      stepMs: allyVisuals[pid]?.stepMs,
      fighting: Boolean(combatOf(run.value, pid)),
      // (descendu dans l'arène du Boutefeu : il ne répond plus sur la carte)
      duelling: Boolean(player.duel),
      dead: Boolean(player.dead),
      burning: Boolean(player.burning),
      swing: toolSwings[pid] ?? null,
      ...fieldLookOf(player),
      ...mapSpritesOf(pid),
      filter: player.dead ? 'grayscale(1) brightness(0.55)' : '',
    }))
})

/** L'invité quitte la partie (ou en est sorti) : retour à l'écran-titre. */
function leaveGuestGame(message = '', lastRun = run.value) {
  const session = guestSession
  guestSession = null
  session?.leave()
  // la campagne telle qu'on la quitte reste sur l'appareil : on peut la reprendre ou l'héberger à son tour
  clearInterval(guestSaveTimer)
  guestSaveTimer = null
  let kept = ''
  if (lastRun && coop.localPid && saveGuestCampaign(lastRun)) {
    kept = `« ${campaignSummary(toRaw(lastRun)).title} » est enregistrée dans tes campagnes (coop).`
  }
  coop.pick = null
  coop.role = 'solo'
  coop.status = ''
  coop.offer = null
  coop.roster = []
  coop.localPid = null
  coop.code = ''
  coop.error = message
  const wasPlaying = Boolean(run.value)
  if (wasPlaying) {
    run.value = null
  }
  if (wasPlaying || kept) {
    // ce qui a coupé la partie s'il y a lieu, puis où elle est rangée
    titleNotice.value = [message, kept].filter(Boolean).join(' ')
  }
  if (message) {
    coop.lobbyOpen = true
  }
}

const npcOpen = ref(false)
/** La bourse de butin ouverte (identifiant), à plusieurs. */
const lootBagId = ref(null)
/** L'allié à qui l'on donne (fenêtre ouverte), et la somme d'or saisie. */
const tradeWithId = ref(null)
/** 'give' : on donne à un allié debout ; 'take' : on fouille le sac d'un allié à terre. */
const tradeMode = ref('give')
const tradeGold = ref(0)
const questPanelOpen = ref(false)
const infoMessage = ref('')
const infoGains = ref(/** @type {Array<{ key: string, quantity: number, label: string, style: object }>} */ ([]))
const damageFlashActive = ref(false)
let damageFlashTimer = null
function triggerDamageFlash() {
  damageFlashActive.value = false
  requestAnimationFrame(() => {
    damageFlashActive.value = true
    clearTimeout(damageFlashTimer)
    damageFlashTimer = setTimeout(() => {
      damageFlashActive.value = false
    }, 400)
  })
}
const exportMessage = ref('')
const infoTimer = ref(null)
const skillsModalOpen = ref(false)
const passivesModalOpen = ref(false)
const inventoryModalOpen = ref(false)
const characteristicsModalOpen = ref(false)
/** Mobile : feuille « équipement & butin » (la colonne latérale du bureau). */
const sideSheetOpen = ref(false)
const systemMenuOpen = ref(false)
const abandonArmed = ref(false)
const riddleModal = ref(null)
const riddleFeedbackModal = ref(null)
const lootModal = ref(null)
const chestEvent = ref(null)
let chestEventTimer = null
const spiritSocketerModal = ref(/** @type {{ npcId: string, npcName: string } | null} */(null))
const spiritIdentifierModal = ref(/** @type {{ npcId: string, npcName: string } | null} */(null))
const challengeModal = ref(/** @type {{ npcId: string, npcName: string, result: null | { won: boolean, playerRoll: number, npcRoll: number, gold: number, xp: number, penalty: number } } | null} */(null))
const challengeRolling = ref(false)
/** Le Duel des mèches en cours sur cet écran : { npcId, seed, tier, outcome } — `outcome` vient du moteur, à la fin. */
const duelArena = ref(null)
/** Vrai le temps que le moteur ouvre le duel (chez un invité, la réponse de l'hôte peut tarder). */
const duelPending = ref(false)
const wanderingMerchantModal = ref(/** @type {{ npcId: string, npcName: string, portrait: string } | null} */(null))
const merchantArrivalModal = ref(/** @type {{ npcName: string } | null} */(null))
const merchantDepartedModal = ref(/** @type {{ npcName: string } | null} */(null))
const sellConfirmModal = ref(/** @type {{ type: 'sell-all' | 'sell-item' | 'sell-loot-item' | 'recycle-item' | 'recycle-loot-item', itemId?: string, label: string, rarity?: string, icon?: string } | null} */(null))
let merchantDepartedAutoCloseTimer = null
let merchantArrivalAutoCloseTimer = null
const portalConfirmModal = ref(null)
const tutorialIntroModal = ref(false)
const tutorialEndModal = ref(false)
const shrineBlessingModal = ref(null)
/** La table de 21 ouverte : { npcId, npcName }. La partie elle-même est dans la fiche du héros. */
const twentyOneModal = ref(null)
/** Les coups du dernier tour, que la table rejoue un par un. */
const twentyOneSteps = ref([])
const twentyOneBusy = ref(false)
const itemDetailModal = ref(null)
const locationToast = ref('')
const locationToastLabel = ref('Vous êtes en')
const locationToastNotice = ref(false)
let locationToastTimer = null
const inventoryTab = ref('weapon')
const inventorySelectedId = ref(null)
// le campement : le bâtiment où l'on est entré ('' : la clairière), et la section qu'on y regarde
const campSpot = ref('')
const hubTab = ref('character')
const forgeSelectedItemId = ref(null)
const forgeResult = ref(null)
const forgeUseStabilityShard = ref(false)
const armedStoneId = ref(null)
let forgeResultTimer = null
const exitChoiceModal = ref(/** @type {{ portalType: 'exit'|'secret', targetMapId: string|null, currentMapId: string } | null} */(null))
const inventoryTrackingPrimed = ref(false)
const inventorySnapshot = ref(new Map())
const newInventoryItems = reactive({})
const openedChestFx = ref(null)
const mapAnimTick = ref(0)
const mapAnimTimer = ref(null)
const mapPlayerMotionTimer = ref(null)
const mapPlayerVisual = reactive({
  x: 0,
  y: 0,
  walking: false,
  facing: 'down',
})
const mapEnemyVisuals = reactive({})
const mapEnemyFrame = reactive({})
// Le seul minuteur de jeu de l'interface : il donne l'heure au moteur (tickWorld), qui décide de tout.
const WORLD_HEARTBEAT_MS = 50
let worldHeartbeat = null
let lastWorldBeatAt = 0
const npcDialogueText = ref('')
const npcDialogueTimer = ref(null)

const creation = reactive({
  name: 'Aelys',
  classId: 'warrior',
  difficulty: 'normal',
})

const difficultyOptions = Object.values(DIFFICULTY_CONFIG)

const selectedClass = computed(() =>
  CLASS_DEFINITIONS.find((entry) => entry.id === creation.classId) ?? CLASS_DEFINITIONS[0],
)
const selectedClassSprite = computed(() => {
  const source = selectedClass.value?.portrait ?? ''
  return spriteSetForSource(source).idle || source
})

const activeMap = computed(() => (run.value ? currentMap(run.value, heroId.value) : null))
const activeMapState = computed(() => (run.value ? currentMapState(run.value, heroId.value) : null))
const atlasOpen = ref(false)
const mapViewport = ref(null)

function memberLocation(member) {
  if (member.distance == null) return [member.where, member.stateLabel].filter(Boolean).join(' · ')
  return [member.distance + ' pas', member.stateLabel].filter(Boolean).join(' · ')
}

const stats = computed(() => (run.value ? derivedStats(run.value, heroId.value) : null))
const unlockedPlayerSkills = computed(() => (run.value ? unlockedSkills(run.value, heroId.value) : []))
const currentClass = computed(() => {
  if (!run.value) {
    return null
  }
  return CLASS_DEFINITIONS.find((entry) => entry.id === hero.value.classId) ?? null
})
const playerPortrait = computed(() => currentClass.value?.portrait ?? CLASS_DEFINITIONS[0]?.portrait ?? '')
const playerSheets = computed(() => sheetsFor(heroId.value))
const playerFacePortrait = computed(() => playerSheets.value?.mapIdle ?? playerPortrait.value)
const playerIdleSprite = computed(() => playerSheets.value?.idle ?? playerPortrait.value)
const skillCatalog = computed(() => currentClass.value?.skills ?? [])
const passiveCatalog = computed(() => currentClass.value?.passives ?? [])
const passiveBranches = computed(() => currentClass.value?.passiveTree ?? [])
/* ───────── Cibles d'interaction ─────────
 * Tout ce qui est à portée (case du héros + 4 voisines). S'il y en a plusieurs, le
 * joueur choisit ; sinon l'ordre par défaut s'applique, un PNJ qui n'a plus rien à
 * offrir passant en dernier pour ne pas masquer le coffre d'à côté. */
const interactionFocusKey = ref(/** @type {string | null} */ (null))

function interactionRank(choice) {
  if (choice.kind === 'npc') return npcStatus(choice.entity) === 'done' ? 4 : 0
  return { corpse: 0, snared: 0, bag: 1, fallen: 1, chest: 1, resource: 2, lever: 3, barrel: 3, block: 3, rune: 3, ally: 5 }[choice.kind] ?? 3
}

/** 0 quand la cible est sur la case devant le héros (celle vers laquelle il vient de marcher). */
function facedRank(choice) {
  const { x, y } = hero.value.position
  const ahead = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[mapPlayerVisual.facing] ?? [0, 0]
  return choice.x === x + ahead[0] && choice.y === y + ahead[1] ? 0 : 1
}

const interactionChoices = computed(() => {
  if (!run.value || heroCombat.value || run.value.gameOver) return []
  // à rang égal, ce qui est devant lui d'abord : on marche vers l'éboulis, on dégage l'éboulis, pas le filon d'à côté
  return nearbyInteractions(run.value, heroId.value)
    .map((choice, index) => ({ ...choice, rank: interactionRank(choice), faced: facedRank(choice), index }))
    .sort((a, b) => a.rank - b.rank || a.faced - b.faced || a.index - b.index)
})

const focusedInteraction = computed(
  () => interactionChoices.value.find((choice) => choice.key === interactionFocusKey.value) ?? interactionChoices.value[0] ?? null,
)

/** Case de la cible choisie, repérée sur la carte quand il y a un choix à faire. */
const targetedCellKey = computed(() => {
  const focused = focusedInteraction.value
  return focused && interactionChoices.value.length > 1 ? toKey(focused.x, focused.y) : null
})

/** La cible choisie si elle est de ce type, sinon la première de ce type à portée. */
function reachable(kind) {
  const focused = focusedInteraction.value
  if (focused?.kind === kind) return focused.entity
  return interactionChoices.value.find((choice) => choice.kind === kind)?.entity ?? null
}

const currentNpc = computed(() => reachable('npc'))
const currentResource = computed(() => reachable('resource'))
const currentChest = computed(() => reachable('chest'))
const currentLever = computed(() => reachable('lever'))
const progress = computed(() => (run.value ? progressSummary(run.value, heroId.value) : null))

const npcQuests = computed(() => {
  if (!run.value || !currentNpc.value || currentNpc.value.role !== 'quest') {
    return []
  }
  return availableQuestsForNpc(run.value, heroId.value, currentNpc.value.id).map((quest) => {
    const isActive = hero.value.quests.active.includes(quest.id)
    return {
      ...quest,
      isActive,
      progress: questProgress(run.value, heroId.value, quest.id),
      isComplete: isActive && isQuestComplete(run.value, heroId.value, quest.id),
    }
  })
})

const activeQuestsList = computed(() => {
  if (!run.value) return []
  return hero.value.quests.active
    .map((questId) => {
      const quest = QUESTS.find((entry) => entry.id === questId)
      if (!quest) return null
      return {
        ...quest,
        progress: questProgress(run.value, heroId.value, questId),
        isComplete: isQuestComplete(run.value, heroId.value, questId),
      }
    })
    .filter(Boolean)
})

const completedQuestsList = computed(() => {
  if (!run.value) return []
  return hero.value.quests.completed
    .map((questId) => QUESTS.find((entry) => entry.id === questId))
    .filter(Boolean)
})

// Bulle de dialogue : premier contact avec un levier de puzzle
watch(currentLever, (lever) => {
  if (!lever || !run.value) return
  const mapId = hero.value.mapId
  const mapDef = MAPS[mapId]
  if (!mapDef?.leverPuzzle?.order?.includes(lever.id)) return
  if (puzzleHintShownMaps.has(mapId)) return
  puzzleHintShownMaps.add(mapId)
  showSpeechBubble('Des leviers... Il doit sûrement y avoir un ordre à respecter.')
})
/**
 * L'énigme d'un PNJ pour le héros (la sienne : résolue ou ratée par lui). Quand un PNJ en a
 * plusieurs, c'est l'hôte qui tire laquelle : un invité ne lit que ce qui est déjà tiré.
 */
function heroRiddle(npc) {
  if (!run.value || !npc) return null
  if (coop.role === 'guest' && (npc.riddlePool?.length ?? 0) > 1 && !activeMapState.value?.selectedRiddles?.[npc.id]) {
    return null
  }
  return getNpcRiddle(run.value, heroId.value, npc.id)
}

/**
 * Ce qu'un PNJ a encore à offrir : 'todo' (quelque chose d'unique nous attend),
 * 'done' (plus rien : on le signale sur la carte et sa fenêtre ne s'ouvre plus),
 * ou null (service permanent : marchand, soigneur, artisan…).
 */
function npcStatus(npc) {
  if (!run.value || !npc || run.value.metadata?.isTutorial) {
    return null
  }
  // « déjà fait » se lit pour le héros de cet écran : un autre joueur peut avoir fini, pas lui
  const mine = npcStateFor(npc, heroId.value)
  if (npc.role === 'challenger' || npc.role === 'duelist') {
    return mine.completed ? 'done' : 'todo'
  }
  if (npc.role === 'shrine') {
    return hero.value.lunarBlessingReceived ? 'done' : 'todo'
  }
  // cage, cercle rituel, autel assiégé : à voir tant que l'événement de l'étage est en cours
  if (npc.role === 'prisoner' || npc.role === 'ritual' || npc.role === 'defense_altar') {
    return activeMapState.value?.event?.status === 'active' ? 'todo' : 'done'
  }
  // un artisan qui attend qu'on l'aide : il part pour le campement dès que c'est fait
  if (npc.role === 'artisan') {
    return 'todo'
  }
  if (npc.role === 'gambler') {
    // tant qu'il a de quoi suivre une mise (ou qu'une partie est en cours avec lui)
    return gamblerCanPlay(npc) || hero.value.twentyOne?.npcId === npc.id ? 'todo' : 'done'
  }
  if (npc.role === 'lore') {
    const riddle = heroRiddle(npc)
    if (riddle && !riddle.locked) return 'todo'
    return mine.met ? 'done' : 'todo'
  }
  if (npc.role === 'hell_keeper') {
    // le Passeur des Enfers : tant que son énigme attend une réponse
    const riddle = heroRiddle(npc)
    return riddle && !riddle.locked ? 'todo' : 'done'
  }
  if (npc.role === 'quest') {
    const quests = availableQuestsForNpc(run.value, heroId.value, npc.id)
    if (!quests.length) return mine.met ? 'done' : 'todo'
    const active = hero.value.quests.active
    const pending = quests.some((quest) => !active.includes(quest.id) || isQuestComplete(run.value, heroId.value, quest.id))
    return pending ? 'todo' : null
  }
  return null
}

const NPC_DONE_LINES = {
  challenger: (name) => `${name} a rangé ses dés : la partie est jouée.`,
  duelist: () => DUELIST.done,
  shrine: () => 'L’autel est apaisé : sa bénédiction est déjà en toi.',
  defense_altar: () => 'L’autel est sauvé : sa flamme brûle, tranquille.',
  ritual: () => 'Le cercle est éteint.',
  gambler: (name) => `${name} n’a plus un sou : il a rangé ses dés.`,
  lore: (name) => `${name} n’a plus rien à t’apprendre.`,
  quest: (name) => `${name} n’a plus de travail pour toi.`,
}

/** Mot d'accueil d'un PNJ déjà rencontré : on ne lui fait pas répéter sa présentation. */
const NPC_RETURN_LINES = {
  merchant: 'Te revoilà. Regarde donc mes étals.',
  healer: 'Encore toi ? Montre-moi ces blessures.',
  respec: 'Tu veux revoir tes choix ? Je t’écoute.',
  quest: 'Alors, où en es-tu ?',
  lore: 'Te revoilà. Mon énigme t’attend toujours.',
  shrine: 'L’autel attend, silencieux.',
  runic_forge: 'Les runes se rallument à ton approche.',
  prisoner: 'Alors, cette clé ? Le geôlier ne la lâchera pas vivant.',
  ritual: 'L’orbe bat toujours. Le temps presse.',
  defense_altar: 'La flamme tient encore. Ils reviendront.',
}

const npcGreeting = ref('')

/** Libellés d'une cible : `name` pour la pastille de choix, `label` pour l'action. */
function describeInteraction(choice) {
  if (choice.kind === 'npc') {
    const name = choice.entity.name
    // la forge runique est un établi, pas quelqu'un à qui parler
    if (choice.entity.role === 'runic_forge') return { type: 'runic_forge', name, label: 'Utiliser la forge runique' }
    if (choice.entity.role === 'ritual' && choice.rank !== 4) return { type: 'npc', name, label: 'Examiner le cercle rituel' }
    if (choice.entity.role === 'defense_altar' && choice.rank !== 4) return { type: 'npc', name, label: 'Examiner l’autel assiégé' }
    return choice.rank === 4
      ? { type: 'npc_done', name, label: `${name} : plus rien à faire`, done: true }
      : { type: 'npc', name, label: `Parler à ${name}` }
  }
  if (choice.kind === 'chest') {
    return { type: 'chest', name: 'Coffre', label: 'Ouvrir le coffre' }
  }
  if (choice.kind === 'resource') {
    const name = WORK_TABLE[choice.entity.type]?.name ?? 'Ressource'
    const plan = harvestPlan(run.value, heroId.value, choice.entity)
    const tool = TOOLS[plan?.tool]
    // sans l'outil qu'il faut, le bouton le dit (et montre l'outil qui manque)
    if (plan?.reason) return { type: 'resource', name, label: plan.reason, done: true, icon: tool?.icon(Math.max(1, plan.tier)) }
    // une torche allumée : les ronces et les toiles brûlent d'un coup
    if (plan?.burn) return { type: 'resource', name, label: `Brûler : ${name}` }
    const verb = !tool || plan.bare ? 'Cueillir' : (WORK_TABLE[choice.entity.type]?.verb ?? tool.verb)
    const icon = !tool || plan.bare ? undefined : tool.icon(plan.tier)
    // à l'ouvrage : le bouton compte le temps qu'il reste (un pas, et on lâche)
    if (plan.working) {
      const left = Math.max(1, Math.ceil(plan.left))
      return { type: 'resource', name, label: `${verb}… ${left} s`, busy: true, progress: plan.progress, left, icon }
    }
    return { type: 'resource', name, label: `${verb} : ${name}`, icon }
  }
  if (choice.kind === 'barrel') {
    return { type: 'barrel', name: 'Tonneau de poudre', label: choice.entity.far ? 'Faire sauter le tonneau' : 'Allumer la mèche du tonneau' }
  }
  if (choice.kind === 'obstacle') {
    const gear = choice.entity
    const name = OBSTACLES[gear.kind]?.name ?? 'Obstacle'
    if (gear.kind === 'bridge') {
      const wood = Math.max(0, (gear.cost?.wood ?? 0) - (gear.paid?.wood ?? 0))
      return { type: 'obstacle', name, label: `Bâtir le pont : ${wood} bois`, icon: PLANK_ICON }
    }
    return { type: 'obstacle', name, label: 'Ouvrir la porte runique', icon: '/assets/Icons/ui/key.png' }
  }
  if (choice.kind === 'block') {
    const name = BLOCK_KINDS[choice.entity.kind]?.name ?? 'Bloc'
    const held = blockGrab.value?.id === choice.entity.id
    return { type: 'block', name, label: held ? `Lâcher : ${name}` : `Tenir : ${name} (puis reculer pour le tirer)`, icon: `/assets/sprites/obstacles/block_${choice.entity.kind === 'crate' ? 'crate' : 'stone'}_icon.svg` }
  }
  if (choice.kind === 'rune') {
    return { type: 'rune', name: 'Rune de retour', label: 'Ramener les blocs à leur place', icon: '/assets/sprites/obstacles/rune_icon.svg' }
  }
  if (choice.kind === 'bag') {
    return { type: 'bag', name: 'Butin', label: `Fouiller le butin : ${choice.entity.name}` }
  }
  if (choice.kind === 'ally') {
    return { type: 'ally', name: choice.entity.name, label: `Donner à ${choice.entity.name}` }
  }
  if (choice.kind === 'fallen') {
    // (à côté de « Relever Bo », la pastille dit ce qu'elle ouvre : son sac)
    return { type: 'fallen', name: `Sac de ${choice.entity.name}`, label: `Fouiller le sac de ${choice.entity.name}` }
  }
  if (choice.kind === 'snared') {
    return { type: 'snared', name: choice.entity.name, label: `Libérer ${choice.entity.name} du piège` }
  }
  if (choice.kind === 'corpse') {
    const spell = hero.value?.classId === 'healer' && (hero.value?.mana ?? 0) >= 40
    return { type: 'corpse', name: choice.entity.name, label: `Relever ${choice.entity.name} (${spell ? 'sort, 40 mana' : 'pierre de résurrection'})` }
  }
  return { type: 'lever', name: 'Levier', label: 'Actionner le levier' }
}

const primaryInteractionTarget = computed(() => (focusedInteraction.value ? describeInteraction(focusedInteraction.value) : null))

// la cible choisie n'est plus à portée, ou c'est un PNJ qui vient de tout donner : retour au choix par défaut
watch(
  () => [interactionChoices.value.map((choice) => choice.key).join('|'), focusedInteraction.value?.rank, npcOpen.value],
  () => {
    if (!interactionFocusKey.value) return
    const pinned = interactionChoices.value.find((choice) => choice.key === interactionFocusKey.value)
    if (!pinned || (pinned.rank === 4 && !npcOpen.value)) interactionFocusKey.value = null
  },
)

/** Passe à la cible suivante (Tab, stick de la manette). */
function cycleInteractionFocus() {
  const choices = interactionChoices.value
  if (choices.length < 2) return
  const at = choices.findIndex((choice) => choice.key === focusedInteraction.value?.key)
  interactionFocusKey.value = choices[(at + 1) % choices.length].key
  playSfx('tab')
}

const leverOpenedWalls = reactive(new Set())
const leverJustActivated = reactive(new Set())
const leverJustReset = reactive(new Set())

/*
 * Outils de test (voir game/debugTools.js) : une fenêtre du menu, derrière un identifiant et un mot de
 * passe, avec un bouton par fonctionnalité. Une fois ouverte, elle le reste jusqu'à la fermeture de l'onglet.
 */
const ADMIN_KEY = 'rpg.outils-de-test'
const wardrobeOpen = ref(false)
const wardrobeGallery = ref(false)
const adminOpen = ref(false)
const adminUnlocked = ref(typeof sessionStorage !== 'undefined' && sessionStorage.getItem(ADMIN_KEY) === '1')
const adminLogin = reactive({ id: '', password: '', error: '' })
const adminFamilies = computed(() => testTools(gameEngine))

function openAdminTools() {
  closeSystemMenu()
  adminLogin.error = ''
  adminOpen.value = true
}

function submitAdminLogin() {
  if (!checkAdmin(adminLogin.id, adminLogin.password)) {
    adminLogin.error = 'Identifiant ou mot de passe incorrect.'
    adminLogin.password = ''
    return
  }
  adminUnlocked.value = true
  adminLogin.password = ''
  adminLogin.error = ''
  try {
    sessionStorage.setItem(ADMIN_KEY, '1')
  } catch {
    // pas de stockage : il faudra se réidentifier
  }
}

function lockAdminTools() {
  adminUnlocked.value = false
  try {
    sessionStorage.removeItem(ADMIN_KEY)
  } catch {
    // rien à effacer
  }
}

function useTestTool(tool) {
  if (!run.value || !adminUnlocked.value) return
  if (coop.role === 'guest') {
    setInfo('À plusieurs, c’est l’hôte qui lance les outils de test.')
    return
  }
  const result = runTestTool({ engine: gameEngine, run: run.value, pid: heroId.value }, tool.id)
  if (result.openWardrobe) {
    adminOpen.value = false
    wardrobeGallery.value = Boolean(result.gallery)
    wardrobeOpen.value = true
    return
  }
  if (result.openAtlas) {
    adminOpen.value = false
    atlasOpen.value = true
    return
  }
  setInfo(result.message)
  if (!result.ok) return
  adminOpen.value = false
  npcOpen.value = false
  syncMapPlayerToRun()
  persistRun()
}
const playerSpeechBubble = ref('')
let speechBubbleTimer = null
const puzzleHintShownMaps = reactive(new Set())

function showSpeechBubble(text) {
  clearTimeout(speechBubbleTimer)
  playerSpeechBubble.value = text
  speechBubbleTimer = setTimeout(() => { playerSpeechBubble.value = '' }, 3400)
}

function triggerPrimaryInteraction() {
  triggerInteraction(focusedInteraction.value)
}

/*
 * Tenir un bloc pour le tirer : on garde le bouton d'action (ou E) enfoncé face au bloc, et l'on recule.
 * Un appui bref le tient sans avoir à garder le doigt dessus (au téléphone, le pouce est déjà pris par
 * la croix) : un second appui le lâche, comme s'en écarter.
 */
const GRAB_TAP_MS = 280
const blockGrab = ref(/** @type {{ id: string, at: number, held: boolean } | null} */ (null))
let grabHandledAt = 0
/** Le bloc que tient le héros, s'il est toujours contre lui. */
const heldBlock = computed(() => {
  const grab = blockGrab.value
  if (!grab || !run.value || !hero.value || heroCombat.value) return null
  const block = (activeMapState.value?.blocks ?? []).find((entry) => entry.id === grab.id)
  const { x, y } = hero.value.position
  return block && Math.abs(block.x - x) + Math.abs(block.y - y) === 1 ? block : null
})
watch(heldBlock, (block) => {
  if (!block && blockGrab.value) blockGrab.value = null
})
/** La touche E se relève : elle lâche le bloc tenu (voir grabEnd). */
function keyUpHandler(event) {
  if (event.key?.toLowerCase() === 'e') grabEnd()
}
/** Le bouton d'action (ou E) s'enfonce : rend vrai s'il a saisi ou lâché un bloc. */
function grabStart() {
  const focused = focusedInteraction.value
  if (focused?.kind !== 'block' || heroCombat.value) return false
  grabHandledAt = performance.now()
  if (blockGrab.value) {
    blockGrab.value = null
    return true
  }
  interactionFocusKey.value = focused.key
  blockGrab.value = { id: focused.entity.id, at: grabHandledAt, held: true }
  playSfx('click')
  return true
}
/** Il se relève : après un appui bref le bloc reste tenu, après un appui long il est lâché. */
function grabEnd() {
  const grab = blockGrab.value
  if (!grab?.held) return
  if (performance.now() - grab.at < GRAB_TAP_MS) grab.held = false
  else blockGrab.value = null
}

/** Interagit avec une cible à portée (celle du bouton, ou celle choisie sur la carte / dans la liste). */
async function triggerInteraction(choice) {
  if (!run.value || !choice) {
    return
  }
  // la cible reste choisie tant qu'elle est à portée : sa fenêtre s'appuie dessus
  interactionFocusKey.value = choice.key
  if (choice.kind === 'npc') {
    openNpcPanel()
  } else if (choice.kind === 'chest') {
    openChestAction()
  } else if (choice.kind === 'resource') {
    harvestAction()
  } else if (choice.kind === 'barrel') {
    igniteBarrelAction(choice.entity)
  } else if (choice.kind === 'obstacle') {
    // un pont à bâtir, une porte runique (le brasero passe par le bouton de la torche)
    const result = await act('useObstacle', choice.entity.id)
    if (!result?.ok) {
      if (result?.reason) setInfo(result.reason)
      playSfx('deny')
    } else if (result.obstacle === 'bridge' && !result.built) {
      setInfo(`Planches posées : il manque encore ${Object.values(result.left ?? {}).reduce((sum, value) => sum + value, 0)} bois.`)
    }
    persistRun()
  } else if (choice.kind === 'block') {
    // (le bouton l'a déjà saisi en s'enfonçant ; au clavier sur le bouton, ou sur la carte : un appui bref)
    if (performance.now() - grabHandledAt > 500 && grabStart()) grabEnd()
  } else if (choice.kind === 'rune') {
    const result = await act('resetPuzzle', choice.entity.id)
    if (!result?.ok) {
      if (result?.reason) setInfo(result.reason)
      playSfx('deny')
    }
    persistRun()
  } else if (choice.kind === 'ally') {
    tradeGold.value = 0
    tradeMode.value = 'give'
    tradeWithId.value = choice.entity.id
  } else if (choice.kind === 'fallen') {
    tradeMode.value = 'take'
    tradeWithId.value = choice.entity.id
  } else if (choice.kind === 'bag') {
    lootBagId.value = choice.entity.id
  } else if (choice.kind === 'snared') {
    const result = await act('freeAlly', choice.entity.id)
    if (result?.ok) {
      playSfx('grind')
      setInfo(`${choice.entity.name} est libre !`)
    } else if (result?.reason) {
      setInfo(result.reason)
    }
    persistRun()
  } else if (choice.kind === 'corpse') {
    const result = await act('resurrectAlly', choice.entity.id)
    if (result?.ok) {
      playUiSound(UI_SOUND_BANK.levelUp, 0.3)
      setInfo(`${choice.entity.name} est debout !`)
    } else if (result?.reason) {
      setInfo(result.reason)
    }
    persistRun()
  } else if (choice.kind === 'lever') {
    const leverId = choice.entity.id
    const result = await act('activateLever', leverId)
    if (result.ok) {
      if (result.wrongSequence) {
        // Mauvais ordre — animer tous les leviers du puzzle en shake rouge
        for (const id of result.resetLevers ?? []) {
          leverJustReset.add(id)
          window.setTimeout(() => leverJustReset.delete(id), 650)
        }
        setInfo('Mauvais ordre — les leviers se réinitialisent !')
      } else if (result.puzzleComplete) {
        // Succès : ouvrir les murs avec animation
        leverJustActivated.add(leverId)
        window.setTimeout(() => leverJustActivated.delete(leverId), 700)
        for (const pos of result.openedPositions ?? []) {
          const key = `${pos.x},${pos.y}`
          leverOpenedWalls.add(key)
          window.setTimeout(() => leverOpenedWalls.delete(key), 1800)
        }
        setInfo('La séquence est juste ! Un passage s\'ouvre dans les ombres...')
      } else if (result.puzzleProgress) {
        leverJustActivated.add(leverId)
        window.setTimeout(() => leverJustActivated.delete(leverId), 700)
        setInfo(`Levier ${result.step}/${result.total} — continuez la séquence.`)
      } else if (result.coopOpened || result.coopWaiting) {
        // un levier de réserve : il en faut deux, tirés par deux joueurs à quelques secondes d'écart
        leverJustActivated.add(leverId)
        window.setTimeout(() => leverJustActivated.delete(leverId), 700)
        for (const pos of result.openedPositions ?? []) {
          const key = `${pos.x},${pos.y}`
          leverOpenedWalls.add(key)
          window.setTimeout(() => leverOpenedWalls.delete(key), 1800)
        }
        setInfo(result.coopOpened
          ? 'Les deux leviers ensemble : la herse de la réserve se lève !'
          : result.alone ? 'Seul, impossible : il faut un joueur à chaque levier.' : 'Levier tiré : quelques secondes pour que l’autre le soit aussi !')
      } else {
        // Levier standard
        leverJustActivated.add(leverId)
        window.setTimeout(() => leverJustActivated.delete(leverId), 700)
        for (const pos of result.openedPositions ?? []) {
          const key = `${pos.x},${pos.y}`
          leverOpenedWalls.add(key)
          window.setTimeout(() => leverOpenedWalls.delete(key), 1800)
        }
        setInfo(result.opened === 'drawbridge' ? 'Le pont-levis s’abaisse !' : result.opened ? 'La grille se lève dans un grincement !' : result.buried ? `Un coffre enfoui remonte ${result.where} : suis la colonne de lumière !` : result.cache ? `Une cache s’ouvre ${result.where} : suis la colonne de lumière !` : 'Un passage secret s\'ouvre dans un grondement de pierre !')
        if (result.cache) playSfx('grind')
      }
    } else {
      setInfo(result.reason ?? 'Impossible d\'actionner le levier.')
    }
  }
}

/** L'image d'un monstre : la sienne, ou celle de sa phase pour un boss qui change d'allure (Cerbère). */
function enemyAssetFor(templateId, phase = 0) {
  const template = ENEMY_TEMPLATES[templateId]
  return template?.pattern?.phaseAssets?.[phase] ?? template?.asset ?? ''
}

const combatEnemy = computed(() => {
  if (!heroCombat.value) {
    return null
  }
  const template = ENEMY_TEMPLATES[heroCombat.value.enemyTemplateId] ?? null
  // (un boss à phases porte l'allure de sa phase)
  return template?.pattern?.phaseAssets ? { ...template, asset: enemyAssetFor(template.id, heroCombat.value.patternPhase ?? 0) } : template
})

/*
 * La cinématique d'un boss qui change de phase (voir gateBossPhase dans le moteur, et le composant
 * BossCinematic) : tous ceux qui se battent contre lui, ou qui sont sur sa carte, la voient. Chacun
 * peut la passer : elle quitte son écran, et le combat reprend quand tous ceux qui se battent l'ont
 * passée (ou qu'elle est finie).
 */
const bossCinematic = ref(null)
const bossSceneCombat = computed(() => heroCombat.value ?? run.value?.combats?.find((combat) => combat.mapId === hero.value?.mapId && hero.value?.phase !== 'hub') ?? null)

async function skipBossCinematic() {
  if (!bossCinematic.value) return
  bossCinematic.value = null
  // (celui qui regarde depuis la carte sans se battre ne fait attendre personne)
  if (!heroCombat.value?.cinematic || heroCombat.value.cinematic.done) return
  await act('skipBossCinematic')
}

function endBossCinematic() {
  bossCinematic.value = null
}

watch(
  () => {
    const combat = bossSceneCombat.value
    return combat?.cinematic ? `${combat.id}:${combat.cinematic.seq}` : ''
  },
  (key, before) => {
    // (à l'ouverture de la partie, une cinématique déjà passée ne se rejoue pas)
    if (!key || before === undefined) return
    const combat = bossSceneCombat.value
    const scene = combat.cinematic
    // (ni pour celui qui arrive sur la carte après coup)
    if (scene.done) return
    const template = ENEMY_TEMPLATES[scene.templateId]
    const art = template?.pattern?.cinematics?.[scene.phase]
    // un boss sans images de cinématique : ses planches de combat, avant et après
    const still = (phase) => ({ src: enemyAssetFor(scene.templateId, Math.max(0, phase)), w: 64, h: 64, ground: 60 })
    bossCinematic.value = {
      key,
      awakening: scene.templateId === 'boss_cerberus',
      phase: scene.phase,
      of: scene.of,
      title: scene.title,
      text: scene.text,
      name: template?.name ?? '',
      wounded: art?.wounded ?? still(scene.phase - 1),
      roar: art?.roar ?? still(scene.phase),
      closeUp: art?.closeUp ?? { ...still(scene.phase), eyes: 24 },
      panels: art?.panels ?? 1,
      backdrop: combatBackdrop.value,
    }
  },
  { immediate: true },
)

/*
 * La mort d'un boss qui a sa scène (Cerbère) : la carte la note (`bossFall`, voir noteBossFall dans le
 * moteur) et tous ceux qui s'y trouvent la voient, qu'ils se soient battus ou non. Le combat est fini :
 * la passer ne fait attendre personne. Elle ne se joue ni à l'ouverture d'une partie, ni pour celui qui
 * arrive dans la salle après coup.
 */
watch(
  () => `${hero.value?.phase === 'hub' ? '' : (hero.value?.mapId ?? '')}|${activeMapState.value?.bossFall?.seq ?? 0}`,
  (key, before) => {
    if (before === undefined) return
    const [mapId, seq] = key.split('|')
    if (!mapId || !Number(seq) || before.split('|')[0] !== mapId) return
    const fallen = activeMapState.value.bossFall
    const template = ENEMY_TEMPLATES[fallen.templateId]
    const scene = template?.pattern?.deathScene
    if (!scene) return
    const last = Math.max(0, (template.pattern.phases?.length ?? 1) - 1)
    bossCinematic.value = {
      key: `fall:${key}`,
      kind: 'death',
      phase: last,
      of: last + 1,
      title: scene.title,
      text: scene.text,
      name: template.name,
      stand: scene.stand,
      fall: scene.fall,
      closeUp: scene.closeUp,
      panels: scene.panels ?? 1,
      backdrop: combatBackdrop.value,
    }
  },
  { immediate: true },
)

/** Le décor du combat : volcanique dans la Salle des Enfers, de plus en plus embrasé avec les phases du boss. */
const combatBackdrop = computed(() => (activeMap.value?.isHell ? 'volcano' : ''))
const combatBackdropPhase = computed(() => bossSceneCombat.value?.patternPhase ?? run.value?.world?.maps?.[hero.value?.mapId]?.enemies?.find((enemy) => enemy.isBoss)?.phase ?? 0)
const characterStatRows = computed(() => {
  if (!run.value || !stats.value) {
    return []
  }
  const list = [
    { id: 'max-hp', label: 'PV max', value: stats.value.maxHp },
    { id: 'max-mana', label: 'Mana max', value: stats.value.maxMana },
    { id: 'atk', label: 'Attaque', value: stats.value.attack },
    { id: 'def', label: 'Défense', value: stats.value.defense },
    { id: 'crit', label: 'Critique', value: `${Math.round((stats.value.critChance ?? 0) * 100)}%` },
    { id: 'dodge', label: 'Esquive', value: `${Math.round((stats.value.dodgeChance ?? 0) * 100)}%` },
    { id: 'speed', label: 'Vitesse', value: stats.value.speed },
    { id: 'move-speed', label: 'Marche', value: `+${Math.round((stats.value.moveSpeedPercent ?? 0) * 100)}%`, tip: 'Vitesse de déplacement sur la carte' },
  ]
  const magicPower = Math.max(1, Math.round(stats.value.attack * (1 + (stats.value.spellPowerPercent ?? 0))))
  list.push({ id: 'magic', label: 'Magie', value: magicPower, tip: 'Puissance magique' })
  return list
})
const passiveResetRemaining = computed(() => {
  if (!run.value) {
    return PASSIVE_RESET_RULES.limit
  }
  const used = hero.value.passiveResetsUsed ?? 0
  return Math.max(0, PASSIVE_RESET_RULES.limit - used)
})
const passivePointBadge = computed(() => Math.max(0, hero.value?.passivePoints ?? 0))
const merchantShopEntries = computed(() =>
  CONSUMABLES_SHOP.filter((shop) => !shop.groupOnly || groupCampaign.value).map((shop) => {
    const limited = (shop.stock ?? 0) > 0
    const remaining = limited ? run.value?.world?.shopStock?.[shop.id] ?? shop.stock ?? 0 : null
    return {
      ...shop,
      kind: 'consumable',
      limited,
      remaining,
    }
  }),
)
const consumableItems = computed(() => {
  if (!run.value) {
    return []
  }
  return hero.value.inventory.filter((entry) => entry.kind === 'consumable')
})
const combatLogEntries = computed(() => (run.value ? hero.value.eventLog.slice(0, 25) : []))
const fleeRate = computed(() => {
  if (!heroCombat.value) {
    return 0
  }
  return Math.round(getFleeChance(run.value, heroId.value) * 100)
})
const shouldEmphasizeEndTurn = computed(() => {
  if (!heroCombat.value || heroCombat.value.actor !== 'player' || heroWaiting.value || combatFeedHold.value) {
    return false
  }
  const canAttack = normalAttackReady()
  const canUseSkill = unlockedPlayerSkills.value.some((skill) => skillReady(skill))
  return !canAttack && !canUseSkill
})
const npcDialogueSceneEnabled = computed(() => {
  const role = currentNpc.value?.role ?? ''
  return role !== 'merchant' && role !== 'wandering_merchant' && role !== 'runic_forge'
})
const wanderingMerchantStock = computed(() => {
  if (!run.value || !wanderingMerchantModal.value) return []
  const id = wanderingMerchantModal.value.npcId
  const npc = activeMapState.value?.npcs.find(npc => npc.id === id && npc.role === 'wandering_merchant')
  return merchantStockFor(npc?.stock, hero.value.classId)
})
const npcIdleSprite = computed(() => {
  const source = currentNpc.value?.portrait ?? ''
  return spriteSetForSource(source).idle || source
})
const merchantIdleSprite = computed(() => {
  const source = wanderingMerchantModal.value?.portrait ?? ''
  return spriteSetForSource(source).idle || source
})

const INVENTORY_GROUP_DEFS = [
  { id: 'weapon', label: 'Armes', icon: '/assets/Icons/gear/sword.png' },
  { id: 'armor', label: 'Armures', icon: '/assets/Icons/gear/armor.png' },
  { id: 'trinket', label: 'Bijoux', icon: '/assets/Icons/gear/trinket.png' },
  { id: 'consumable', label: 'Consommables', icon: '/assets/Icons/potion.png' },
  { id: 'other', label: 'Divers', icon: '/assets/Icons/backpack.png' },
]
const AZERTY_SKILL_KEYS = ['&', 'é', '"', "'", '(']
const COMBAT_CONSUMABLE_GROUP_DEFS = [
  { id: 'regen', label: 'Soins et mana', icon: '/assets/Icons/potion.png' },
  { id: 'buff', label: 'Renforts', icon: '/assets/Icons/skills.png' },
  { id: 'utility', label: 'Utilitaire', icon: '/assets/Icons/gear/armor.png' },
]


const isInHub = computed(() => hero.value?.phase === 'hub')

/*
 * Ce qu'on annonce en arrivant sur une carte, en plus de la ligne du journal : ses deux boss (à
 * plusieurs, sur les cartes avancées, voir addTwinBoss dans le moteur) et sa forge runique. On le dit
 * aussi quand le second boss arrive sur la carte où l'on se trouve (ancienne sauvegarde).
 */
const bossesHere = computed(() => (activeMapState.value?.enemies ?? []).filter((enemy) => enemy.isBoss && enemy.alive).length)
const runicForgeHere = computed(() => (activeMapState.value?.npcs ?? []).some((npc) => npc.role === 'runic_forge'))
watch(
  () => [hero.value?.mapId ?? null, hero.value?.phase ?? null, bossesHere.value, runicForgeHere.value],
  ([mapId, phase, left, forge], [oldMapId, oldPhase, oldLeft, oldForge] = []) => {
    if (phase !== 'exploring') return
    const arrived = mapId !== oldMapId || phase !== oldPhase
    const lines = []
    if (left >= 2 && (arrived || (oldLeft ?? 0) < 2)) lines.push('Deux boss à vaincre dans cette zone.')
    if (forge && (arrived || !oldForge)) lines.push('Une forge runique brûle quelque part ici.')
    if (lines.length) setInfo(lines.join(' '))
  },
)
const hubNextLevel = computed(() => (run.value ? nextLevelInfo(run.value, heroId.value) : null))
const forgeSelectedItem = computed(() => {
  if (!run.value || !forgeSelectedItemId.value) return null
  const inv = hero.value.inventory.find((i) => i.id === forgeSelectedItemId.value)
  if (inv) return inv
  for (const slot of ['weapon', 'armor', 'trinket']) {
    if (hero.value.equipment[slot]?.id === forgeSelectedItemId.value) return hero.value.equipment[slot]
  }
  return null
})
const forgeUpgradeCost = computed(() =>
  run.value && forgeSelectedItemId.value ? upgradeCostInfo(run.value, heroId.value, forgeSelectedItemId.value) : null,
)
const forgeRarityUpgradeCost = computed(() =>
  run.value && forgeSelectedItemId.value ? rarityUpgradeCostInfo(run.value, heroId.value, forgeSelectedItemId.value) : null,
)
const forgeStabilityShardCost = computed(() => {
  return stabilityShardCost(forgeSelectedItem.value)
})
const forgeSocketInfo = computed(() =>
  run.value && forgeSelectedItemId.value ? socketInfoForItem(run.value, heroId.value, forgeSelectedItemId.value, { atNpc: Boolean(spiritSocketerModal.value) }) : null,
)
const hubEquipmentItems = computed(() => {
  if (!run.value) return []
  const items = []
  for (const slot of ['weapon', 'armor', 'trinket']) {
    const eq = hero.value.equipment[slot]
    if (eq) items.push({ ...eq, _isEquipped: true })
  }
  return items
})
const hubInventoryEquipment = computed(() => {
  if (!run.value) return []
  return hero.value.inventory.filter((i) => i.kind === 'equipment')
})

function consumableGroupIdFromEffect(effect) {
  if (effect === 'heal_50' || effect === 'heal_80' || effect === 'mana_60' || effect === 'heal_45_mana_35') {
    return 'regen'
  }
  if (effect === 'buff_resistance' || effect === 'buff_damage' || effect === 'buff_crit') {
    return 'buff'
  }
  return 'utility'
}

const inventoryGroups = computed(() => {
  if (!run.value) {
    return []
  }

  const groups = INVENTORY_GROUP_DEFS.map((entry) => ({ ...entry, items: [] }))
  const byId = Object.fromEntries(groups.map((entry) => [entry.id, entry]))

  for (const item of hero.value.inventory) {
    if (item.kind === 'consumable') {
      byId.consumable.items.push(item)
      continue
    }
    if (item.kind === 'equipment') {
      if (item.slot === 'weapon') {
        byId.weapon.items.push(item)
        continue
      }
      if (item.slot === 'armor') {
        byId.armor.items.push(item)
        continue
      }
      if (item.slot === 'trinket') {
        byId.trinket.items.push(item)
        continue
      }
    }
    byId.other.items.push(item)
  }

  for (const group of groups) {
    group.items.sort(sortInventoryItems)
  }

  return groups.filter((entry) => entry.items.length > 0)
})
const inventoryActiveGroup = computed(() => inventoryGroups.value.find((entry) => entry.id === inventoryTab.value) ?? null)
const newInventoryCount = computed(() => Object.keys(newInventoryItems).length)

/**
 * Un objet du sac vaut mieux que celui que le héros porte au même emplacement : il peut le manier
 * (armes par classe), et il apporte plus d'attaque et de défense au total — ou l'emplacement est vide.
 */
function isUpgradeFor(item) {
  if (!run.value || item?.kind !== 'equipment' || !item.slot) return false
  if (!canWield(hero.value.classId, item)) return false
  const worn = hero.value.equipment?.[item.slot] ?? null
  if (worn?.id === item.id) return false
  const power = (entry) => (entry?.attack ?? 0) + (entry?.defense ?? 0)
  return !worn || power(item) > power(worn)
}

/** Parmi les objets nouveaux pas encore vus, ceux qui valent mieux que l'équipement porté. */
const newUpgradeCount = computed(() => (run.value ? hero.value.inventory.filter((item) => newInventoryItems[item.id] && isUpgradeFor(item)).length : 0))
const itemDetailItem = computed(() => {
  if (!run.value || !itemDetailModal.value) return null
  const id = itemDetailModal.value
  return (
    hero.value.inventory.find((entry) => entry.id === id) ??
    Object.values(hero.value.equipment).find((entry) => entry?.id === id) ??
    null
  )
})
const itemDetailIsEquipped = computed(() => {
  const item = itemDetailItem.value
  return Boolean(item && hero.value?.equipment?.[item.slot]?.id === item.id)
})

function openItemDetail(item) {
  if (item?.kind !== 'equipment') return
  itemDetailModal.value = item.id
}

const combatConsumableGroups = computed(() => {
  const groups = COMBAT_CONSUMABLE_GROUP_DEFS.map((entry) => ({ ...entry, items: [] }))
  const byId = Object.fromEntries(groups.map((entry) => [entry.id, entry]))

  for (const item of consumableItems.value) {
    const groupId = consumableGroupIdFromEffect(item.effect)
    byId[groupId]?.items.push(item)
  }

  for (const group of groups) {
    group.items.sort(sortInventoryItems)
  }

  return groups
})

function classDisplayName(classId) {
  return CLASS_DEFINITIONS.find((entry) => entry.id === classId)?.name ?? classId
}

/** Les types d'armes d'une classe, prêts à afficher : [{ id, label, icon }]. */
function classWeaponTypes(classId) {
  return (CLASS_WEAPON_TYPES[classId] ?? []).map((type) => WEAPON_TYPES[type])
}

/**
 * Pour une arme : les classes qui la manient, et si le héros en fait partie.
 * Renvoie null pour tout autre objet (armures et bijoux vont à tout le monde).
 */
function wieldInfo(item) {
  if (!isWeapon(item)) return null
  const classId = hero.value?.classId
  const ok = canWield(classId, item)
  const classes = weaponWielders(item.weaponType).map(classDisplayName)
  if (!classes.length) return { ok, text: 'Aucune classe ne manie encore cette arme.' }
  const list = classes.join(', ')
  return { ok, text: ok ? `Maniable par : ${list}` : `Maniable par : ${list} — pas par ton ${classDisplayName(classId)}` }
}
function rarityRank(rarity) {
  const index = RARITY_RANKING.indexOf(rarity)
  return index < 0 ? -1 : index
}

function sortInventoryItems(left, right) {
  const rankDelta = rarityRank(right.rarity) - rarityRank(left.rarity)
  if (rankDelta !== 0) {
    return rankDelta
  }
  const valueDelta = (right.value ?? 0) - (left.value ?? 0)
  if (valueDelta !== 0) {
    return valueDelta
  }
  return (left.name ?? '').localeCompare(right.name ?? '')
}


function inventoryDetail(item) {
  if (item.kind === 'equipment') {
    return `ATK ${item.attack ?? 0} DEF ${item.defense ?? 0}`
  }
  if (item.kind === 'consumable') {
    return `Quantite: ${item.quantity ?? 0}`
  }
  return ''
}

function consumableDescription(effect, item = null) {
  if (effect === 'heal_50' || effect === 'heal_80') {
    const amount = item?.rarity === 'common' ? 50 : 80
    return `Rend ${amount} PV.`
  }
  if (effect === 'mana_60') {
    return 'Rend 60 mana.'
  }
  if (effect === 'heal_45_mana_35') {
    return 'Rend 45 PV et 35 mana.'
  }
  if (effect === 'buff_resistance') {
    return 'Augmente la DEF de 24% pendant 3 tours.'
  }
  if (effect === 'buff_damage') {
    return 'Augmente les degats de 24% pendant 3 tours.'
  }
  if (effect === 'buff_crit') {
    return 'Augmente le critique pendant 3 tours.'
  }
  if (effect === 'cleanse_and_guard') {
    return 'Retire les debuffs et donne un bouclier.'
  }
  if (effect === 'ration') {
    return `Rend ${Math.round(RATIONS.hp * 100)}% des PV et ${Math.round(RATIONS.mana * 100)}% du mana. Ne se garde pas : elle disparaît en quittant cet étage.`
  }
  return 'Objet utilitaire.'
}

function itemQuality(item) {
  if (item?.kind !== 'equipment' || !item.quality) return null
  return EQUIPMENT_QUALITY[item.quality] ?? null
}

function itemDescription(item) {
  if (!item) {
    return ''
  }
  if (item.kind === 'consumable') {
    const fromEffect = consumableDescription(item.effect, item)
    if (fromEffect) return fromEffect
  }
  if (item.description) {
    return item.description
  }
  if (item.kind === 'equipment') {
    const bonuses = []
    if ((item.attack ?? 0) > 0) {
      bonuses.push(`ATK +${item.attack}`)
    }
    if ((item.defense ?? 0) > 0) {
      bonuses.push(`DEF +${item.defense}`)
    }
    return bonuses.join(' | ') || 'Equipement'
  }
  if (item.kind === 'spirit_stone') {
    if (!item.identified) {
      return 'Non identifiée — à faire lire par un esprit identificateur, ou avec une Loupe de sertisseur, avant de la sertir.'
    }
    return (item.affixes ?? []).join(', ') || 'À sertir dans un emplacement d\'équipement.'
  }
  return ''
}

function stoneDisplayAffixes(stone) {
  if (!stone) return ''
  return stone.identified ? (stone.affixes ?? []).join(', ') : 'Non identifiée'
}

function itemSellPrice(item) {
  return sellValueForItem(item)
}

function materialGainsLabel(gained) {
  return (gained ?? [])
    .map((entry) => `+${entry.quantity} ${MATERIAL_LABELS[entry.material] ?? entry.material}`)
    .join(', ')
}

function rarityLabel(rarity) {
  return RARITIES[rarity]?.label ?? rarity ?? ''
}

function consumableGroupLabel(effect) {
  if (consumableGroupIdFromEffect(effect) === 'regen') {
    return 'Categorie: Regeneration'
  }
  if (consumableGroupIdFromEffect(effect) === 'buff') {
    return 'Categorie: Buff'
  }
  return 'Categorie: Utilitaire'
}

function consumableDisableReason(item) {
  if (!run.value || !item || item.kind !== 'consumable') {
    return ''
  }

  const maxHp = stats.value?.maxHp ?? hero.value.hp
  const maxMana = stats.value?.maxMana ?? hero.value.mana
  if (heroCombat.value) {
    if (heroCombat.value.actor !== 'player' || heroWaiting.value || combatFeedHold.value) {
      return 'Attends ton tour.'
    }
    if (heroCombat.value.playerAp < 2) {
      return 'Il faut 2 PA pour utiliser un consommable.'
    }
  }

  if ((item.effect === 'heal_50' || item.effect === 'heal_80') && hero.value.hp >= maxHp) {
    return 'PV déjà au maximum.'
  }
  if (item.effect === 'mana_60' && hero.value.mana >= maxMana) {
    return 'Mana déjà au maximum.'
  }
  if ((item.effect === 'heal_45_mana_35' || item.effect === 'ration') && hero.value.hp >= maxHp && hero.value.mana >= maxMana) {
    return 'PV et mana déjà au maximum.'
  }
  // une ration ne se mange que sur l'étage où elle a été préparée
  return rationBlock(run.value, heroId.value, item)
}

function canUseConsumable(item) {
  return !consumableDisableReason(item)
}

function recipeRequirements(recipeId) {
  return recipeMaterialRequirements(recipeId) ?? {}
}

function recipeRequirementEntries(recipe) {
  const required = recipeRequirements(recipe.id)
  return Object.entries(required).map(([material, needed]) => {
    const owned = hero.value?.materials?.[material] ?? 0
    return {
      material,
      label: MATERIAL_LABELS[material] ?? material,
      needed,
      owned,
      enough: owned >= needed,
    }
  })
}

function canCraftRecipe(recipe) {
  return Boolean(run.value) && canCraft(run.value, heroId.value, recipe.id) && !recipeLockOf(run.value, heroId.value, recipe.id)
}

const campfireCount = computed(() => {
  if (!run.value) return 0
  const item = hero.value.inventory.find(i => i.kind === 'consumable' && i.effect === 'campfire')
  return item?.quantity ?? 0
})

async function handleHubUseCampfire() {
  if (!run.value) return
  const item = hero.value.inventory.find(i => i.kind === 'consumable' && i.effect === 'campfire')
  if (!item) return
  const result = await act('useConsumable', item.id)
  if (!result.ok) setInfo(result.reason)
  else playUiSound(UI_SOUND_BANK.drinkPotion, 0.28)
  persistRun()
}

async function handleHubUseConsumable(itemId) {
  if (!run.value) return
  const result = await act('useConsumable', itemId)
  if (!result.ok) setInfo(result.reason)
  else playUiSound(UI_SOUND_BANK.drinkPotion, 0.28)
  persistRun()
}

const quickTorchItem = computed(() => {
  if (!run.value) return null
  return hero.value.inventory.find(i => i.kind === 'consumable' && (i.effect === 'torch' || i.effect === 'vision_boost')) ?? null
})

/** Un brasero à portée : le bouton de la torche y prend du feu (gratuit), avant d'en brûler une du sac. */
const torchBrazier = computed(() => (run.value && !heroCombat.value ? brazierInReach(run.value, heroId.value) : null))

async function handleQuickUseTorch() {
  const brazier = torchBrazier.value
  if (brazier) {
    const result = await act('useObstacle', brazier.id)
    if (result?.ok) setInfo(`Ta torche brûle : ${result.torch} pas de lumière.`)
    else {
      if (result?.reason) setInfo(result.reason)
      playSfx('deny')
    }
    persistRun()
    return
  }
  if (!quickTorchItem.value) return
  handleHubUseConsumable(quickTorchItem.value.id)
}

/** Les bombes à la ceinture du héros. */
const heroBombs = computed(() => hero.value?.materials?.bomb ?? 0)

/** La ceinture : chaque outil à son rang (0 : il ne l'a pas). */
const beltView = computed(() =>
  TOOL_IDS.map((id) => {
    const tier = hero.value?.tools?.[id] ?? 0
    return { id, tier, icon: TOOLS[id].icon(tier), label: tier ? toolLabel(id, tier) : `${TOOLS[id].name} : aucune` }
  }),
)

// Mini-jeu de forge (équipements uniquement) : 3 frappes réussies d'affilée dans
// une zone qui rétrécit = qualité « Forgé par les dieux ».
const FORGE_GAME_ZONES = [24, 15, 8]
const FORGE_GAME_SPEEDS = [70, 85, 100]
const forgeGame = ref(null)
let forgeGameFrame = null
let forgeGameLast = 0

function forgeGameTick(now) {
  const game = forgeGame.value
  if (!game || game.status !== 'playing') {
    forgeGameFrame = null
    return
  }
  const dt = Math.min(0.05, (now - forgeGameLast) / 1000)
  forgeGameLast = now
  let pos = game.pos + game.dir * FORGE_GAME_SPEEDS[game.round] * dt
  if (pos >= 100) { pos = 100; game.dir = -1 }
  if (pos <= 0) { pos = 0; game.dir = 1 }
  game.pos = pos
  forgeGameFrame = requestAnimationFrame(forgeGameTick)
}

function forgeGameStartRound() {
  const game = forgeGame.value
  const width = FORGE_GAME_ZONES[game.round]
  Object.assign(game, { zoneStart: 5 + Math.random() * (90 - width), zoneWidth: width, status: 'playing', pos: 0, dir: 1 })
  forgeGameLast = performance.now()
  cancelAnimationFrame(forgeGameFrame)
  forgeGameFrame = requestAnimationFrame(forgeGameTick)
}

function startForgeGame(recipeId) {
  forgeGame.value = { recipeId, round: 0, hits: 0, status: 'playing', pos: 0, dir: 1, zoneStart: 0, zoneWidth: 0, item: null, success: false }
  forgeGameStartRound()
}

async function forgeGameFinish(success) {
  const game = forgeGame.value
  if (!game) return
  cancelAnimationFrame(forgeGameFrame)
  forgeGameFrame = null
  const result = await act('craftItem', game.recipeId, { quality: success ? 'perfect' : 'good' })
  if (!result.ok) {
    setInfo(result.reason)
    forgeGame.value = null
    return
  }
  game.status = 'done'
  game.success = success
  game.item = result.item
  playUiSound(success ? UI_SOUND_BANK.levelUp : UI_SOUND_BANK.craft, 0.3)
  persistRun()
}

function forgeGameStrike() {
  const game = forgeGame.value
  if (!game || game.status !== 'playing') return
  const hit = game.pos >= game.zoneStart && game.pos <= game.zoneStart + game.zoneWidth
  cancelAnimationFrame(forgeGameFrame)
  forgeGameFrame = null
  if (!hit) {
    game.status = 'miss'
    playUiSound(UI_SOUND_BANK.forgeFail, 0.3)
    setTimeout(() => forgeGameFinish(false), 700)
    return
  }
  game.hits += 1
  game.status = 'hit'
  playUiSound(UI_SOUND_BANK.craft, 0.25)
  if (game.hits >= FORGE_GAME_ZONES.length) {
    setTimeout(() => forgeGameFinish(true), 700)
    return
  }
  setTimeout(() => {
    if (forgeGame.value !== game) return
    game.round += 1
    forgeGameStartRound()
  }, 450)
}

function closeForgeGame() {
  if (forgeGame.value?.status !== 'done') return
  forgeGame.value = null
}

function isEquipmentRecipe(recipeId) {
  return findRecipe(recipeId)?.result?.kind === 'equipment'
}

async function handleHubCraft(recipeId) {
  if (!run.value) return
  // (le jeu de la forge ne se lance que si la pièce peut vraiment se forger : matériaux et bâtiment)
  if (isEquipmentRecipe(recipeId) && canCraft(run.value, heroId.value, recipeId) && !recipeLockOf(run.value, heroId.value, recipeId)) {
    startForgeGame(recipeId)
    return
  }
  const result = await act('craftItem', recipeId)
  if (!result.ok) {
    setInfo(result.reason)
  } else {
    playUiSound(UI_SOUND_BANK.craft, 0.3)
  }
  persistRun()
}

function clearNewInventoryBadges() {
  for (const key of Object.keys(newInventoryItems)) {
    delete newInventoryItems[key]
  }
}

// l'inventaire s'ouvre sur ce que la pastille annonçait : le nouvel objet meilleur que l'équipement porté ;
// refermé (ou l'onglet « Sac » du campement quitté), ce qui était nouveau a pu être vu
watch(
  () => inventoryModalOpen.value,
  (open, wasOpen) => {
    if (wasOpen && !open) {
      clearNewInventoryBadges()
      return
    }
    if (!open || !run.value) return
    const better = hero.value.inventory.find((item) => newInventoryItems[item.id] && isUpgradeFor(item))
    const group = better ? inventoryGroups.value.find((entry) => entry.items.some((item) => item.id === better.id)) : null
    if (group) {
      inventoryTab.value = group.id
      inventorySelectedId.value = better.id
    }
  },
)
watch(
  () => (campSpot.value ? hubTab.value : ''),
  (tab, previous) => {
    if (previous === 'inventory' && tab !== 'inventory') clearNewInventoryBadges()
  },
)

function markInventoryItemSeen(itemId) {
  if (!itemId || !newInventoryItems[itemId]) {
    return
  }
  delete newInventoryItems[itemId]
}

function itemIsNew(itemId) {
  return Boolean(newInventoryItems[itemId])
}

function inventoryGroupHasNew(groupId) {
  const group = inventoryGroups.value.find((entry) => entry.id === groupId)
  if (!group) {
    return false
  }
  return group.items.some((item) => itemIsNew(item.id))
}









function equippedItemForComparison(item) {
  if (!run.value || item?.kind !== 'equipment') {
    return null
  }
  return hero.value.equipment?.[item.slot] ?? null
}

function equipmentCompareRows(item) {
  if (item?.kind !== 'equipment') {
    return []
  }
  const equipped = equippedItemForComparison(item)
  const candidateAttack = item.attack ?? 0
  const candidateDefense = item.defense ?? 0
  const equippedAttack = equipped?.attack ?? 0
  const equippedDefense = equipped?.defense ?? 0
  return [
    {
      id: 'atk',
      label: 'ATK',
      candidate: candidateAttack,
      equipped: equippedAttack,
      delta: candidateAttack - equippedAttack,
    },
    {
      id: 'def',
      label: 'DEF',
      candidate: candidateDefense,
      equipped: equippedDefense,
      delta: candidateDefense - equippedDefense,
    },
  ]
}


const BONUS_DEFS = Object.fromEntries(EQUIPMENT_BONUS_POOL.map((entry) => [entry.key, entry]))

function itemBonusTotals(item) {
  const totals = {}
  const add = (source) => {
    for (const [key, value] of Object.entries(source ?? {})) {
      totals[key] = (totals[key] ?? 0) + value
    }
  }
  add(item?.bonusStats)
  for (const socket of item?.sockets ?? []) {
    if (socket) add(socket.bonusStats)
  }
  return totals
}

function formatBonusValue(key, value) {
  return BONUS_DEFS[key]?.percent ? `${Math.round(value * 100)}%` : `${Math.round(value)}`
}

function bonusCompareRows(item) {
  if (item?.kind !== 'equipment') {
    return []
  }
  const candidate = itemBonusTotals(item)
  const equipped = itemBonusTotals(equippedItemForComparison(item))
  const keys = [...new Set([...Object.keys(candidate), ...Object.keys(equipped)])]
  return keys.map((key) => {
    const c = candidate[key] ?? 0
    const e = equipped[key] ?? 0
    const delta = c - e
    const percent = BONUS_DEFS[key]?.percent
    const deltaText = delta === 0 ? '0' : `${delta > 0 ? '+' : '−'}${percent ? `${Math.round(Math.abs(delta) * 100)}%` : Math.round(Math.abs(delta))}`
    return {
      id: key,
      label: BONUS_DEFS[key]?.label ?? key,
      candidate: formatBonusValue(key, c),
      equipped: formatBonusValue(key, e),
      delta: Math.round(delta * 1000),
      deltaText,
    }
  })
}

function selectInventoryTab(groupId) {
  inventoryTab.value = groupId
}

const COMBAT_SOUND_BANK = {
  playerAttack: [
    '/assets/sounds/07_human_atk_sword_1.wav',
    '/assets/sounds/07_human_atk_sword_2.wav',
    '/assets/sounds/07_human_atk_sword_3.wav',
  ],
  enemyAttack: [
    '/assets/sounds/17_orc_atk_sword_1.wav',
    '/assets/sounds/17_orc_atk_sword_2.wav',
    '/assets/sounds/17_orc_atk_sword_3.wav',
  ],
  playerCast: [
    '/assets/sounds/10_human_special_atk_1.wav',
    '/assets/sounds/10_human_special_atk_2.wav',
  ],
  enemyCast: [
    '/assets/sounds/20_orc_special_atk.wav',
    '/assets/sounds/18_orc_charge.wav',
  ],
  playerHit: [
    '/assets/sounds/11_human_damage_1.wav',
    '/assets/sounds/11_human_damage_2.wav',
    '/assets/sounds/11_human_damage_3.wav',
  ],
  enemyHit: [
    '/assets/sounds/26_sword_hit_1.wav',
    '/assets/sounds/26_sword_hit_2.wav',
    '/assets/sounds/26_sword_hit_3.wav',
  ],
  playerDeath: ['/assets/sounds/14_human_death_spin.wav'],
  enemyDeath: ['/assets/sounds/24_orc_death_spin.wav'],
}

const UI_SOUND_BANK = {
  chestOpen: [
    '/assets/sounds/01_chest_open_1.wav',
    '/assets/sounds/01_chest_open_2.wav',
    '/assets/sounds/01_chest_open_3.wav',
    '/assets/sounds/01_chest_open_4.wav',
  ],
  portal: ['/assets/sounds/portal-jump.mp3'],
  portal_spawned: ['/assets/sounds/portal_spawn.mp3'],
  uiOpen: ['/assets/sounds/05_door_open_1.mp3', '/assets/sounds/05_door_open_2.mp3'],
  uiClose: ['/assets/sounds/06_door_close_1.mp3', '/assets/sounds/06_door_close_2.mp3'],
  uiConfirm: ['/assets/sounds/04_sack_open_1.wav', '/assets/sounds/04_sack_open_2.wav', '/assets/sounds/04_sack_open_3.wav'],
  sellOrBuy: ['/assets/sounds/sell_or_buy.mp3'],
  levelUp: ['/assets/sounds/level_up.mp3'],
  craft: ['/assets/sounds/craft.mp3'],
  forgeFail: ['/assets/sounds/forge_upgrade_fail.wav'],
  drinkPotion: ['/assets/sounds/drink_potion.wav'],
  passiveGet: ['/assets/sounds/passive_get.mp3'],
  hurt: ['/assets/sounds/hurt_sound.mp3'],
}

const MAP_PLAYER_SPRITES = {
  idle: '/assets/Entities/Characters/Body_A/Animations/Idle_Base/Idle_Down-Sheet.png',
  walk: '/assets/Entities/Characters/Body_A/Animations/Run_Base/Run_Down-Sheet.png',
}


const MAP_PORTAL_SPRITES = {
  secret: '/assets/world/PORTAL RED-Recovered-Recovered-Sheet.png',
  back: '/assets/world/PORTAL BLUE-Sheet.png',
}

const chestArt = (reward, pose = '') => '/assets/world/' + (reward ? 'reliquary' : 'treasure-chest') + pose + '.png'
const MAP_CHEST_SPRITE = chestArt(false)

const MATERIAL_ICONS = {
  wood:               { col: 0, row: 0 },
  resin:              { col: 1, row: 0 },
  ore:                { col: 2, row: 0 },
  obsidian_fragment:  { col: 3, row: 0 },
  ether_drop:         { col: 0, row: 1 },
  herb:               { col: 1, row: 1 },
  bone_dust:          { col: 2, row: 1 },
  boss_shard:         { col: 3, row: 1 },
  misty_heart:        { path: '/assets/Icons/coeur_brumeux.png' },
  stability_shard:    { path: '/assets/Icons/stability_shard.svg' },
  spirit_chisel:      { path: '/assets/Icons/spirit_chisel.svg' },
  revive_charm:       { path: '/assets/Icons/revive_charm.svg' },
  resurrection_stone: { path: '/assets/Icons/resurrection_stone.svg' },
  saltpeter:          { path: '/assets/Icons/materials/saltpeter.svg' },
  mushroom:           { path: '/assets/Icons/materials/mushroom.svg' },
  gem:                { path: '/assets/Icons/materials/gem.svg' },
  mist_crystal:       { path: '/assets/Icons/materials/mist_crystal.svg' },
  ancient_bone:       { path: '/assets/Icons/materials/ancient_bone.svg' },
  queen_silk:         { path: '/assets/Icons/materials/queen_silk.svg' },
  jeweler_loupe:      { path: '/assets/Icons/materials/jeweler_loupe.svg' },
  reforge_stone_epic:      { path: '/assets/Icons/materials/reforge_stone_epic.svg' },
  reforge_stone_legendary: { path: '/assets/Icons/materials/reforge_stone_legendary.svg' },
  reforge_stone_mythic:    { path: '/assets/Icons/materials/reforge_stone_mythic.svg' },
  reforge_stone_unique:    { path: '/assets/Icons/materials/reforge_stone_unique.svg' },
  bomb:               { path: '/assets/Icons/tools/bomb.svg' },
}

function materialIconStyle(key) {
  const icon = MATERIAL_ICONS[key]
  if (!icon) return {}
  if (icon.path) {
    return {
      backgroundImage: `url('${icon.path}')`,
      backgroundSize: 'contain',
      backgroundPosition: 'center',
      backgroundRepeat: 'no-repeat',
    }
  }
  const xPct = icon.col === 0 ? 0 : (icon.col / 3) * 100
  const yPct = icon.row === 0 ? 0 : 100
  return {
    backgroundImage: `url('/assets/Icons/ressources-pixelArt.png')`,
    backgroundSize: '400% 200%',
    backgroundPosition: `${xPct}% ${yPct}%`,
  }
}

const MAP_RESOURCE_SPRITES = {
  ore: { src: '/assets/Environment/Props/Static/Rocks.png', frames: 1, crop: [96, 14, 32, 50] },
  herb: { src: '/assets/Environment/Props/Static/Vegetation.png', frames: 1, crop: [0, 0, 32, 32] },
  // une croûte de cristaux au pied de la paroi (planche de huit images : elle scintille)
  saltpeter: { src: '/assets/sprites/explore/saltpeter.svg', frames: 8 },
  // les ressources de région (mêmes planches : sept images au repos, la huitième s'anime)
  mushroom: { src: '/assets/sprites/explore/mushroom.svg', frames: 8 },
  gem_vein: { src: '/assets/sprites/explore/gem_vein.svg', frames: 8 },
  mist_crystal: { src: '/assets/sprites/explore/mist_crystal.svg', frames: 8 },
  bone_pile: { src: '/assets/sprites/explore/bone_pile.svg', frames: 8 },
  silk_cocoon: { src: '/assets/sprites/explore/silk_cocoon.svg', frames: 8 },
  // les obstacles qu'on dégage à l'outil (mêmes planches), et le tertre d'un coffre enfoui
  rubble: { src: '/assets/sprites/obstacles/rubble.svg', frames: 8 },
  brambles: { src: '/assets/sprites/obstacles/brambles.svg', frames: 8 },
  web: { src: '/assets/sprites/obstacles/web.svg', frames: 8 },
  grate: { src: '/assets/sprites/obstacles/grate.svg', frames: 8 },
  ford: { src: '/assets/sprites/obstacles/ford.svg', frames: 8 },
  mound: { src: '/assets/sprites/obstacles/mound.svg', frames: 1 },
}
const MAP_PURSE_SPRITE = '/assets/sprites/obstacles/purse.svg'
const PLANK_ICON = '/assets/sprites/obstacles/plank.svg'
const MAP_BARREL_SPRITE = '/assets/sprites/explore/barrel.svg'
const MAP_BOMB_SPRITE = '/assets/sprites/explore/bomb.svg'
const BOMB_ICON = '/assets/Icons/tools/bomb.svg'

const BACKGROUND_MUSIC = {
  world: '/assets/musics/Goblins_Den_(Regular).wav',
  battle: '/assets/musics/Goblins_Dance_(Battle).wav',
}

const combatFxTimers = []
const combatSpriteTimers = {
  player: null,
  enemy: null,
}
const spriteMetaCache = new Map()
const combatSpriteMeta = reactive({
  player: {
    src: '',
    frames: 1,
    frameWidth: 1,
    frameHeight: 1,
    occupiedWidth: 1,
    occupiedHeight: 1,
    bottomGapRatio: 0,
  },
  enemy: {
    src: '',
    frames: 1,
    frameWidth: 1,
    frameHeight: 1,
    occupiedWidth: 1,
    occupiedHeight: 1,
    bottomGapRatio: 0,
  },
})
const combatSpriteSet = reactive({
  player: {
    idle: '',
    attack: '',
    cast: '',
    hit: '',
    death: '',
  },
  enemy: {
    idle: '',
    attack: '',
    cast: '',
    hit: '',
    death: '',
  },
})
const combatSpriteFrame = reactive({
  player: 0,
  enemy: 0,
})

const worldMusic = ref(null)
const battleMusic = ref(null)
const audioPools = new Map()
let uiSoundsPrimed = false
const combatPlayerState = ref('idle')
const combatEnemyState = ref('idle')
/** Compte les ennemis entrés en scène pendant un duel (vagues d'un autel) : chaque entrée rejoue son animation. */
const combatEnemyEntrance = ref(0)
const combatStateTokens = reactive({
  player: 0,
  enemy: 0,
})
const combatProjectile = reactive({
  active: false,
  from: 'player',
  tick: 0,
})
const combatImpact = reactive({
  active: false,
  side: 'enemy',
  tick: 0,
})
const combatPopups = reactive({
  player: [],
  enemy: [],
})
/*
 * L'animation de compétence que la scène doit jouer (voir ui/fx/skillFx.js) : chaque compétence a
 * la sienne, avec son bruitage. `from` et `to` désignent les combattants de la scène : 'player' /
 * 'enemy' en duel, 'member:<pid>' / 'foe:<id>' à plusieurs.
 */
const combatFx = ref(null)
let combatFxSeq = 0

function emitCombatFx(spec, from, to) {
  combatFxSeq += 1
  combatFx.value = { id: combatFxSeq, name: spec.fx, from, to }
  playSfx(spec.sound)
}

/** Duel : `side` lance une compétence — sa posture, son animation, son bruitage. */
function playSkillFx(side, spec, delayMs = 0) {
  const other = side === 'player' ? 'enemy' : 'player'
  queueCombatFx(() => {
    setActorState(side, spec.stance === 'attack' ? 'attack' : 'cast', spec.stance === 'attack' ? 320 : 430)
    emitCombatFx(spec, side, spec.aim === 'foe' || spec.aim === 'both' ? [other] : [side])
  }, delayMs)
}

/** La compétence `name` d'un joueur du groupe (d'après sa classe) ou d'un ennemi de la scène. */
function groupSkillByName(view, side, id, name) {
  if (!name) return null
  if (side === 'player') {
    const classId = run.value?.players?.[id]?.classId
    return CLASS_DEFINITIONS.find((entry) => entry.id === classId)?.skills.find((skill) => skill.name === name) ?? null
  }
  const templateId = (view?.foes ?? []).find((foe) => foe.enemyRefId === id)?.enemyTemplateId
  return (ENEMY_TEMPLATES[templateId]?.skills ?? []).find((skill) => skill.name === name) ?? null
}

/**
 * À plusieurs : l'animation d'une compétence qui passe dans le fil du combat. Rend true si elle a
 * été lancée (son bruitage remplace alors le son générique d'attaque).
 */
function playFeedSkillFx(view, entry) {
  const side = entry.side === 'enemy' ? 'enemy' : 'player'
  const actorId = side === 'player' ? entry.pid : entry.foe?.id
  const spec = fxForSkill(groupSkillByName(view, side, actorId, entry.label))
  if (!spec || actorId == null) return false
  const actor = side === 'player' ? `member:${entry.pid}` : `foe:${entry.foe?.id}`
  let to = [actor]
  if (side === 'enemy' && entry.targets?.length) {
    to = entry.targets.map(id => 'member:' + id)
  } else if (spec.aim === 'foe' || spec.aim === 'both') {
    to = [side === 'player' ? `foe:${entry.foe?.id}` : `member:${entry.pid}`]
  } else if (spec.aim === 'ally' || spec.aim === 'allies') {
    // ceux que le sort vient de soigner
    const healed = (entry.effects ?? []).filter((effect) => effect.delta > 0 && effect.on === (side === 'player' ? 'member' : 'foe'))
    if (healed.length) to = healed.map((effect) => `${effect.on}:${effect.id}`)
  }
  markOf(actor).pose = spec.stance
  emitCombatFx(spec, actor, to)
  return true
}
const combatOutro = ref(null)
const combatIntroActive = ref(false)
let combatIntroTimer = null
const lastCombatTopLog = ref('')
const lastPlayerDeaths = ref(0)
let combatPopupSeed = 0
let lootModalTimer = null

const activeCombatView = computed(() => heroCombat.value ?? combatOutro.value)
const combatEnemyVisual = computed(() => {
  if (heroCombat.value) {
    return combatEnemy.value
  }
  if (!combatOutro.value?.enemyTemplateId) {
    return null
  }
  return ENEMY_TEMPLATES[combatOutro.value.enemyTemplateId] ?? null
})
const combatSceneStyle = computed(() => {
  const usesWaterTone = activeMap.value?.background?.toLowerCase?.().includes('water') ?? false
  const glowColor = usesWaterTone ? 'rgba(109, 191, 224, 0.24)' : 'rgba(243, 190, 105, 0.22)'
  return {
    backgroundImage: `radial-gradient(circle at 52% 110%, ${glowColor}, transparent 46%), linear-gradient(178deg, rgba(7, 16, 22, 0.82), rgba(3, 9, 13, 0.96))`,
  }
})
/**
 * Une épreuve de réflexes (l'attaque annoncée d'un boss part) : celle que le joueur doit jouer, ou null.
 * Elle reste à l'écran, réponse donnée, jusqu'à ce que le combat reprenne (à plusieurs : quand tous ont répondu).
 */
const reflexTrial = computed(() => {
  const qte = heroCombat.value?.qte
  if (!qte || qte.done || !qte.for?.includes(heroId.value) || bossCinematic.value) return null
  return {
    seq: qte.seq,
    kind: qte.kind,
    skill: qte.skillId,
    foe: qte.foe,
    name: qte.name,
    duration: qteDuration(qte),
    phase: qte.phase ?? 0,
    arrows: qte.arrows ?? [],
    times: qte.times ?? null,
    beat: qte.beat ?? QTE_RULES.arrowBeatMs[0],
    lead: QTE_RULES.arrowLeadMs,
    answered: qte.answers?.[heroId.value] !== undefined,
  }
})
/** L'épreuve montrée à l'écran : la même, qui s'efface en fondu quand le combat reprend (elle a déjà montré son verdict). */
const shownTrial = ref(null)
let shownTrialTimer = null
watch(
  reflexTrial,
  (trial) => {
    window.clearTimeout(shownTrialTimer)
    if (trial) {
      // (la même épreuve garde son composant : seule une nouvelle le remplace)
      if (shownTrial.value?.seq !== trial.seq) shownTrial.value = trial
    } else if (shownTrial.value) {
      shownTrialTimer = window.setTimeout(() => { shownTrial.value = null }, heroCombat.value ? 120 : 0)
    }
  },
  { immediate: true },
)
/** Écran tactile : chaque couloir de l'épreuve porte une grande touche, sous le pouce. */
const touchScreen = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(hover: none), (pointer: coarse)').matches

async function answerReflex(seq, value) {
  if (!run.value || !heroCombat.value) return
  await act('answerQte', seq, value)
}

/** Un autel assiégé : la vague en cours (ou le meneur), que l'écran de combat annonce quand elle surgit. */
const combatSiegeView = computed(() => {
  const siege = heroCombat.value?.siege
  if (!siege) return null
  return { seq: siege.seq ?? 1, text: siege.leader ? 'Le meneur' : `Vague ${siege.wave}/${siege.waves}`, leader: Boolean(siege.leader) }
})
watch(
  () => combatSiegeView.value?.seq ?? 0,
  (seq, previous) => {
    // (la première vague a déjà le bruit de l'entrée en combat)
    if (seq > 1 && seq !== previous) playSfx(combatSiegeView.value.leader ? 'fx-roar' : 'slam')
  },
)
/** À plusieurs : j'ai passé la cinématique du boss, un allié la regarde encore — le combat attend. */
const cinematicWaiting = computed(() => Boolean(heroCombat.value?.group && heroCombat.value.cinematic && !heroCombat.value.cinematic.done && !bossCinematic.value))
const combatTurnLabel = computed(() => {
  if (heroCombat.value?.group) {
    if (heroCombat.value.party?.[heroId.value]?.down) return 'Tu es à terre'
    // (sur le bandeau du tour : il ne déplace rien à l'écran)
    if (cinematicWaiting.value) return 'Le combat va reprendre'
    if (heroCombat.value.actor === 'enemy' || combatFeedHold.value) return 'Tour des ennemis'
    if (heroCombat.value.actor === 'summon') return summonTurnLabel(heroCombat.value)
    const turnOf = heroCombat.value.turnOf
    if (turnOf && turnOf !== heroId.value) return `Tour de ${run.value?.players?.[turnOf]?.name ?? 'ton allié'}`
    if (heroCombat.value.party?.[heroId.value]?.late) return 'Tu joues au prochain tour'
    return heroWaiting.value ? 'Tu as fini ton tour' : 'À toi de jouer'
  }
  if (heroCombat.value) {
    if (heroCombat.value.actor === 'summon') return summonTurnLabel(heroCombat.value)
    return heroCombat.value.actor === 'player' ? 'Ton tour' : 'Tour ennemi'
  }
  if (combatOutro.value?.result === 'victory') {
    return 'Victoire'
  }
  if (combatOutro.value?.result === 'defeat') {
    return 'Défaite'
  }
  return ''
})
/*
 * Combat à plusieurs : le fil des actions (tenu par le moteur, voir observeCombatAction) est rejoué
 * une action après l’autre. On anime le lanceur et on chiffre chaque impact sur sa cible.
 */
/**
 * Vrai tant que les attaques des ennemis se rejouent à l'écran. Dans le moteur ils ont déjà tous
 * joué ; l'écran, lui, montre encore leur tour, et la main ne revient qu'à la fin.
 */
const combatFeedHold = ref(false)
/** 'member:<pid>' ou 'foe:<id>' → { flash: '' | 'hit' | 'heal', acting, popups: [{ id, label, kind }] } */
const combatMarks = reactive({})
const combatFeedTimers = new Set()
let combatFeedSeen = 0
let combatFeedCombatId = null
let combatFeedBusyUntil = 0
/** L'instant où la main revient après les attaques ennemies : ce que d'autres actions rejouent ensuite ne le repousse pas. */
let combatFeedHoldUntil = 0

function feedTimer(callback, delayMs) {
  const timer = window.setTimeout(() => {
    combatFeedTimers.delete(timer)
    callback()
  }, Math.max(0, delayMs))
  combatFeedTimers.add(timer)
}

function resetCombatFeed() {
  for (const timer of combatFeedTimers) window.clearTimeout(timer)
  combatFeedTimers.clear()
  combatFeedHold.value = false
  for (const key of Object.keys(combatMarks)) delete combatMarks[key]
  combatFeedBusyUntil = 0
  combatFeedHoldUntil = 0
}

function markOf(key) {
  // Relire le proxy pour que le tout premier geste se termine aussi à l'écran.
  combatMarks[key] ??= { flash: '', acting: false, popups: [] }
  return combatMarks[key]
}

function markView(key) {
  const mark = combatMarks[key]
  return { flash: mark?.flash ?? '', acting: Boolean(mark?.acting), popups: mark?.popups ?? [] }
}

/** Deux ennemis du même nom se distinguent par un numéro : { id → numéro } (0 quand le nom est unique). */
function foeRanksOf(view) {
  const foes = view?.foes ?? []
  const count = {}
  for (const foe of foes) count[foe.enemyName] = (count[foe.enemyName] ?? 0) + 1
  const rank = {}
  const ranks = {}
  for (const foe of foes) {
    rank[foe.enemyName] = (rank[foe.enemyName] ?? 0) + 1
    ranks[foe.enemyRefId] = count[foe.enemyName] > 1 ? rank[foe.enemyName] : 0
  }
  return ranks
}

/** Le nom affiché de chaque ennemi, numéro compris : { id → « Pillard des cendres 2 » }. */
function foeLabelsOf(view) {
  const ranks = foeRanksOf(view)
  return Object.fromEntries((view?.foes ?? []).map((foe) => [foe.enemyRefId, ranks[foe.enemyRefId] ? `${foe.enemyName} ${ranks[foe.enemyRefId]}` : foe.enemyName]))
}

function showFeedEntry(entry) {
  const view = heroCombat.value
  if (!view?.group || !run.value) return
  const me = heroId.value
  const mine = entry.side === 'player' && entry.pid === me
  const visibleFoe = view.enemyRefId

  // qui agit
  const actingKey = entry.side === 'player' ? `member:${entry.pid}` : entry.side === 'enemy' ? `foe:${entry.foe?.id}` : ''
  if (actingKey) {
    const mark = markOf(actingKey)
    mark.pose = entry.side === 'player' && entry.kind !== 'attack' ? null : 'attack'
    mark.acting = true
    mark.actionSeq = entry.seq
    feedTimer(() => { if (mark.actionSeq === entry.seq) mark.acting = false }, 800)
  }

  // ce que chacun y gagne ou y perd
  for (const effect of entry.effects ?? []) {
    const kind = effect.delta > 0 ? 'heal' : 'damage'
    const amount = Math.abs(effect.delta)
    const key = `${effect.on}:${effect.id}`
    if (amount) {
      const mark = markOf(key)
      const popup = combatNumber(amount, kind, entry.criticals?.includes(effect.id))
      if (effect.gone) mark.gone = true
      mark.flash = kind === 'heal' ? 'heal' : 'hit'
      if (kind === 'damage' && effect.on === 'foe') {
        mark.hitPose = popup.id
        feedTimer(() => { if (mark.hitPose === popup.id) mark.hitPose = null }, 260)
      }
      mark.popups.push(popup)
      feedTimer(() => {
        const index = mark.popups.findIndex((item) => item.id === popup.id)
        if (index >= 0) mark.popups.splice(index, 1)
        if (!mark.popups.length) mark.flash = ''
      }, 1100)
      // les deux acteurs de la scène : le héros et sa cible
      if (effect.on === 'member' && effect.id === me) {
        if (kind === 'damage' && (hero.value?.hp ?? 0) > 0) triggerHit('player')
      } else if (effect.on === 'foe' && effect.id === visibleFoe && !effect.gone) {
        if (kind === 'damage') triggerHit('enemy')
      }
    }
  }

  if (entry.kind === 'support') {
    markOf(actingKey).pose = 'cast'
    emitCombatFx(tacticFx(entry.label === 'Secours' ? 'heal' : 'guard'), actingKey, entry.targets.map(id => 'foe:' + id))
    return
  }
  // une compétence : son animation sur ceux qu'elle touche, et son bruitage
  if (entry.kind === 'skill' && playFeedSkillFx(view, entry)) return

  // la scène : le héros frappe ; l'ennemi affiché frappe le héros, ou s'agite quand il vise un allié
  if (mine && (entry.kind === 'attack' || entry.kind === 'skill')) {
    animateCombatAction('player', entry.kind === 'skill' ? inferSkillAnimationStyle(findCombatSkillByName('player', entry.label)) : 'physical')
  } else if (entry.side === 'player' && (entry.kind === 'attack' || entry.kind === 'skill')) {
    playCombatSound(COMBAT_SOUND_BANK.playerAttack, 0.1)
  } else if (entry.side === 'enemy') {
    if (entry.foe?.id === visibleFoe && entry.pid === me) {
      animateCombatAction('enemy', entry.kind === 'skill' ? inferSkillAnimationStyle(findCombatSkillByName('enemy', entry.label)) : 'physical')
    } else {
      if (entry.foe?.id === visibleFoe) setActorState('enemy', 'cast', 360)
      const source = view.foes?.find(foe => foe.enemyRefId === entry.foe?.id)
      playMonsterStrike(source?.enemyTemplateId)
    }
  }
}

/** Met des lignes du fil en file : une action à la fois, sauf celles du héros, jouées tout de suite. */
function enqueueFeed(entries) {
  const now = performance.now()
  const me = heroId.value
  // une seconde par action, un peu moins quand il y en a beaucoup (jamais sous 0,7 s : il faut pouvoir lire)
  const step = Math.max(700, Math.min(1000, Math.round(6000 / Math.max(1, entries.length))))
  let at = Math.max(now, combatFeedBusyUntil)
  let enemies = false
  for (const entry of entries) {
    if ((entry.side === 'player' || entry.side === 'summon') && entry.pid === me) {
      showFeedEntry(entry)
      continue
    }
    enemies ||= entry.side === 'enemy'
    const pace = entry.side === 'tick' ? Math.min(700, step) : step
    feedTimer(() => showFeedEntry(entry), at - now)
    at += pace
  }
  combatFeedBusyUntil = at
  if (enemies) {
    combatFeedHold.value = true
    // la main revient un instant après le dernier coup, le temps de le lire. L'échéance est celle de
    // CE lot : si un allié agit pendant que les coups se rejouent, son action s'ajoute à la file sans
    // repousser le retour de la main (sinon elle ne revenait jamais, et le tour se perdait au chrono).
    combatFeedHoldUntil = at + 300
    feedTimer(releaseFeedHold, at - now + 300)
  } else if (combatFeedHold.value && now >= combatFeedHoldUntil) {
    combatFeedHold.value = false
  }
}

function releaseFeedHold() {
  if (performance.now() >= combatFeedHoldUntil - 20) combatFeedHold.value = false
}

watch(
  () => [heroCombat.value?.id ?? null, heroCombat.value?.group ? (heroCombat.value.feedSeq ?? 0) : 0],
  ([combatId, seq]) => {
    if (!combatId) {
      resetCombatFeed()
      combatFeedCombatId = null
      combatFeedSeen = 0
      return
    }
    if (combatId !== combatFeedCombatId) {
      // on arrive dans ce combat : son passé ne se rejoue pas
      resetCombatFeed()
      combatFeedCombatId = combatId
      combatFeedSeen = seq
      return
    }
    if (seq <= combatFeedSeen) return
    const fresh = (heroCombat.value.feed ?? []).filter((entry) => entry.seq > combatFeedSeen)
    combatFeedSeen = seq
    if (!combatIntroActive.value) enqueueFeed(fresh)
  },
)

// la main arrive au héros de cet écran : un petit signal, pour qui regardait ailleurs
watch(
  () => Boolean(heroCombat.value?.group && heroCombat.value.actor === 'player' && heroCombat.value.turnOf === heroId.value && !combatFeedHold.value),
  (mine, was) => {
    if (mine && !was && !combatIntroActive.value) playSfx('confirm')
  },
)

/** Combat à plusieurs : la phase en cours et les combattants de la scène. */
const combatGroupView = computed(() => {
  const view = heroCombat.value
  if (!view?.group || !run.value) return null
  const party = view.party ?? {}
  const me = heroId.value
  // tant que les attaques ennemies se rejouent, l'écran est encore au tour des ennemis
  const teamPhase = view.actor !== 'enemy' && !combatFeedHold.value
  // le tour d'un compagnon (juste après celui de son maître) : aucun joueur n'a la main
  const petOf = teamPhase && view.actor === 'summon' ? (view.summonOf ?? null) : null
  const petTurn = teamPhase && view.actor === 'summon'
  // les joueurs jouent l'un après l'autre : un seul « joue », les suivants « attendent »
  const turnOf = view.turnOf ?? null
  const stateOf = (pid) => {
    const entry = party[pid] ?? {}
    if (entry.down) return 'down'
    if (!teamPhase) return 'idle'
    if (entry.ready && entry.late) return 'late'
    if (entry.ready) return 'done'
    if (petTurn) return 'wait'
    return !turnOf || turnOf === pid ? 'play' : 'wait'
  }
  /** La pastille du compagnon de `pid` dans l'ordre de jeu : il joue, il a joué, ou il attend son maître. */
  const petCoin = (pid) => {
    const kind = SUMMONS[run.value.players[pid]?.summon?.kind]
    if (!kind || party[pid]?.down) return null
    return { icon: kind.icon, state: petOf === pid ? 'play' : teamPhase && party[pid]?.ready && !party[pid]?.late ? 'done' : 'wait' }
  }
  const STATE_LABELS = { down: 'à terre', done: 'a fini', play: 'joue', wait: 'attend', late: 'arrive', idle: '' }
  const nameOf = (pid) => (pid === me ? 'Toi' : (run.value.players[pid]?.name ?? '?'))
  // druide, barde : ils choisissent l'allié que leurs soins visent, en le touchant dans la scène
  const healPick = !party[me]?.down && (CLASS_DEFINITIONS.find((cls) => cls.id === hero.value?.classId)?.skills ?? []).some((skill) => skill.allyChoice)
  const healTarget = healPick ? healTargetOf(run.value, me) : null
  // qui les ennemis viseront ne se lit nulle part à l'avance : on le découvre quand ils frappent
  const ordered = [...view.participants].sort((a, b) => (party[a]?.joined ?? 0) - (party[b]?.joined ?? 0))
  // tous les joueurs du combat, dessinés dans la scène : le héros de cet écran d'abord
  const fighters = [me, ...ordered.filter((pid) => pid !== me)].map((pid) => {
    const player = run.value.players[pid]
    const state = stateOf(pid)
    const sprites = sheetsFor(pid)
    const mark = combatMarks['member:' + pid]
    const gesture = sprites && mark?.acting ? mark.pose : null
    return {
      pid,
      me: pid === me,
      name: player?.name ?? '?',
      icon: `/assets/Icons/class_${player?.classId}.svg`,
      sprite: sprites?.idle,
      action: gesture ? sprites[gesture] : null,
      poseKey: mark?.actionSeq,
      // un allié garde dans la scène la teinte qu'il a sur la carte
      filter: '',
      hp: player?.hp ?? 0,
      maxHp: derivedStats(run.value, pid).maxHp,
      state,
      stateLabel: STATE_LABELS[state],
      turn: teamPhase && !petTurn && turnOf === pid,
      // ses états, dessinés autour de lui (les effets de chacun se lisent dans sa propre vue du combat)
      auras: auraKindsOf(pid === me ? view.playerEffects : combatViewOf(run.value, pid)?.playerEffects),
      summon: summonViewOf(player, petOf === pid),
      healTarget: healTarget === pid,
      // le guerrier qui provoque : tous les ennemis le visent, cela se lit sur sa plaque
      taunting: view.taunt?.pid === pid && view.taunt.phases > 0 && state !== 'down',
      ...markView(`member:${pid}`),
    }
  })
  // deux ennemis du même nom : leur numéro s'écrit devant le nom, à part
  const foeRanks = foeRanksOf(view)
  const foes = (view.foes ?? []).map((foe) => {
    const template = ENEMY_TEMPLATES[foe.enemyTemplateId]
    const source = enemyAssetFor(foe.enemyTemplateId, foe.patternPhase ?? 0)
    const art = monsterSheet(source)?.set
    const mark = combatMarks['foe:' + foe.enemyRefId]
    const pose = mark?.acting ? mark.pose : mark?.hitPose ? 'hit' : null
    return {
      action: art?.[pose],
      poseKey: mark?.acting ? mark.actionSeq : mark?.hitPose,
      striking: pose === 'attack',
      iceGolem: art?.id === 'crystal_golem',
      largeBoss: art?.boss && !template.giant,
      charging: Boolean(foe.enemyCharge),
      staggered: foe.openUntil != null,
      wounds: foe.brokenParts,
      woundStyle: woundMask(foe.enemyTemplateId, foe.brokenParts),
      id: foe.enemyRefId,
      name: foe.enemyName,
      rank: foeRanks[foe.enemyRefId] ?? 0,
      sprite: spriteSetForSource(source).idle || source,
      framing: art && template.asset,
      filter: template?.spriteFilter ?? '',
      hp: foe.enemyHp,
      maxHp: foe.enemyStats?.maxHp ?? 1,
      boss: Boolean(foe.enemyIsBoss),
      giant: Boolean(template?.giant),
      selected: foe.enemyRefId === view.enemyRefId,
      auras: auraKindsOf(foe.enemyEffects),
      ...markView(`foe:${foe.enemyRefId}`),
    }
  })
  const list = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names.at(-1)}` : names[0] ?? '')
  // l'ordre de jeu de ce tour : les joueurs du plus rapide au plus lent, puis les ennemis
  const round = (view.order ?? []).filter((pid) => view.participants.includes(pid) && !party[pid]?.late)
  const order = [
    ...round.map((pid) => ({ key: pid, name: nameOf(pid), me: pid === me, state: stateOf(pid), icon: `/assets/Icons/class_${run.value.players[pid]?.classId}.svg`, pet: petCoin(pid) })),
    { key: 'foes', name: 'Ennemis', me: false, foes: true, state: teamPhase ? 'wait' : 'play', icon: GLYPHS.skull },
  ]
  // ceux qui jouent encore avant moi, et ceux qui joueront après
  const upcoming = round.filter((pid) => stateOf(pid) === 'wait' || stateOf(pid) === 'play')
  const before = upcoming.slice(0, Math.max(0, upcoming.indexOf(me))).filter((pid) => pid !== me).map(nameOf)
  const after = upcoming.slice(upcoming.indexOf(me) + 1).map(nameOf)
  const mine = stateOf(me)
  let phase = 'mine'
  let detail = ''
  if (mine === 'down') {
    phase = 'down'
    detail = 'Un allié peut te relever : pierre de résurrection ou sort de guérisseur.'
  } else if (!teamPhase) {
    phase = 'enemies'
    detail = 'Regarde qui ils attaquent.'
  } else if (mine === 'play') {
    detail = after.length ? `Ensuite : ${list(after)}, puis les ennemis.` : 'Ensuite : les ennemis.'
  } else if (mine === 'wait') {
    phase = 'allies'
    detail = before.length > 1 ? `Tu joues après ${list(before)}.` : 'Tu joues juste après.'
  } else if (mine === 'late') {
    phase = 'allies'
    detail = 'Tu viens d’arriver : tu joues au prochain tour.'
  } else {
    phase = 'allies'
    const left = upcoming.map(nameOf)
    detail = left.length ? `Tu as déjà joué. Encore ${list(left)}, puis les ennemis.` : 'Les ennemis vont jouer.'
  }
  const canRevive = (hero.value?.materials?.resurrection_stone ?? 0) > 0 || (hero.value?.classId === 'healer' && (hero.value?.mana ?? 0) >= 40)
  // le temps qui reste à celui qui a la main : toujours affiché, pressant sur la fin
  const timer = teamPhase && !petTurn && view.phaseLeft != null
    ? { seconds: view.phaseLeft, urgent: view.phaseLeft <= 15, whose: turnOf === me || !turnOf ? 'Ton temps pour jouer' : `Le temps de ${nameOf(turnOf)} pour jouer` }
    : null
  return {
    phase,
    detail,
    // le tour d'un compagnon est bref : son annonce aussi
    petTurn,
    timer,
    order,
    fighters,
    foes,
    // Si un renfort meurt, son montant reste à la dernière place connue de son sprite.
    fallen: Object.entries(combatMarks).flatMap(([key, mark]) =>
      mark.gone ? mark.popups.map(popup => ({ ...popup, target: key })) : []),
    canRevive,
    healPick,
  }
})

/** Ce qu'il reste dans la bourse ouverte : elle se referme quand elle est vide ou hors de portée. */
const lootBagView = computed(() => {
  if (!lootBagId.value || !run.value || heroCombat.value) return null
  const bag = (activeMapState.value?.lootBags ?? []).find((entry) => entry.id === lootBagId.value)
  if (!bag) return null
  const { x, y } = hero.value.position
  if (Math.abs(bag.x - x) + Math.abs(bag.y - y) > 1) return null
  return {
    id: bag.id,
    name: bag.name,
    items: bag.items.map((item) => ({ ...itemSheetView(item), isNew: false })),
    materials: Object.entries(bag.materials ?? {}).map(([material, quantity]) => ({
      key: material,
      label: MATERIAL_LABELS[material] ?? material,
      quantity,
      style: materialIconStyle(material),
    })),
  }
})

/**
 * Ce que le héros peut donner à l'allié choisi — ou, si cet allié est à terre, ce qu'il peut prendre dans
 * son sac (`take`) : la fenêtre se ferme s'il s'éloigne, si un combat commence, ou si l'allié se relève.
 */
const tradeView = computed(() => {
  if (!tradeWithId.value || !run.value || heroCombat.value) return null
  const take = tradeMode.value === 'take'
  const ally = (take ? fallenAlliesInReach : alliesInReach)(run.value, heroId.value).find((other) => other.id === tradeWithId.value)
  if (!ally) return null
  const owner = take ? ally : hero.value
  return {
    pid: ally.id,
    name: ally.name,
    take,
    verb: take ? 'Prendre' : 'Donner',
    icon: take ? '/assets/Icons/backpack.png' : '/assets/Icons/coop.svg',
    gold: hero.value.gold,
    items: owner.inventory.map((item) => ({ ...itemSheetView(item), isNew: false })),
    materials: Object.entries(owner.materials ?? {})
      .filter(([, quantity]) => quantity > 0)
      .map(([material, quantity]) => ({ key: material, label: MATERIAL_LABELS[material] ?? material, quantity, style: materialIconStyle(material) })),
  }
})

/*
 * Donner une partie d'une pile : le matériau choisi (on touche sa pastille), et la quantité voulue pour
 * chaque pile — 1 au départ, jamais plus que ce qu'on a. (L'utilisateur, le 2026-12-16 : « échanger des
 * ressources et potions mais en quantité sélectionnée ».)
 */
const tradeMaterial = ref(null)
const tradeQty = reactive({})
const tradeQtyOf = (key, max) => Math.min(Math.max(1, Math.floor(tradeQty[key] ?? 1) || 1), Math.max(1, max ?? 1))
const tradeMaterialView = computed(() => {
  const entry = tradeView.value?.materials.find((item) => item.key === tradeMaterial.value)
  return entry ? { ...entry, give: tradeQtyOf(`mat:${entry.key}`, entry.quantity) } : null
})
// (la fenêtre se referme, ou s'ouvre pour un autre allié : on repart de 1 partout)
watch(() => (tradeView.value ? `${tradeMode.value}:${tradeView.value.pid}` : null), () => {
  tradeMaterial.value = null
  for (const key of Object.keys(tradeQty)) delete tradeQty[key]
})

async function giveAction(gift) {
  if (!tradeView.value) return
  const result = await act(tradeView.value.take ? 'takeFromFallenAlly' : 'giveToAlly', tradeView.value.pid, gift)
  if (!result?.ok) {
    if (result?.reason) setInfo(result.reason)
  } else if (gift.gold) {
    // l'avis « Tu as donné… » s'affiche des deux côtés (voir les avis du héros, plus bas)
    tradeGold.value = 0
  }
  persistRun()
}

/*
 * Les avis du héros de cet écran : quelque chose vient de lui arriver par un autre joueur — un échange
 * fait, annoncé à celui qui donne comme à celui qui reçoit. Affiché une fois, sans rien bloquer ; ce
 * qui était déjà là à l'ouverture de la partie ne se rejoue pas.
 */
let lastNoticeSeen = 0
watch(
  () => [run.value ? heroId.value : '', hero.value?.notices?.at(-1)?.id ?? 0],
  ([pid, id], [previousPid] = []) => {
    if (!pid || pid !== previousPid) {
      lastNoticeSeen = id
      return
    }
    if (id <= lastNoticeSeen) return
    const fresh = (hero.value.notices ?? []).filter((notice) => notice.id > lastNoticeSeen)
    lastNoticeSeen = id
    const notice = fresh.at(-1)
    if (!notice) return
    showLocationToast(fresh.length > 1 ? fresh.map((entry) => entry.text).join(' ') : notice.text, notice.kind === 'gift' ? 'Échange' : 'À savoir', true)
    if (isInHub.value) setInfo(notice.text)
    playUiSound(UI_SOUND_BANK.craft, 0.25)
  },
)

/** Prendre dans la bourse commune ; `equip` : l'objet pris est équipé aussitôt (l'ancien retourne au sac). */
async function takeFromBag(what, equip = false) {
  if (!lootBagView.value) return
  const result = await act('takeFromLootBag', lootBagView.value.id, what)
  if (!result?.ok) {
    if (result?.reason) setInfo(result.reason)
    persistRun()
    return
  }
  playUiSound(UI_SOUND_BANK.craft, 0.25)
  if (equip && result.item) {
    const worn = await act('equipItem', result.item.id)
    if (worn?.ok) {
      playSfx('equip')
      markInventoryItemSeen(result.item.id)
      setInfo(`${itemDisplayName(result.item)} équipé.`)
    } else if (worn?.reason) {
      setInfo(`${worn.reason} L’objet est dans ton sac.`)
    }
  }
  persistRun()
}

/** Le héros de cet appareil est tombé (à plusieurs) et ne se bat plus. */
const heroFallen = computed(() => Boolean(hero.value?.dead && !heroCombat.value && !run.value?.gameOver))

async function giveUpAction() {
  const result = await act('giveUpAfterDeath')
  if (!result?.ok && result?.reason) setInfo(result.reason)
  syncMapPlayerToRun()
  persistRun()
}

/*
 * Mode spectateur. À terre (et hors combat), le joueur n'a plus rien à faire : au lieu d'une fenêtre
 * figée, il regarde un allié — sa carte, de son point de vue, sa vie, son combat et son journal. Il
 * en change à volonté. Rien ici n'agit sur la partie : tout se lit dans la campagne.
 */
const spectatePid = ref(null)

/** Les alliés qu'on peut regarder : présents et debout. */
const spectateChoices = computed(() => {
  if (!heroFallen.value) return []
  return run.value.playerOrder.filter((pid) => pid !== heroId.value && !run.value.players[pid].away && !run.value.players[pid].dead)
})

/** Celui qu'on regarde : celui qu'on a choisi s'il est toujours là, sinon un allié de sa carte, sinon le premier. */
const spectatedPid = computed(() => {
  const list = spectateChoices.value
  if (!list.length) return null
  if (list.includes(spectatePid.value)) return spectatePid.value
  return list.find((pid) => run.value.players[pid].mapId === hero.value.mapId && run.value.players[pid].phase !== 'hub') ?? list[0]
})

function cycleSpectate(step) {
  const list = spectateChoices.value
  if (list.length < 2) return
  spectatePid.value = list[(list.indexOf(spectatedPid.value) + step + list.length) % list.length]
  playSfx('tab')
}

const spectatorView = computed(() => {
  const pid = spectatedPid.value
  if (!pid || !run.value) return null
  const players = run.value.players
  const ally = players[pid]
  const allyStats = derivedStats(run.value, pid)
  const atCamp = ally.phase === 'hub'
  const fight = combatViewOf(run.value, pid)
  let combat = null
  if (fight) {
    const foes = fight.group ? fight.foes : [fight]
    const labels = foeLabelsOf({ foes })
    const turnOf = fight.group ? fight.turnOf : pid
    combat = {
      turn: fight.actor === 'enemy' ? 'Tour des ennemis' : fight.actor === 'summon' ? summonTurnLabel(fight) : turnOf ? `${players[turnOf]?.name ?? ally.name} joue` : 'Tour des joueurs',
      foes: foes.map((foe) => ({
        id: foe.enemyRefId,
        name: labels[foe.enemyRefId] ?? foe.enemyName,
        hp: Math.max(0, foe.enemyHp ?? 0),
        maxHp: foe.enemyStats?.maxHp ?? 1,
        boss: Boolean(foe.enemyIsBoss),
      })),
      fighters: (fight.participants ?? [pid]).map((id) => ({
        id,
        name: players[id]?.name ?? '?',
        hp: Math.max(0, players[id]?.hp ?? 0),
        maxHp: derivedStats(run.value, id).maxHp,
        down: Boolean(fight.party?.[id]?.down),
      })),
    }
  }
  const list = spectateChoices.value
  return {
    pid,
    name: ally.name,
    level: ally.level,
    icon: `/assets/Icons/class_${ally.classId}.svg`,
    className: CLASS_DEFINITIONS.find((entry) => entry.id === ally.classId)?.name ?? '',
    hp: Math.max(0, ally.hp),
    maxHp: allyStats.maxHp,
    mana: Math.max(0, ally.mana),
    maxMana: allyStats.maxMana,
    where: atCamp ? 'Au campement' : (currentMap(run.value, pid)?.name ?? ''),
    state: combat ? 'combat' : atCamp ? 'camp' : 'explore',
    index: list.indexOf(pid) + 1,
    total: list.length,
    // son journal, sans l'heure : la ligne la plus récente d'abord
    log: (ally.eventLog ?? []).slice(0, 5).map((line) => line.replace(/^\[[^\]]*\]\s*/, '')),
    combat,
  }
})

/** La carte de l'allié regardé, vue par lui ; null quand il est au campement. */
const spectatorMap = computed(() => {
  const pid = spectatedPid.value
  if (!pid || !run.value) return null
  const ally = run.value.players[pid]
  const state = run.value.world.maps?.[ally.mapId]
  const map = currentMap(run.value, pid)
  if (ally.phase === 'hub' || !map || !state || !ally.position) return null
  return {
    id: map.id,
    name: map.name,
    cols: map.width,
    viewCols: map.viewWidth ?? map.width,
    rows: map.height,
    cells: buildMapCells(map, state, pid, { interactive: false }),
    player: {
      x: ally.position.x,
      y: ally.position.y,
      walking: Boolean(allyVisuals[pid]?.walking),
      burning: Boolean(ally.burning),
      ...mapSpritesOf(pid),
    },
    enemies: state.enemies
      .filter((enemy) => enemy.alive && enemyInSight(run.value, pid, enemy))
      .map((enemy) => {
        const asset = mapMonsterSet(enemy)?.['map-idle'] ?? ENEMY_TEMPLATES[enemy.templateId]?.asset ?? ''
        return { id: enemy.id, src: asset, frames: spriteFrameCountForSource(asset, 4), x: enemy.x, y: enemy.y, walking: false }
      }),
    // les autres joueurs de sa carte — dont le corps du héros de cet appareil, s'il est tombé là
    allies: run.value.playerOrder
      .filter((id) => id !== pid)
      .map((id) => ({ id, player: run.value.players[id] }))
      .filter(({ player }) => !player.away && player.phase !== 'hub' && player.mapId === ally.mapId && player.position)
      .map(({ id, player }) => ({
        id,
        name: id === heroId.value ? `${player.name} (toi)` : player.name,
        x: allyVisuals[id]?.x ?? player.position.x,
        y: allyVisuals[id]?.y ?? player.position.y,
        walking: Boolean(allyVisuals[id]?.walking),
        fighting: Boolean(combatOf(run.value, id)),
        dead: Boolean(player.dead),
        burning: Boolean(player.burning),
        ...mapSpritesOf(id),
        filter: player.dead ? 'grayscale(1) brightness(0.55)' : '',
      })),
    hazards: hazardsOf(state),
    ...caveSkyOf(pid, map.id),
    torchLit: (ally.visionBoostSteps ?? 0) > 0,
  }
})

const spectatorHint = computed(() =>
  run.value?.metadata?.difficulty === 'hardcore'
    ? 'Un allié peut te relever en venant jusqu’à ton corps avec une pierre de résurrection (un guérisseur le fait de loin, par un sort). Si tout le groupe tombe, la campagne est perdue.'
    : 'Un allié peut te relever en venant jusqu’à ton corps avec une pierre de résurrection (un guérisseur le fait de loin, par un sort).',
)

/** Les autres joueurs présents sur la carte du héros, debout et hors combat : ceux qu'un départ en groupe concerne. */
const travelCompanions = computed(() => {
  if (!run.value || !hero.value) return []
  return run.value.playerOrder
    .map((pid) => run.value.players[pid])
    .filter((player) => player.id !== heroId.value && !player.away && !player.dead && player.mapId === hero.value.mapId && !combatOf(run.value, player.id))
})

/** Le départ en groupe en cours sur la carte du héros : proposé par lui (il attend) ou par un autre (il répond). */
const groupTravelView = computed(() => {
  const travel = run.value?.travel
  if (!travel || travel.mapId !== hero.value?.mapId || hero.value?.dead) return null
  const byName = run.value.players[travel.by]?.name ?? '?'
  const others = travelCompanions.value.filter((player) => player.id !== travel.by)
  const answers = others.map((player) => ({
    name: player.name,
    state: travel.answers[player.id] === undefined ? 'réfléchit…' : travel.answers[player.id] ? 'prêt' : 'reste ici',
  }))
  const next = hubNextLevel.value?.name ?? 'la suite'
  return {
    mine: travel.by === heroId.value,
    byName,
    answered: travel.answers[heroId.value] !== undefined,
    answers,
    next,
    // où va le groupe : tous au campement, ou directement à la carte suivante
    toHub: travel.to === 'hub',
    where: travel.to === 'hub' ? 'd’aller au campement' : `de partir directement vers ${next}`,
  }
})

/** Proposer au groupe de partir : `to` vaut 'hub' (tous au campement) ou 'next' (directement à la suite). */
async function proposeGroupTravelAction(to = 'next') {
  exitChoiceModal.value = null
  const result = await act('proposeGroupTravel', to)
  if (!result?.ok && result?.reason) setInfo(result.reason)
  persistRun()
}

async function answerGroupTravelAction(accept) {
  const result = await act('answerGroupTravel', accept)
  if (result?.departed) {
    syncMapPlayerToRun()
    playUiSound(UI_SOUND_BANK.portal, 0.3)
  }
  persistRun()
}

async function cancelGroupTravelAction() {
  await act('cancelGroupTravel')
  persistRun()
}

// un départ décidé ailleurs (le groupe part, l'hôte déplace le héros) : la carte suit
watch(
  () => hero.value?.mapId,
  (mapId, previous) => {
    if (mapId && previous && mapId !== previous) {
      syncMapPlayerToRun()
      showLocationToast(activeMap.value?.name ?? '')
    }
  },
)

async function selectCombatTargetAction(enemyRefId) {
  await act('selectCombatTarget', enemyRefId)
}

/** Druide, barde : l'allié touché dans la scène devient celui que leurs soins visent. */
async function selectHealTargetAction(allyPid) {
  const result = await act('selectHealTarget', allyPid)
  if (!result?.ok && result?.reason) setInfo(result.reason)
  else if (result?.ok) playSfx('click')
}

async function reviveInCombat(pid) {
  const result = await act('resurrectAlly', pid)
  if (!result?.ok && result?.reason) setInfo(result.reason)
  else if (result?.ok) playUiSound(UI_SOUND_BANK.levelUp, 0.3)
  persistRun()
}

const combatEnemyHasMana = computed(() => (activeCombatView.value?.enemyStats?.maxMana ?? 0) > 0)

const EFFECT_LABEL_MAP = {
  buff: {
    attackPercent: { label: 'ATK↑', cls: 'eff-buff' },
    defensePercent: { label: 'DEF↑', cls: 'eff-buff' },
    critChance: { label: 'CRIT↑', cls: 'eff-buff' },
    critDamage: { label: 'CRIT DMG↑', cls: 'eff-buff' },
    dodge: { label: 'ESQ↑', cls: 'eff-buff' },
    dodgeChance: { label: 'ESQ↑', cls: 'eff-buff' },
    speed: { label: 'VIT↑', cls: 'eff-buff' },
    manaRegen: { label: 'MANA↑', cls: 'eff-buff' },
    surprise: { label: 'Surprise', cls: 'eff-buff' },
  },
  debuff: {
    attackPercent: { label: 'ATK↓', cls: 'eff-debuff' },
    defensePercent: { label: 'DEF↓', cls: 'eff-debuff' },
    enemyAttackPercent: { label: 'ATK↓', cls: 'eff-debuff' },
    enemyDefensePercent: { label: 'DEF↓', cls: 'eff-debuff' },
    enemyApPenalty: { label: 'PA↓', cls: 'eff-debuff' },
    stun: { label: 'Étourdi', cls: 'eff-status' },
    sleep: { label: 'Dort', cls: 'eff-status' },
    fear: { label: 'Peur', cls: 'eff-status' },
    topple: { label: 'Renversé', cls: 'eff-status' },
    nextAttackMissChance: { label: 'Aveugle', cls: 'eff-debuff' },
  },
  guard: { label: 'Garde', cls: 'eff-guard' },
  shield: { label: 'Bouclier', cls: 'eff-guard' },
  dot: { label: 'Saignement', cls: 'eff-dot' },
}

const DOT_LABELS = { burn: 'Brûlure', poison: 'Poison', bleed: 'Saignement', curse: 'Malédiction', corruption: 'Malédiction' }

function effectPills(effects) {
  if (!effects) return []
  return effects
    .filter(e => e.turns > 0 || e.type === 'guard' || e.type === 'shield' || e.type === 'dot')
    .map(e => {
      let meta
      if (e.type === 'buff' || e.type === 'debuff') {
        meta = EFFECT_LABEL_MAP[e.type]?.[e.stat]
      } else if (e.type === 'dot') {
        // chaque mal a son nom (ils s'appelaient tous « Saignement »)
        meta = { label: DOT_LABELS[e.kind] ?? 'Malédiction', cls: 'eff-dot' }
      } else {
        meta = EFFECT_LABEL_MAP[e.type]
      }
      if (!meta) return null
      return { id: e.id, label: meta.label, cls: meta.cls, turns: e.turns >= 90 ? 0 : e.turns }
    })
    .filter(Boolean)
}

const playerEffectPills = computed(() => effectPills(heroCombat.value?.playerEffects))
const enemyEffectPills = computed(() => effectPills(heroCombat.value?.enemyEffects))
const combatSpriteScale = computed(() => {
  const playerIdle = combatSpriteSet.player.idle ?? ''
  const playerScale = playerIdle.includes('/Body_A/Animations/') || isHeroSprite(playerPortrait.value) ? 1.34 : 1
  // (un héros se mesure sans son chapeau ni sa ramure : un mage ne doit pas faire grandir les monstres)
  const playerOccupied = isHeroSprite(playerPortrait.value)
    ? HERO_SPRITE_BODY.height * (Math.max(1, combatSpriteMeta.player.frameHeight) / HERO_SPRITE_BODY.frame)
    : Math.max(1, combatSpriteMeta.player.occupiedHeight)
  const enemyOccupied = Math.max(1, combatSpriteMeta.enemy.occupiedHeight)
  const enemyAutoScale = (playerOccupied / enemyOccupied) * playerScale * 0.98
  const enemySource = combatSpriteMeta.enemy.src || combatEnemyVisual.value?.asset || ''
  // Échelle constante entre les poses, même quand un bras se lève.
  const monster = monsterSheet(enemySource)?.set
  if (monster?.id === 'boss_cerberus') {
    const size = compactLayout.value ? 1.54 : 1.65
    return { player: playerScale, enemy: size + 0.09 * (heroCombat.value?.patternPhase ?? 0) }
  }
  if (monster) {
    const scale = monster.id === 'crystal_golem' ? 1.65 : monster.boss ? 1.48 : 1.14
    return { player: playerScale, enemy: scale }
  }
  const enemyMaxScale = 1
  const enemyMinScale = 0.58
  const enemyScale = Math.max(enemyMinScale, Math.min(enemyMaxScale, enemyAutoScale))
  return {
    player: playerScale,
    enemy: enemyScale,
  }
})


function queueCombatFx(callback, delayMs = 0) {
  const timer = window.setTimeout(() => {
    const index = combatFxTimers.indexOf(timer)
    if (index >= 0) {
      combatFxTimers.splice(index, 1)
    }
    callback()
  }, Math.max(0, delayMs))
  combatFxTimers.push(timer)
  return timer
}

function clearCombatFxTimers() {
  while (combatFxTimers.length) {
    window.clearTimeout(combatFxTimers.pop())
  }
}

function clearLootModalTimer() {
  if (!lootModalTimer) {
    return
  }
  window.clearTimeout(lootModalTimer)
  lootModalTimer = null
}

function openPendingLootModal() {
  if (!hero.value?.pendingLootModal) {
    return
  }
  const pending = hero.value.pendingLootModal
  lootModal.value = {
    ...pending,
    materials: [...(pending.materials ?? [])],
    items: [...(pending.items ?? [])],
  }
  void act('clearPendingLoot')
  persistRun()
}

function closeLootModal() {
  lootModal.value = null
}

function randomFrom(list) {
  if (!list?.length) {
    return ''
  }
  return list[Math.floor(Math.random() * list.length)]
}

function stopSpriteTicker(side) {
  if (!combatSpriteTimers[side]) {
    return
  }
  window.clearInterval(combatSpriteTimers[side])
  combatSpriteTimers[side] = null
}

function stopAllSpriteTickers() {
  stopSpriteTicker('player')
  stopSpriteTicker('enemy')
}

function guessSpriteFrames(width, height) {
  if (!width || !height) {
    return { frames: 1, frameWidth: 1, frameHeight: 1, occupiedWidth: 1, occupiedHeight: 1 }
  }
  const raw = Math.round(width / height)
  const frames = Math.max(1, Math.min(12, Number.isFinite(raw) ? raw : 1))
  const frameWidth = Math.max(1, Math.round(width / frames))
  const frameHeight = Math.max(1, Math.round(height))
  return {
    frames,
    frameWidth,
    frameHeight,
    occupiedWidth: frameWidth,
    occupiedHeight: frameHeight,
  }
}

function mapMonsterSet(enemy) {
  return enemy.templateId === 'boss_cerberus' ? CERBERUS_FORMS[enemy.phase ?? 0] : MONSTER_SPRITES[enemy.templateId]
}

function spriteFrameCountForSource(source, fallback = 4) {
  if (!source || typeof source !== 'string') {
    return fallback
  }
  const sheet = monsterSheet(source)
  if (sheet) return sheet.frames
  return fallback
}

function loadSpriteMeta(source) {
  if (!source) {
    return Promise.resolve({ frames: 1, frameWidth: 1, frameHeight: 1, occupiedWidth: 1, occupiedHeight: 1 })
  }
  if (spriteMetaCache.has(source)) {
    return Promise.resolve(spriteMetaCache.get(source))
  }
  return new Promise((resolve) => {
    const image = new Image()
    image.onload = () => {
      const base = guessSpriteFrames(image.naturalWidth, image.naturalHeight)
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) {
        spriteMetaCache.set(source, base)
        resolve(base)
        return
      }
      context.drawImage(image, 0, 0)
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height)

      let maxOccupiedWidth = 1
      let maxOccupiedHeight = 1
      let lowestOccupiedRow = 0
      // boîte englobante de toutes les images (en coordonnées d'une image)
      const union = { left: base.frameWidth, top: base.frameHeight, right: -1, bottom: -1 }
      for (let frameIndex = 0; frameIndex < base.frames; frameIndex += 1) {
        const frameStartX = frameIndex * base.frameWidth
        let minX = base.frameWidth
        let minY = base.frameHeight
        let maxX = -1
        let maxY = -1

        for (let y = 0; y < base.frameHeight; y += 1) {
          for (let x = 0; x < base.frameWidth; x += 1) {
            const pixelX = frameStartX + x
            const offset = (y * canvas.width + pixelX) * 4
            const alpha = data[offset + 3]
            if (alpha <= 10) {
              continue
            }
            if (x < minX) {
              minX = x
            }
            if (x > maxX) {
              maxX = x
            }
            if (y < minY) {
              minY = y
            }
            if (y > maxY) {
              maxY = y
            }
          }
        }

        if (maxX >= minX && maxY >= minY) {
          const occupiedWidth = maxX - minX + 1
          const occupiedHeight = maxY - minY + 1
          maxOccupiedWidth = Math.max(maxOccupiedWidth, occupiedWidth)
          maxOccupiedHeight = Math.max(maxOccupiedHeight, occupiedHeight)
          lowestOccupiedRow = Math.max(lowestOccupiedRow, maxY + 1)
          union.left = Math.min(union.left, minX)
          union.top = Math.min(union.top, minY)
          union.right = Math.max(union.right, maxX + 1)
          union.bottom = Math.max(union.bottom, maxY + 1)
        }
      }

      const meta = {
        ...base,
        occupiedWidth: maxOccupiedWidth,
        occupiedHeight: maxOccupiedHeight,
        bottomGapRatio: lowestOccupiedRow > 0 ? (base.frameHeight - lowestOccupiedRow) / base.frameHeight : 0,
        box: union.right > union.left
          ? {
              left: union.left / base.frameWidth,
              top: union.top / base.frameHeight,
              right: union.right / base.frameWidth,
              bottom: union.bottom / base.frameHeight,
            }
          : null,
      }
      spriteMetaCache.set(source, meta)
      resolve(meta)
    }
    image.onerror = () => {
      const fallback = { frames: 1, frameWidth: 1, frameHeight: 1, occupiedWidth: 1, occupiedHeight: 1 }
      spriteMetaCache.set(source, fallback)
      resolve(fallback)
    }
    image.src = source
  })
}

function bodyASpriteSet() {
  const root = '/assets/Entities/Characters/Body_A/Animations'
  return {
    idle: `${root}/Idle_Base/Idle_Side-Sheet.png`,
    attack: `${root}/Slice_Base/Slice_Side-Sheet.png`,
    cast: `${root}/Pierce_Base/Pierce_Side-Sheet.png`,
    hit: `${root}/Hit_Base/Hit_Side-Sheet.png`,
    death: `${root}/Death_Base/Death_Side-Sheet.png`,
  }
}

function spriteSetForSource(source) {
  if (!source) {
    return { idle: '', attack: '', cast: '', hit: '', death: '' }
  }
  // un héros : les cinq planches de sa classe
  const heroSet = heroSpritesFromSource(source)
  if (heroSet) {
    return { idle: heroSet.idle, attack: heroSet.attack, cast: heroSet.cast, hit: heroSet.hit, death: heroSet.death }
  }
  if (source.includes('/Body_A/Animations/')) {
    return bodyASpriteSet()
  }
  return monsterSpritesForSource(source)
}

function spriteStateKey(side) {
  const state = actorStateRef(side).value
  if (state === 'attack') {
    return 'attack'
  }
  if (state === 'cast') {
    return 'cast'
  }
  if (state === 'hit') {
    return 'hit'
  }
  if (state === 'death') {
    return 'death'
  }
  return 'idle'
}

function spriteSourceForSide(side) {
  const set = combatSpriteSet[side]
  const stateKey = spriteStateKey(side)
  return set[stateKey] || set.idle || ''
}

function setCombatSpriteSet(side, source) {
  const set = side === 'player' && playerSheets.value ? playerSheets.value : spriteSetForSource(source)
  if (monsterSheet(source)) for (const pose of [set.attack, set.cast, set.hit, set.death]) loadSpriteMeta(pose)
  combatSpriteSet[side].idle = set.idle
  combatSpriteSet[side].attack = set.attack
  combatSpriteSet[side].cast = set.cast
  combatSpriteSet[side].hit = set.hit
  combatSpriteSet[side].death = set.death
  setCombatSpriteSource(side, spriteSourceForSide(side))
}

/** Un héros joue son attaque ou son sort en entier : huit images, une toutes les 64 ms. */
const HERO_ACTION_TICK_MS = 64
const HERO_ACTION_MS = HERO_ACTION_TICK_MS * 8 - 12

function spriteTickRate(side) {
  const state = actorStateRef(side).value
  if (monsterSheet(combatSpriteSet[side].idle)) {
    if (state === 'attack' || state === 'cast') return 80
    if (state === 'hit') return 52
    if (state === 'death') return 80
  }
  if (side === 'player' && (state === 'attack' || state === 'cast') && isHeroSprite(playerPortrait.value)) {
    return HERO_ACTION_TICK_MS
  }
  if (state === 'attack' || state === 'cast' || state === 'hit') {
    return side === 'player' ? 88 : 96
  }
  if (state === 'death') {
    return 110
  }
  return side === 'player' ? 145 : 170
}

function restartSpriteTicker(side) {
  stopSpriteTicker(side)
  if (!activeCombatView.value) {
    return
  }
  const frames = combatSpriteMeta[side].frames
  if (!frames || frames <= 1) {
    combatSpriteFrame[side] = 0
    return
  }

  if (actorStateRef(side).value === 'death') {
    combatSpriteTimers[side] = window.setInterval(() => {
      const lastFrame = Math.max(0, combatSpriteMeta[side].frames - 1)
      if (combatSpriteFrame[side] >= lastFrame) {
        stopSpriteTicker(side)
        return
      }
      combatSpriteFrame[side] += 1
    }, spriteTickRate(side))
    return
  }

  combatSpriteTimers[side] = window.setInterval(() => {
    const count = Math.max(1, combatSpriteMeta[side].frames)
    combatSpriteFrame[side] = (combatSpriteFrame[side] + 1) % count
  }, spriteTickRate(side))
}

function setCombatSpriteSource(side, source) {
  combatSpriteMeta[side].src = source ?? ''
  combatSpriteFrame[side] = 0

  if (!source) {
    combatSpriteMeta[side].frames = 1
    combatSpriteMeta[side].frameWidth = 1
    combatSpriteMeta[side].frameHeight = 1
    combatSpriteMeta[side].occupiedWidth = 1
    combatSpriteMeta[side].occupiedHeight = 1
    combatSpriteMeta[side].bottomGapRatio = 0
    restartSpriteTicker(side)
    return
  }

  loadSpriteMeta(source).then((meta) => {
    if (combatSpriteMeta[side].src !== source) {
      return
    }
    combatSpriteMeta[side].frames = meta.frames
    combatSpriteMeta[side].frameWidth = meta.frameWidth
    combatSpriteMeta[side].frameHeight = meta.frameHeight
    combatSpriteMeta[side].occupiedWidth = meta.occupiedWidth
    combatSpriteMeta[side].occupiedHeight = meta.occupiedHeight
    combatSpriteMeta[side].bottomGapRatio = meta.bottomGapRatio ?? 0
    restartSpriteTicker(side)
  })
}

function battleSpriteViewportStyle(side) {
  const meta = combatSpriteMeta[side]
  return {
    aspectRatio: `${Math.max(1, meta.frameWidth)} / ${Math.max(1, meta.frameHeight)}`,
  }
}

function battleSpriteTransformStyle(side) {
  const scale = combatSpriteScale.value[side] ?? 1
  const xScale = side === 'enemy' ? -scale : scale
  const feetShift = (monsterSheet(combatSpriteMeta[side].src) ? 0.25 : combatSpriteMeta[side].bottomGapRatio ?? 0) * scale * 100
  return {
    transform: `translateY(${feetShift}%) scale(${xScale}, ${scale})`,
  }
}

/**
 * Duel : la boîte où se tient vraiment le combattant (sa planche a des marges vides), pieds en bas.
 * Les états se dessinent dedans et les animations de compétences s'y repèrent (tête, torse, pieds).
 */
function battleAuraBoxStyle(side) {
  const meta = combatSpriteMeta[side]
  const scale = combatSpriteScale.value[side] ?? 1
  // jamais trop étroite ni trop basse : une bulle doit pouvoir entourer un monstre large comme un héros mince
  const wide = Math.max(meta.occupiedWidth, meta.occupiedHeight * 0.95)
  const tall = Math.max(meta.occupiedHeight, meta.occupiedWidth * 0.7)
  const width = Math.min(190, (wide / Math.max(1, meta.frameWidth)) * scale * 125)
  const box = {
    width: `${width}%`,
    height: `${Math.min(160, (tall / Math.max(1, meta.frameHeight)) * scale * 110)}%`,
  }
  // sur téléphone, un géant (Cerbère) touche le bord de l'écran : ses signes de hausse et de baisse,
  // dessinés dans son dos, seraient coupés. Ils se font plus petits et se rapprochent de lui.
  if (compactLayout.value && width > 135) {
    box['--aura-stat'] = '12cqw'
    box['--aura-back'] = '29%'
    box['--aura-stat-lift'] = '-10%'
  }
  return box
}

function battleSpriteStripStyle(side) {
  const frameCount = Math.max(1, combatSpriteMeta[side].frames)
  const stepPercent = 100 / frameCount
  return {
    width: `${frameCount * 100}%`,
    transform: `translateX(-${combatSpriteFrame[side] * stepPercent}%)`,
  }
}

async function closeCombatIntro() {
  if (!combatIntroActive.value) {
    return
  }
  combatIntroActive.value = false
  if (combatIntroTimer) {
    window.clearTimeout(combatIntroTimer)
    combatIntroTimer = null
  }
  processNewCombatLogs()
  if (run.value && heroCombat.value) {
    await act('skipCombatIntro')
  }
}

function stopMusicTrack(trackRef, resetPosition = false) {
  const track = trackRef.value
  if (!track) {
    return
  }
  track.pause()
  if (resetPosition) {
    track.currentTime = 0
  }
}

function createAudioElement(source, volume = 1, loop = false) {
  const audio = new Audio(source)
  audio.preload = 'auto'
  audio.loop = loop
  audio.volume = volume
  audio.muted = false
  return audio
}

function getPooledAudio(source) {
  let pool = audioPools.get(source)
  if (!pool) {
    pool = []
    audioPools.set(source, pool)
  }

  const available = pool.find((audio) => audio.paused && audio.currentTime === 0)
  if (available) {
    return available
  }

  const audio = createAudioElement(source)
  pool.push(audio)
  if (pool.length > 6) {
    pool.splice(0, pool.length - 6)
  }

  audio.addEventListener('ended', () => {
    audio.currentTime = 0
  })
  return audio
}

function preloadUiSoundPool(pool) {
  for (const source of pool) {
    if (!source || typeof source !== 'string') {
      continue
    }
    try {
      const sound = getPooledAudio(source)
      sound.load()
    } catch {
      // Ignore preload failures.
    }
  }
}

function primeUiSounds() {
  if (uiSoundsPrimed) {
    return
  }
  uiSoundsPrimed = true
  preloadUiSoundPool(UI_SOUND_BANK.craft)
  preloadUiSoundPool(UI_SOUND_BANK.forgeFail)
}

function startMusicTrack(trackRef, source, volume) {
  if (!trackRef.value || trackRef.value.src !== new URL(source, window.location.origin).href) {
    const audio = createAudioElement(source, volume, true)
    trackRef.value = audio
  }
  trackRef.value.volume = volume
  void trackRef.value.play().catch(() => { })
}

function syncBackgroundMusic() {
  if (!run.value || run.value.gameOver || !audioPrefs.music) {
    stopMusicTrack(worldMusic, true)
    stopMusicTrack(battleMusic, true)
    return
  }

  if (heroCombat.value) {
    stopMusicTrack(worldMusic)
    startMusicTrack(battleMusic, BACKGROUND_MUSIC.battle, 0.22)
    return
  }

  stopMusicTrack(battleMusic)
  startMusicTrack(worldMusic, BACKGROUND_MUSIC.world, 0.16)
}

const COMBAT_SOUND_COOLDOWN_MS = 180
let lastCombatSoundAt = 0

function playCombatSound(pool, volume = 0.18) {
  if (!audioPrefs.sfx) {
    return
  }
  const now = Date.now()
  if (now - lastCombatSoundAt < COMBAT_SOUND_COOLDOWN_MS) {
    return
  }
  lastCombatSoundAt = now

  const source = randomFrom(pool)
  if (!source || typeof source !== 'string') {
    return
  }
  try {
    const sound = getPooledAudio(source)
    sound.volume = Math.min(0.20, Math.max(0, volume))
    sound.currentTime = 0
    void sound.play().catch(() => { })
  } catch {
    // Ignore sound failures (autoplay, format or permissions).
  }
}

function playUiSound(pool, volume = 0.22) {
  if (!audioPrefs.sfx) {
    return
  }
  primeUiSounds()
  const source = randomFrom(pool)
  if (!source) {
    return
  }
  try {
    const sound = getPooledAudio(source)
    sound.volume = Math.min(0.24, Math.max(0, volume))
    sound.currentTime = 0
    void sound.play().catch(() => { })
  } catch {
    // Ignore UI sound failures.
  }
}

function actorStateRef(side) {
  return side === 'player' ? combatPlayerState : combatEnemyState
}

function resetCombatVisuals(clearTimers = true) {
  if (clearTimers) {
    clearCombatFxTimers()
  }
  combatPlayerState.value = 'idle'
  combatEnemyState.value = 'idle'
  combatEnemyEntrance.value = 0
  combatStateTokens.player = 0
  combatStateTokens.enemy = 0
  combatSpriteFrame.player = 0
  combatSpriteFrame.enemy = 0
  combatProjectile.active = false
  combatImpact.active = false
  combatFx.value = null
  combatPopups.player.splice(0, combatPopups.player.length)
  combatPopups.enemy.splice(0, combatPopups.enemy.length)
  if (activeCombatView.value) {
    restartSpriteTicker('player')
    restartSpriteTicker('enemy')
  } else {
    stopAllSpriteTickers()
  }
}

/** Un duel qui continue contre un nouvel ennemi (les vagues d'un autel) : celui-ci entre en scène, debout. */
function enterNextFoe() {
  combatStateTokens.enemy += 1
  combatEnemyState.value = 'idle'
  combatSpriteFrame.enemy = 0
  combatPopups.enemy.splice(0, combatPopups.enemy.length)
  restartSpriteTicker('enemy')
  combatEnemyEntrance.value += 1
}

function setActorState(side, state, holdMs = 300) {
  if (monsterSheet(combatSpriteSet[side].idle) && ['attack', 'cast'].includes(state)) holdMs = 795
  const stateRef = actorStateRef(side)
  if (stateRef.value === 'death' && state !== 'death') {
    return
  }
  combatStateTokens[side] += 1
  const token = combatStateTokens[side]
  stateRef.value = state
  restartSpriteTicker(side)
  if (state !== 'death' && holdMs > 0) {
    queueCombatFx(() => {
      if (combatStateTokens[side] === token && stateRef.value === state) {
        stateRef.value = 'idle'
      }
    }, holdMs)
  }
}

function combatNumber(amount, kind, critical) {
  return {
    id: ++combatPopupSeed,
    label: `${kind === 'heal' ? '+' : ''}${Math.max(1, Math.round(amount))}`,
    critical: kind === 'damage' && critical,
    kind,
  }
}

function pushCombatPopup(side, amount, kind = 'damage', critical = false) {
  if (!(amount > 0)) return
  const popup = combatNumber(amount, kind, critical)
  combatPopups[side].push(popup)
  queueCombatFx(() => {
    const index = combatPopups[side].findIndex((entry) => entry.id === popup.id)
    if (index >= 0) {
      combatPopups[side].splice(index, 1)
    }
  }, 920)
}

function triggerProjectile(from, delayMs = 0) {
  queueCombatFx(() => {
    combatProjectile.tick += 1
    combatProjectile.from = from
    combatProjectile.active = true
    queueCombatFx(() => {
      combatProjectile.active = false
    }, 360)
  }, delayMs)
}

function triggerImpact(side, delayMs = 0) {
  queueCombatFx(() => {
    combatImpact.tick += 1
    combatImpact.side = side
    combatImpact.active = true
    queueCombatFx(() => {
      combatImpact.active = false
    }, 260)
  }, delayMs)
}

function triggerHit(side) {
  setActorState(side, 'hit', 260)
  triggerImpact(side, 8)
  if (side === 'player') {
    playCombatSound(COMBAT_SOUND_BANK.playerHit, 0.24)
  } else {
    playCombatSound(COMBAT_SOUND_BANK.enemyHit, 0.2)
  }
}

function findCombatSkillByName(side, skillName) {
  if (!skillName) {
    return null
  }
  if (side === 'player') {
    return skillCatalog.value.find((skill) => skill.name === skillName) ?? null
  }
  const enemySkills = heroCombat.value
    ? combatEnemy.value?.skills ?? []
    : combatOutro.value?.enemySkills ?? combatEnemyVisual.value?.skills ?? []
  return enemySkills.find((skill) => skill.name === skillName) ?? null
}

function inferSkillAnimationStyle(skill) {
  if (!skill) {
    return 'magic'
  }
  if (skill.effect === 'heal' || skill.effect === 'shield' || skill.effect === 'buff' || skill.effect === 'debuff') {
    return 'magic'
  }
  if (skill.effect === 'dot') {
    return 'magic'
  }
  if ((skill.manaCost ?? 0) >= 14) {
    return 'magic'
  }
  return 'physical'
}

function playMonsterStrike(templateId) {
  const sound = MONSTER_STRIKES[templateId]
  if (sound) playSfx(sound)
  else playCombatSound(COMBAT_SOUND_BANK.enemyAttack, 0.18)
}

function animateCombatAction(side, style = 'physical', delayMs = 0) {
  const targetSide = side === 'player' ? 'enemy' : 'player'
  queueCombatFx(() => {
    // un héros a deux planches : son attaque (arme ou trait lancé), et son invocation pour les sorts
    const heroActs = side === 'player' && isHeroSprite(playerPortrait.value)
    if (heroActs) setActorState(side, style === 'magic' ? 'cast' : 'attack', HERO_ACTION_MS)
    else setActorState(side, 'attack', style === 'magic' ? 360 : 320)

    if (style === 'magic') {
      triggerProjectile(side, 80)
      triggerImpact(targetSide, 250)
      if (side === 'player') {
        playCombatSound(COMBAT_SOUND_BANK.playerCast, 0.22)
      } else {
        playCombatSound(COMBAT_SOUND_BANK.enemyCast, 0.22)
      }
      return
    }

    if (side === 'player') {
      playCombatSound(COMBAT_SOUND_BANK.playerAttack, 0.21)
    } else {
      playMonsterStrike(combatEnemyVisual.value?.id)
    }
  }, delayMs)
}

function normalizeCombatLog(entry) {
  return entry.replace(/^\[\d{2}:\d{2}\]\s*/, '')
}

function processCombatLogEntry(entry, delayMs = 0) {
  if (!run.value) {
    return
  }
  if (heroCombat.value?.group) {
    // à plusieurs, une ligne du journal ne dit pas qui frappe qui : c'est le fil du combat qui anime
    return
  }
  const text = normalizeCombatLog(entry)
  const lower = text.toLowerCase()
  const playerName = hero.value.name.toLowerCase()
  const enemyName = (heroCombat.value?.enemyName ?? combatOutro.value?.enemyName ?? '').toLowerCase()

  if (lower.includes(' vaincu: ')) {
    if (heroCombat.value) {
      // un autel assiégé : le combat continue, un autre ennemi a pris la place — c'est lui qui entre en scène
      queueCombatFx(enterNextFoe, delayMs)
      return
    }
    queueCombatFx(() => {
      setActorState('enemy', 'death', 0)
      playCombatSound(COMBAT_SOUND_BANK.enemyDeath, 0.26)
    }, delayMs)
    return
  }

  if (lower.startsWith('defaite:') || lower.includes('mort definitive')) {
    queueCombatFx(() => {
      setActorState('player', 'death', 0)
      playCombatSound(COMBAT_SOUND_BANK.playerDeath, 0.26)
    }, delayMs)
    return
  }

  if (lower.includes('esquive')) {
    queueCombatFx(() => playSfx('whoosh'), delayMs + 140)
  }

  const launchMatch = text.match(/^(.+?) lance (.+?)\./)
  if (launchMatch) {
    const actorName = launchMatch[1].trim().toLowerCase()
    const skillName = launchMatch[2]?.trim()
    const side = actorName === playerName ? 'player' : 'enemy'
    const skill = findCombatSkillByName(side, skillName)
    // chaque compétence a son animation et son bruitage ; à défaut, l'ancien geste générique
    const spec = fxForSkill(skill)
    if (spec) playSkillFx(side, spec, delayMs)
    else animateCombatAction(side, inferSkillAnimationStyle(skill), delayMs)
    return
  }

  if (
    lower.startsWith('attaque normale') ||
    lower.includes('ton attaque normale') ||
    lower.includes('frappe:') ||
    (enemyName && lower.includes(`attaque normale de ${enemyName}`))
  ) {
    const side =
      lower.startsWith('attaque normale') || lower.includes('ton attaque normale') || lower.includes('esquive ton attaque')
        ? 'player'
        : 'enemy'
    animateCombatAction(side, 'physical', delayMs)
  }
}

function processNewCombatLogs() {
  if (!run.value || combatIntroActive.value) {
    lastCombatTopLog.value = ''
    return
  }
  const currentTop = hero.value.eventLog[0] ?? ''
  if (!currentTop) {
    return
  }
  if (!lastCombatTopLog.value) {
    lastCombatTopLog.value = currentTop
    return
  }
  if (currentTop === lastCombatTopLog.value) {
    return
  }

  const pending = []
  for (const entry of hero.value.eventLog) {
    if (entry === lastCombatTopLog.value) {
      break
    }
    pending.push(entry)
    if (pending.length >= 14) {
      break
    }
  }
  lastCombatTopLog.value = currentTop

  if (!heroCombat.value && !combatOutro.value) {
    return
  }

  pending.reverse().forEach((entry, index) => {
    processCombatLogEntry(entry, index * 170)
  })
}

function snapshotCombatState(battle) {
  return {
    enemyRefId: battle.enemyRefId,
    enemyTemplateId: battle.enemyTemplateId,
    enemyName: battle.enemyName,
    enemyIsBoss: battle.enemyIsBoss,
    enemyStats: { ...battle.enemyStats },
    enemyHp: battle.enemyHp,
    enemyMana: battle.enemyMana ?? 0,
    enemyAp: battle.enemyAp,
    playerAp: battle.playerAp,
    actor: battle.actor,
    turn: battle.turn,
    enemySkills: [...(combatEnemy.value?.skills ?? ENEMY_TEMPLATES[battle.enemyTemplateId]?.skills ?? [])],
  }
}

function startCombatOutro(previousBattle, result) {
  clearCombatFxTimers()
  resetCombatVisuals(false)
  combatOutro.value = {
    ...snapshotCombatState(previousBattle),
    result,
  }
  const last = hero.value?.lastCombatHit
  if (last?.combatId === previousBattle.id && (result === 'victory') === (last.on === 'foe')) {
    if (last.tactic) showTactic(last.tactic, null)
    pushCombatPopup(last.on === 'foe' ? 'enemy' : 'player', last.amount, 'damage', last.critical)
  }
  if (result === 'victory') {
    setActorState('enemy', 'death', 0)
    playCombatSound(COMBAT_SOUND_BANK.enemyDeath, 0.26)
  }
  if (result === 'defeat') {
    setActorState('player', 'death', 0)
    playCombatSound(COMBAT_SOUND_BANK.playerDeath, 0.26)
  }
  queueCombatFx(() => {
    combatOutro.value = null
    resetCombatVisuals()
  }, 900)
}

/** Le dernier état connu du combat du héros : à sa fin, il dit comment il s'est terminé. */
let lastSeenBattle = null
watch(
  () => heroCombat.value,
  (battle) => {
    if (battle) lastSeenBattle = battle
  },
)

// un combat commence ou finit : on suit son identifiant (en groupe, la vue du combat est recréée à chaque changement)
watch(
  () => heroCombat.value?.id ?? null,
  (battleId, previousId) => {
    const battle = heroCombat.value
    const previousBattle = previousId ? lastSeenBattle : null
    if (battleId && battleId === previousId) {
      return
    }
    if (!battle) {
      lastSeenBattle = null
      closeCombatIntro()
      if (previousBattle) {
        const currentDeaths = hero.value?.deaths ?? lastPlayerDeaths.value
        const playerDefeat = currentDeaths > lastPlayerDeaths.value || Boolean(hero.value?.dead)
        const foe = activeMapState.value?.enemies?.find((entry) => entry.id === previousBattle.enemyRefId)
        const enemyDefeat = previousBattle.enemyHp <= 0 || (foe ? !foe.alive : false)
        if (enemyDefeat || playerDefeat) {
          startCombatOutro(previousBattle, enemyDefeat ? 'victory' : 'defeat')
        } else {
          combatOutro.value = null
          resetCombatVisuals()
        }
      } else {
        combatOutro.value = null
        resetCombatVisuals()
      }
      lastCombatTopLog.value = hero.value?.eventLog?.[0] ?? ''
      lastPlayerDeaths.value = hero.value?.deaths ?? 0
      return
    }

    clearCombatFxTimers()
    combatOutro.value = null
    resetCombatVisuals(false)
    lastCombatTopLog.value = hero.value?.eventLog?.[0] ?? ''
    lastPlayerDeaths.value = hero.value?.deaths ?? 0
    combatIntroActive.value = true
    if (combatIntroTimer) window.clearTimeout(combatIntroTimer)
    combatIntroTimer = window.setTimeout(closeCombatIntro, 2800)
  },
)

watch(
  () => (heroCombat.value ? [hero.value.hp, heroCombat.value.enemyHp, heroCombat.value.enemyRefId, heroCombat.value.duelHit?.seq] : null),
  (current, previous) => {
    if (!current || !previous) {
      return
    }
    if (heroCombat.value?.group) {
      // à plusieurs, les chiffres viennent du fil du combat, un coup après l'autre
      return
    }
    const [playerHp, enemyHp, enemyId] = current
    const [previousPlayerHp, previousEnemyHp, previousEnemyId] = previous
    // à plusieurs, changer de cible (ou voir tomber la sienne) change l'ennemi affiché : ni coup ni soin
    const hit = current[3] !== previous[3] ? heroCombat.value.duelHit : null
    const sameEnemy = enemyId === previousEnemyId

    if (sameEnemy && enemyHp < previousEnemyHp) {
      pushCombatPopup('enemy', previousEnemyHp - enemyHp, 'damage', hit?.on === 'foe' && hit.critical)
      if (enemyHp > 0) {
        triggerHit('enemy')
      }
    } else if (sameEnemy && enemyHp > previousEnemyHp) {
      pushCombatPopup('enemy', enemyHp - previousEnemyHp, 'heal')
    }

    if (playerHp < previousPlayerHp) {
      pushCombatPopup('player', previousPlayerHp - playerHp, 'damage', hit?.on === 'member' && hit.critical)
      if (playerHp > 0) {
        triggerHit('player')
      }
    } else if (playerHp > previousPlayerHp) {
      pushCombatPopup('player', playerHp - previousPlayerHp, 'heal')
    }
  },
)

watch(
  () => hero.value?.eventLog?.[0] ?? '',
  () => {
    processNewCombatLogs()
  },
)

watch(
  playerSheets,
  () => {
    setCombatSpriteSet('player', playerPortrait.value)
  },
  { immediate: true },
)

watch(
  () => combatEnemyVisual.value?.asset ?? '',
  (source) => {
    setCombatSpriteSet('enemy', source)
  },
  { immediate: true },
)

// Un impact sur la cible ne doit pas recommencer le geste de l'attaquant.
watch(combatPlayerState, () => setCombatSpriteSource('player', spriteSourceForSide('player')))
watch(combatEnemyState, () => setCombatSpriteSource('enemy', spriteSourceForSide('enemy')))

watch(
  () => Boolean(activeCombatView.value),
  () => {
    if (!activeCombatView.value) {
      stopAllSpriteTickers()
      return
    }
    restartSpriteTicker('player')
    restartSpriteTicker('enemy')
  },
  { immediate: true },
)

watch(
  () => [Boolean(run.value), Boolean(heroCombat.value), Boolean(run.value?.gameOver)],
  () => {
    syncBackgroundMusic()
  },
  { immediate: true },
)

watch(
  () => inventoryGroups.value.map((entry) => entry.id).join('|'),
  () => {
    if (!inventoryGroups.value.length) {
      inventoryTab.value = 'weapon'
      return
    }
    if (!inventoryGroups.value.some((entry) => entry.id === inventoryTab.value)) {
      inventoryTab.value = inventoryGroups.value[0].id
    }
  },
  { immediate: true },
)


watch(
  () => run.value,
  (current) => {
    clearLootModalTimer()
    lootModal.value = null
    openedChestFx.value = null
    clearNewInventoryBadges()
    inventorySnapshot.value = new Map()
    inventoryTrackingPrimed.value = false

    if (!current) {
      return
    }

    const seeded = new Map()
    for (const item of hero.value.inventory) {
      seeded.set(item.id, item.quantity ?? 1)
    }
    inventorySnapshot.value = seeded
    inventoryTrackingPrimed.value = true
    syncMapPlayerToRun()
  },
  { immediate: true },
)

watch(
  () => Boolean(hero.value?.levelUpModal),
  (isOpen, wasOpen) => {
    if (isOpen && !wasOpen) {
      playUiSound(UI_SOUND_BANK.levelUp, 0.34)
    }
  },
)

watch(
  () => (run.value ? `${hero.value.mapId}:${hero.value.position.x}:${hero.value.position.y}` : ''),
  () => {
    if (!run.value) {
      return
    }
    if (!mapPlayerVisual.walking) {
      syncMapPlayerToRun()
    }
  },
)

function syncMapEnemyVisuals() {
  const state = activeMapState.value
  if (!run.value || !state?.enemies) {
    return
  }
  for (const enemy of state.enemies) {
    if (!enemy.alive) {
      continue
    }
    const key = enemy.id
    if (!mapEnemyVisuals[key]) {
      mapEnemyVisuals[key] = {
        x: enemy.x,
        y: enemy.y,
        visualX: enemy.x,
        visualY: enemy.y,
        walking: false,
        facing: 'down',
      }
      mapEnemyFrame[key] = 0
    } else if (!mapEnemyVisuals[key].walking) {
      mapEnemyVisuals[key].x = enemy.x
      mapEnemyVisuals[key].y = enemy.y
      mapEnemyVisuals[key].visualX = enemy.x
      mapEnemyVisuals[key].visualY = enemy.y
    }
  }
  for (const key of Object.keys(mapEnemyVisuals)) {
    const exists = state.enemies.some((e) => e.alive && e.id === key)
    if (!exists) {
      delete mapEnemyVisuals[key]
      delete mapEnemyFrame[key]
    }
  }
}

watch(
  () => [hero.value?.mapId, activeMapState.value?.enemies],
  () => {
    syncMapEnemyVisuals()
  },
  { immediate: true, deep: true },
)

watch(
  () => openedChestFx.value,
  (fx) => {
    if (!fx) {
      return
    }
    window.setTimeout(() => {
      if (!openedChestFx.value) {
        return
      }
      const elapsed = mapAnimTick.value - (openedChestFx.value.startTick ?? mapAnimTick.value)
      if (elapsed >= 8) {
        openedChestFx.value = null
      }
    }, 1100)
  },
)

const OPEN_BACKPACK_SOUND = ['/assets/sounds/open_backpack.mp3']
const NPC_DIALOG_SOUND = ['/assets/sounds/npc_dialog.mp3']

watch(
  () => [
    inventoryModalOpen.value,
    passivesModalOpen.value,
    skillsModalOpen.value,
    characteristicsModalOpen.value,
    npcOpen.value,
    Boolean(riddleModal.value),
  ],
  (current, previous) => {
    if (!previous) {
      return
    }
    // à l'ouverture seulement : la fermeture a son propre bruit (ui/audio/sfx)
    if (current[0] && !previous[0]) {
      playUiSound(OPEN_BACKPACK_SOUND, 0.2)
      return
    }
    if (current[4] && !previous[4]) {
      playUiSound(NPC_DIALOG_SOUND, 0.2)
      return
    }
  },
)

watch(
  () => Boolean(lootModal.value),
  (isOpen) => {
    if (isOpen) playSfx('sparkle')
  },
)

watch(
  () => audioPrefs.music,
  () => syncBackgroundMusic(),
)

watch(
  () => [npcOpen.value, currentNpc.value?.id, npcGreeting.value || currentNpc.value?.dialogue, npcDialogueSceneEnabled.value],
  ([isOpen, _id, dialogue, sceneEnabled]) => {
    if (!isOpen) {
      stopNpcDialogueAnimation()
      npcDialogueText.value = ''
      return
    }
    if (!sceneEnabled) {
      stopNpcDialogueAnimation()
      npcDialogueText.value = dialogue ?? ''
      return
    }
    startNpcDialogueAnimation(dialogue ?? '')
  },
  { immediate: true },
)

watch(
  () => (run.value ? hero.value.inventory.map((item) => `${item.id}:${item.quantity ?? 1}`).sort().join('|') : ''),
  () => {
    if (!run.value) {
      return
    }

    const currentSnapshot = new Map()
    for (const item of hero.value.inventory) {
      currentSnapshot.set(item.id, item.quantity ?? 1)
    }

    if (!inventoryTrackingPrimed.value) {
      inventorySnapshot.value = currentSnapshot
      inventoryTrackingPrimed.value = true
      return
    }

    for (const item of hero.value.inventory) {
      const currentQty = item.quantity ?? 1
      const previousQty = inventorySnapshot.value.get(item.id)
      if (previousQty == null || currentQty > previousQty) {
        newInventoryItems[item.id] = true
      }
    }

    for (const trackedId of Object.keys(newInventoryItems)) {
      if (!currentSnapshot.has(trackedId)) {
        delete newInventoryItems[trackedId]
      }
    }

    inventorySnapshot.value = currentSnapshot
  },
)

watch(
  () => [Boolean(heroCombat.value), Boolean(combatOutro.value), Boolean(hero.value?.pendingLootModal), Boolean(lootModal.value)],
  ([inCombat, inOutro, hasPending, hasLootModal]) => {
    clearLootModalTimer()
    if (!run.value || inCombat || inOutro || !hasPending || hasLootModal) {
      return
    }
    lootModalTimer = window.setTimeout(() => {
      lootModalTimer = null
      if (!run.value || heroCombat.value || combatOutro.value || lootModal.value || !hero.value.pendingLootModal) {
        return
      }
      openPendingLootModal()
    }, 140)
  },
  { immediate: true },
)

/** Le délai entre deux pas du héros (vitesse de marche de base, raccourcie par son équipement). */
const heroStepMs = computed(() => (run.value && hero.value ? walkStepMs(run.value, heroId.value) : WALK_RULES.stepMs))

/** Héros tel que le dessine la grotte (CaveCanvas interpole le déplacement). */
const cavePlayer = computed(() => ({
  id: heroId.value,
  // il tient un bloc : de quel côté
  grab: heldBlock.value ? { dx: heldBlock.value.x - hero.value.position.x, dy: heldBlock.value.y - hero.value.position.y } : null,
  x: mapPlayerVisual.x,
  y: mapPlayerVisual.y,
  walking: mapPlayerVisual.walking,
  stepMs: heroStepMs.value,
  burning: Boolean(hero.value?.burning),
  swing: toolSwings[heroId.value] ?? null,
  ...fieldLookOf(hero.value),
  ...mapSpritesOf(heroId.value),
}))

/** Le sort de terrain du héros (un par classe, lancé hors combat) : son icône, s'il est prêt — sinon pourquoi. */
const fieldSkillView = computed(() => (run.value && hero.value ? fieldSkillState(run.value, heroId.value) : null))
const heroSummonView = computed(() => summonViewOf(hero.value, heroCombat.value?.actor === 'summon' && heroCombat.value.summonOf === heroId.value))
/** Le camp qui a la main, pour le décor du combat : le tour d'un compagnon est encore celui des héros. */
const combatSide = computed(() => (activeCombatView.value?.actor === 'enemy' ? 'enemy' : 'player'))
const FIELD_SFX = { telekinesis: 'whoosh', summon: 'rumble', revive: 'fx-aegis', stealth: 'whoosh', shield: 'fx-aegis', anthem: 'fx-charge' }

/** La fiche du sort de terrain (ce qu'il fait, quand il se recharge) : ouverte par le « ? » du bouton ou un appui long. */
const fieldSheetOpen = ref(false)
/** Ce que dit le bouton au survol : son nom, sa touche, et ce qu'il fait en une phrase — ou pourquoi il attend. */
const fieldSkillTip = computed(() => {
  const view = fieldSkillView.value
  if (!view) return ''
  return `${view.skill.name} (R) — ${view.ready ? view.skill.summary : view.reason}`
})
/** Vrai un instant quand le sort redevient prêt : le bouton s'anime pour qu'on le remarque. */
const fieldSkillBack = ref(false)
let fieldBackTimer = null
watch(
  () => (fieldSkillView.value ? `${hero.value?.id}|${fieldSkillView.value.spent}` : null),
  (now, before) => {
    if (!now || !before || now.split('|')[0] !== before.split('|')[0]) return
    if (before.endsWith('|true') && now.endsWith('|false')) {
      window.clearTimeout(fieldBackTimer)
      fieldSkillBack.value = true
      fieldBackTimer = window.setTimeout(() => { fieldSkillBack.value = false }, 1600)
    }
  },
)
// (un combat commence, la partie se ferme : la fiche ne reste pas ouverte)
watch(() => Boolean(heroCombat.value) || !fieldSkillView.value, (gone) => { if (gone) fieldSheetOpen.value = false })
/** Appui long sur le bouton : la fiche s'ouvre, le sort ne part pas. */
const FIELD_HOLD_MS = 520
let fieldHoldTimer = null
let fieldHeld = false
function fieldPressStart() {
  fieldHeld = false
  window.clearTimeout(fieldHoldTimer)
  fieldHoldTimer = window.setTimeout(() => {
    fieldHeld = true
    fieldSheetOpen.value = true
    playSfx('tick')
  }, FIELD_HOLD_MS)
}
function fieldPressEnd() {
  window.clearTimeout(fieldHoldTimer)
}
function onFieldSkillClick() {
  if (fieldHeld) {
    fieldHeld = false
    return
  }
  handleFieldSkill()
}

async function handleFieldSkill() {
  if (!run.value || !fieldSkillView.value || heroCombat.value || hero.value?.phase === 'hub') return
  const view = fieldSkillView.value
  // la télékinésie, avec plusieurs choses à portée : on choisit d'abord (elles luisent sur la carte)
  if (view.ready && view.skill.kind === 'telekinesis' && (view.targets?.length ?? 0) > 1) {
    telekinesisPick.value = true
    playSfx('tick')
    return
  }
  await castFieldSkill(view.targets?.[0]?.id ?? '')
}

/** La télékinésie : la fenêtre du choix de ce qu'on saisit, et les cibles qu'elle propose. */
const telekinesisPick = ref(false)
const telekinesisChoices = computed(() => {
  if (!telekinesisPick.value || !hero.value) return []
  const { x: px, y: py } = hero.value.position
  // (où elle se trouve, chaque sens compté : deux coffres à quatre cases ne se confondent pas)
  const where = (target) => {
    const dx = target.x - px
    const dy = target.y - py
    const part = (n, plus, minus) => (n ? `${Math.abs(n)} ${n > 0 ? plus : minus}` : '')
    const across = part(dx, 'à droite', 'à gauche')
    const down = part(dy, 'en bas', 'en haut')
    if (!across && !down) return 'Sous tes pieds'
    const steps = Math.abs(dx) + Math.abs(dy)
    return `À ${steps} case${steps > 1 ? 's' : ''} : ${[across, down].filter(Boolean).join(', ')}`
  }
  const state = activeMapState.value
  // (une ressource : l'icône de ce qu'elle donne)
  const iconStyle = (target) => {
    if (target.kind !== 'resource') return null
    const resource = (state?.resources ?? []).find((entry) => `resource:${entry.id}` === target.id)
    const material = WORK_TABLE[resource?.type]?.drops?.[0]?.material
    return material ? materialIconStyle(material) : null
  }
  return (fieldSkillView.value?.targets ?? []).map((target) => ({ ...target, where: where(target), icon: TELEKINESIS_ICONS[target.kind], iconStyle: iconStyle(target) }))
})
const TELEKINESIS_ICONS = {
  lever: '/assets/Icons/levier-non-actionne.png',
  chest: MAP_CHEST_SPRITE,
  resource: '/assets/Icons/backpack.png',
  barrel: MAP_BARREL_SPRITE,
  bomb: BOMB_ICON,
  enemy: '/assets/Icons/gear/sword.png',
}
// (un combat, une autre carte, le sort qui n'est plus prêt : la fenêtre se referme)
watch(() => [Boolean(heroCombat.value), hero.value?.mapId, fieldSkillView.value?.ready], () => { telekinesisPick.value = false })

async function castFieldSkill(targetId) {
  telekinesisPick.value = false
  const result = await act('useFieldSkill', targetId)
  if (!result?.ok) {
    // (pas prêt : on dit pourquoi)
    setInfo(result?.reason ?? '')
    playSfx('deny')
    return
  }
  if (result.kind === 'rations') {
    // les rations de l'archer : elles sont dans le sac, prêtes à être mangées ou données
    playUiSound(UI_SOUND_BANK.craft, 0.3)
    setInfo(result.made > 1 ? `${result.made} rations de route dans ton sac : à manger ou à donner, sur cet étage.` : 'Une ration de route dans ton sac : à manger ou à donner, sur cet étage.')
  } else playSfx(FIELD_SFX[result.kind] ?? 'fx-charge')
  if (result.kind === 'telekinesis' && result.lever) {
    // un levier tiré de loin : ce qu'il ouvre s'anime comme si on l'avait tiré soi-même
    for (const pos of result.lever.openedPositions ?? []) {
      const key = `${pos.x},${pos.y}`
      leverOpenedWalls.add(key)
      window.setTimeout(() => leverOpenedWalls.delete(key), 1800)
    }
    setInfo(result.lever.opened === 'drawbridge' ? 'Télékinésie : le pont-levis s’abaisse !' : result.lever.opened ? 'Télékinésie : la grille se lève !' : 'Télékinésie : le levier bascule.')
  }
  persistRun()
}

/**
 * Les modificateurs de l'étage où se trouve le héros (brume épaisse, monstres enragés… voir
 * FLOOR_MODIFIERS dans le moteur) : annoncés à l'arrivée, puis affichés en permanence sur le cadre de
 * la carte ; un appui sur l'un d'eux redit ce qu'il change.
 */
const floorModifiersView = computed(() => (run.value && hero.value ? floorModifiersOf(run.value, hero.value.mapId) : []))
const floorHas = (id) => floorModifiersView.value.some((entry) => entry.id === id)

function explainFloorModifier(modifier) {
  setInfo(`${modifier.name} : ${modifier.text}`)
}

/**
 * L'événement facultatif de l'étage (élite errant, chasse au trésor, rituel… voir FLOOR_EVENTS dans
 * le moteur) : annoncé à l'arrivée, puis affiché sur le cadre de la carte avec sa progression.
 */
const floorEventView = computed(() => (run.value && hero.value ? floorEventOf(run.value, hero.value.mapId) : null))

function explainFloorEvent() {
  const event = floorEventView.value
  if (event) setInfo(`${event.name} : ${event.text}`)
}

// la progression change (un indice trouvé, la clé du geôlier, une vague repoussée…) : on le dit
watch(
  () => [hero.value?.mapId ?? null, floorEventView.value?.status ?? null, floorEventView.value?.progress ?? null],
  ([mapId, status, progress], [oldMapId, oldStatus, oldProgress] = []) => {
    const event = floorEventView.value
    if (!event || mapId !== oldMapId || oldProgress == null || progress === oldProgress) return
    // le rituel et la brume avancent à chaque pas : leur compteur est sur la carte, on ne le crie pas
    if (status === oldStatus && (event.id === 'ritual' || event.id === 'mist')) return
    setInfo(`${event.name} : ${progress}`)
    if (status !== oldStatus) playSfx(status === 'done' ? 'sparkle' : 'deny')
  },
)

/**
 * Le défi à plusieurs de l'étage (la réserve et sa herse : dalle, deux leviers, porte à deux… voir
 * COOP_CHALLENGES dans le moteur) : annoncé à l'arrivée, puis affiché sur le cadre de la carte.
 */
const floorCoopView = computed(() => (run.value && hero.value ? floorCoopOf(run.value, hero.value.mapId) : null))

/*
 * Les règles de l'étage se déplient depuis la pastille, dans le HUD de l'exploration.
 */
const RULES_SHOWN_MS = { progress: 3500, asked: 10000 }
const rulesOpen = ref(false)
let rulesTimer = null
const floorRulesCount = computed(() => floorModifiersView.value.length + (floorEventView.value ? 1 : 0) + (floorCoopView.value ? 1 : 0))
const floorRulesHard = computed(() => floorModifiersView.value.some((modifier) => modifier.hard))

function showRules(ms) {
  window.clearTimeout(rulesTimer)
  rulesOpen.value = true
  rulesTimer = window.setTimeout(() => { rulesOpen.value = false }, ms)
}

function toggleRules() {
  if (!rulesOpen.value) {
    showRules(RULES_SHOWN_MS.asked)
    return
  }
  window.clearTimeout(rulesTimer)
  rulesOpen.value = false
}

watch(
  // (une autre carte, ou le départ au campement : la liste se replie)
  () => (hero.value && hero.value.phase !== 'hub' ? hero.value.mapId : null),
  () => {
    window.clearTimeout(rulesTimer)
    rulesOpen.value = false
  },
)
watch(
  () => `${hero.value?.mapId}|${floorEventView.value?.status}|${floorEventView.value?.progress}|${floorCoopView.value?.status}|${floorCoopView.value?.progress}`,
  (now, before) => {
    // (sur téléphone, la liste se pose sur le bandeau ;
    // et seulement quand l'événement avance — pas en arrivant sur la carte, le bandeau d'arrivée l'a dit)
    const below = window.matchMedia?.('(max-width: 900px), (max-width: 1100px) and (max-height: 520px)').matches
    const sameMap = before !== undefined && now.split('|')[0] === before.split('|')[0]
    if (sameMap && below && floorRulesCount.value && !heroCombat.value) showRules(RULES_SHOWN_MS.progress)
  },
)

function explainFloorCoop() {
  const coop = floorCoopView.value
  if (coop) setInfo(`${coop.name} : ${coop.text}`)
}

// la herse se lève, retombe, un levier est tiré, le coffre est ouvert : on le dit à tous ceux de la carte
watch(
  () => [hero.value?.mapId ?? null, floorCoopView.value?.status ?? null, floorCoopView.value?.progress ?? null],
  ([mapId, status, progress], [oldMapId, oldStatus, oldProgress] = []) => {
    const coop = floorCoopView.value
    if (!coop || mapId !== oldMapId || oldProgress == null || progress === oldProgress) return
    setInfo(`${coop.name} : ${progress}`)
    if (status !== oldStatus && status === 'done') playSfx('sparkle')
  },
)

// un levier de réserve qui se relâche (le second n'a pas été tiré à temps) : il tressaute
const coopLeversPulled = computed(() => {
  const state = activeMapState.value
  return (state?.coop?.levers ?? []).filter((lever) => state.levers?.[lever.id]).map((lever) => lever.id)
})
watch(coopLeversPulled, (pulled, before = []) => {
  if (activeMapState.value?.coop?.open) return
  for (const id of before) {
    if (pulled.includes(id)) continue
    leverJustReset.add(id)
    window.setTimeout(() => leverJustReset.delete(id), 650)
    playSfx('deny')
  }
})

/** La brume qui avance sur l'étage : les colonnes qu'elle couvre, pour le dessin de la carte. */
const caveMist = computed(() => {
  const event = activeMapState.value?.event
  if (event?.kind !== 'mist' || event.status === 'done' || !activeMap.value) return null
  return { from: event.from, covered: event.covered, width: activeMapState.value.width ?? activeMap.value.width }
})

/** Halo de la torche de `player` : un peu plus large que la zone révélée par le moteur ; la nuit et la brume le resserrent. */
function torchRadiusOf(player, modifiers) {
  const boosted = (player?.visionBoostSteps ?? 0) > 0
  if (run.value?.metadata?.difficulty === 'hardcore') return boosted ? 2.9 : 1.9
  let radius = boosted ? 4.1 : 3.1
  if (!boosted && modifiers.includes('night')) radius = 2.1
  return Math.max(1.9, radius)
}

/**
 * Ce que la nuit et la brume changent au dessin de la carte que voit `pid` : `night` (tout est noir
 * hors de la torche), `storm` (la zone claire de la brume qui se referme : { cx, cy, radius }, ou null
 * quand il n'y en a pas ou que le boss est tombé), et le rayon de sa torche.
 */
function caveSkyOf(pid, mapId) {
  const modifiers = floorModifiersOf(run.value, mapId).map((entry) => entry.id)
  const storm = floorStormOf(run.value, mapId)
  return {
    night: modifiers.includes('night'),
    storm: storm?.active ? { cx: storm.cx, cy: storm.cy, radius: storm.radius } : null,
    lightRadius: torchRadiusOf(run.value.players[pid], modifiers),
  }
}

const caveSky = computed(() => (run.value && hero.value ? caveSkyOf(heroId.value, hero.value.mapId) : { night: false, storm: null, lightRadius: 3.1 }))
const caveLightRadius = computed(() => caveSky.value.lightRadius)

// le héros passe dans la brume : on le lui dit tout de suite (elle ronge à chaque pas)
const heroInMist = computed(() => {
  const storm = caveSky.value.storm
  const at = hero.value?.position
  return Boolean(storm && at && hero.value.phase !== 'hub' && Math.hypot(at.x - storm.cx, at.y - storm.cy) > storm.radius)
})
watch(heroInMist, (inside, before) => {
  if (!inside || before || heroCombat.value) return
  setInfo('Tu es dans la brume : elle te ronge à chaque pas, jusqu’à te tuer. Regagne la zone claire, vers le boss.')
  playSfx('deny')
})

/** En dessous de ce nombre de pas à vivre dans la brume, chaque pas le rappelle. */
const MIST_LAST_STEPS = 5

/** Combien de pas le héros peut encore faire dans la brume avant d'y tomber. */
function mistStepsLeft() {
  if (!stats.value || !hero.value) return Infinity
  const bite = Math.max(1, Math.floor(stats.value.maxHp * gameEngine.FLOOR_RULES.stormStepDamage))
  return Math.ceil(hero.value.hp / bite)
}

/** Le héros vient de mourir sur la carte (`cause` : 'mist', 'trap' ou 'burn') : ce qui lui arrive, dit tout de suite. */
function announceMapDeath(cause, dead) {
  const what = { mist: 'La brume t’a tué', trap: 'Le piège t’a tué', burn: 'Tes brûlures t’ont tué', blast: 'L’explosion t’a tué' }[cause] ?? 'Tu es tombé'
  const start = activeMapState.value?.start
  const at = hero.value?.position
  if (run.value?.gameOver) setInfo(`${what}.`)
  else if (dead) setInfo(`${what} : un allié peut te relever.`)
  else if (start && at && start.x === at.x && start.y === at.y) setInfo(`${what} : tu reprends au départ de la carte.`)
  else if (stats.value && hero.value.hp >= stats.value.maxHp) setInfo(`${what} : tu reprends à la lisière de la zone claire.`)
  else setInfo(`${what} — ton idole de renaissance t’a relevé.`)
  playSfx('slam')
}

const mapEnemyTokens = computed(() => {
  const state = activeMapState.value
  if (!run.value || !state?.enemies) {
    return []
  }
  return state.enemies
    .filter(
      (e) =>
        e.alive &&
        mapEnemyVisuals[e.id] &&
        // (la nuit et dans la brume épaisse, seulement ceux qui sont à portée de vue)
        enemyInSight(run.value, heroId.value, e),
    )
    .map((e) => ({
      id: e.id,
      templateId: e.templateId,
      asset: mapMonsterSet(e)?.[mapEnemyVisuals[e.id].walking ? 'map-walk' : 'map-idle'] ?? enemyAssetFor(e.templateId, e.phase ?? 0),
      // ce qu'on lit au-dessus de sa tête : un élite, un dormeur, le geôlier qui porte la clé
      mark: e.elite ? 'elite' : e.stealth ? 'stealth' : e.asleep ? 'asleep' : e.jailer && state.event?.kind === 'prisoner' && !state.event.key ? 'jailer' : e.runeCarrier ? 'rune' : null,
      ...mapEnemyVisuals[e.id],
    }))
})

const caveEnemies = computed(() =>
  mapEnemyTokens.value.map((token) => ({
    id: token.id,
    src: token.asset,
    frames: spriteFrameCountForSource(token.asset, 4),
    x: token.visualX,
    y: token.visualY,
    walking: token.walking,
    mark: token.mark,
    scale: ENEMY_TEMPLATES[token.templateId]?.giant ? 2.2 : 1,
  })),
)

/** Fait glisser à l'écran un ennemi que le moteur vient de déplacer. */
function animateEnemyStep(enemyId, from, to, duration) {
  const vis = mapEnemyVisuals[enemyId]
  if (!vis) {
    return
  }
  vis.walking = true
  const step = (vis.step = (vis.step ?? 0) + 1)
  const start = performance.now()

  function frame(now) {
    if (mapEnemyVisuals[enemyId] !== vis || vis.step !== step) {
      return
    }
    const elapsed = now - start
    const t = Math.min(1, elapsed / duration)
    const ease = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2
    vis.visualX = from.x + (to.x - from.x) * ease
    vis.visualY = from.y + (to.y - from.y) * ease
    if (t < 1) {
      mapEnemyFrame[enemyId] = Math.floor((elapsed / 50) % 4)
      requestAnimationFrame(frame)
      return
    }
    vis.x = to.x
    vis.y = to.y
    vis.visualX = to.x
    vis.visualY = to.y
    vis.walking = false
  }
  requestAnimationFrame(frame)
}

/** Un piège vient de se refermer sur le héros : un mot, un son, et l'écran qui rougit s'il a mal. */
function announceTrap(trap) {
  if (trap.type === 'gate') {
    setInfo('Herse ! Un mur de pierre s’abat derrière toi : il faut avancer.')
    showSpeechBubble('Piégé !')
    playSfx('slam')
    return
  }
  if (trap.type === 'snare') {
    setInfo('Piège à mâchoires ! Tu ne peux plus bouger : un allié doit venir te libérer.')
    showSpeechBubble('À l’aide\u202f!')
    playSfx('slam')
    return
  }
  if (trap.type === 'arrow' && !trap.hpLost) {
    playSfx('fx-clang')
    return
  }
  if (trap.type === 'boulder' && !trap.hpLost) {
    // la dalle vient de céder : le rocher est en l'air, il faut sortir de sa course
    setInfo('Rocher ! Il se décroche de la voûte : sors de sa course.')
    showSpeechBubble('Un rocher\u202f!')
    playSfx('rumble')
    return
  }
  setInfo(trap.type === 'flame' && trap.burnSteps ? `${trap.label} ! −${trap.hpLost} PV — tu prends feu : la brûlure te suit ${trap.burnSteps} pas` : `${trap.label} ! −${trap.hpLost} PV`)
  if (trap.type === 'flame') playSfx('burn')
  if (trap.type === 'boulder') playSfx('slam')
  playUiSound(UI_SOUND_BANK.hurt, 0.35)
  triggerDamageFlash()
}

/** Ce que le moteur vient de faire tout seul : l'interface l'anime, l'annonce et enregistre. */
function handleWorldEvents(events) {
  let worthSaving = false
  for (const event of events) {
    const here = event.mapId === hero.value?.mapId
    if (event.type === 'enemyMoved') {
      if (here) {
        animateEnemyStep(event.enemyId, event.from, event.to, event.duration)
      }
    } else if (event.type === 'merchantLeft') {
      if (here) {
        announceMerchantDeparture(event.npcId, event.npcName)
      }
      worthSaving = true
    } else if (event.type === 'arrowShot') {
      if (here && !heroCombat.value) playSfx('fx-arrow')
    } else if (event.type === 'volleyEnded') {
      worthSaving = true
    } else if (event.type === 'trapHit') {
      worthSaving = true
      if (event.pid === heroId.value) {
        announceTrap(event.trap)
        if (event.trap.fell) {
          // le piège l'a tué là où il se tenait : seul, il a repris plus loin
          syncMapPlayerToRun()
          announceMapDeath('trap', Boolean(hero.value?.dead))
        }
      }
    } else if (event.type === 'harvested' || event.type === 'harvestCrit') {
      // une récolte arrivée à son terme (tout le butin), ou un coup d'outil heureux (un éclat en prime)
      if (event.pid === heroId.value) showGains(event.type === 'harvested' ? event.gained : [event.crit])
      if (event.type === 'harvested') worthSaving = true
    } else if (event.type === 'boulderLanded' || event.type === 'boulderCrashed') {
      if (here && !heroCombat.value) {
        playSfx(event.type === 'boulderLanded' ? 'slam' : 'crash')
      }
    } else if (event.type === 'gateOpened') {
      if (here && !heroCombat.value) {
        playSfx('grind')
        setInfo('Le mur de pierre se relève : le passage est libre.')
      }
      worthSaving = true
    } else if (event.type === 'combatStarted' || event.type === 'enemyTurn' || event.type === 'summonTurn' || event.type === 'groupDeparted' || event.type === 'teamPhaseOver' || event.type === 'blast') {
      // (une explosion : chaque écran la voit et l'entend d'après l'état de la carte — voir mapNoiseKey)
      worthSaving = true
    }
  }
  if (worthSaving) {
    persistRun()
  }
}

/** Un battement : le temps écoulé est donné au moteur, qui fait vivre le monde. */
function beatWorld() {
  const now = performance.now()
  const elapsed = now - lastWorldBeatAt
  lastWorldBeatAt = now
  if (!run.value || coop.role === 'guest') {
    // chez un invité, c'est l'hôte qui fait vivre le monde
    return
  }
  const events = tickWorld(run.value, elapsed)
  if (events.length) {
    handleWorldEvents(events)
    hostSession?.shareEvents(events)
  }
  if (hostSession && now - lastFlushAt >= 90) {
    lastFlushAt = now
    hostSession.flush()
  }
}

function startWorldHeartbeat() {
  if (worldHeartbeat) {
    return
  }
  lastWorldBeatAt = performance.now()
  worldHeartbeat = window.setInterval(beatWorld, WORLD_HEARTBEAT_MS)
}

function stopWorldHeartbeat() {
  if (worldHeartbeat) {
    window.clearInterval(worldHeartbeat)
    worldHeartbeat = null
  }
}

const uiSpriteFrames = reactive({})

function uiSpriteFrameCount(source, fallbackFrames = 4) {
  if (!source) {
    return 1
  }
  if (uiSpriteFrames[source]) {
    return uiSpriteFrames[source]
  }
  uiSpriteFrames[source] = Math.max(1, fallbackFrames)
  loadSpriteMeta(source).then((meta) => {
    uiSpriteFrames[source] = Math.max(1, meta.frames || fallbackFrames)
  })
  return uiSpriteFrames[source]
}

function animatedSpriteStripStyle(source, fallbackFrames = 4, pace = 1) {
  if (typeof source === 'string' && source.endsWith('.svg')) {
    return { width: '100%' }
  }
  const frames = Math.max(1, uiSpriteFrameCount(source, fallbackFrames))
  const frame = Math.floor(mapAnimTick.value / Math.max(1, pace)) % frames
  return {
    width: `${frames * 100}%`,
    transform: `translateX(-${frame * (100 / frames)}%)`,
  }
}

/* Les planches de sprites n'ont pas la même marge transparente (le guerrier occupe
   un tiers de son image, le nécromancien presque toute) : un grossissement fixe
   donne un héros minuscule ou énorme selon la classe. On cadre donc chaque
   portrait d'après sa zone réellement dessinée, pieds posés en bas du cadre. */
const avatarBoxes = reactive({})

function avatarFitStyle(source, { flip = false, fill = 0.84 } = {}) {
  if (!source || (typeof source === 'string' && source.endsWith('.svg'))) {
    // image fixe (autel) : déjà cadrée, jamais retournée
    return { transform: 'none' }
  }
  if (!(source in avatarBoxes)) {
    avatarBoxes[source] = false
    loadSpriteMeta(source).then((meta) => {
      avatarBoxes[source] = meta.box ?? { left: 0, top: 0, right: 1, bottom: 1 }
    })
  }
  const box = avatarBoxes[source]
  if (!box) {
    return { visibility: 'hidden' }
  }
  const scale = Math.min(3, fill / Math.max(0.05, box.right - box.left), fill / Math.max(0.05, box.bottom - box.top))
  const centerX = (box.left + box.right) / 2
  const shiftX = (0.5 - centerX) * 100
  const shiftY = (0.95 - box.bottom) * 100
  return {
    transformOrigin: `${(centerX * 100).toFixed(2)}% ${(box.bottom * 100).toFixed(2)}%`,
    transform: `translate(${shiftX.toFixed(2)}%, ${shiftY.toFixed(2)}%) scale(${(flip ? -scale : scale).toFixed(3)}, ${scale.toFixed(3)})`,
  }
}

function buildMapCellSprite(cell, mapId) {
  if (!cell.discovered) {
    return null
  }
  if (cell.enemy) {
    return null
  }
  if (cell.bomb) {
    // une mèche qui brûle : la bombe (quatre images, l'étincelle crépite), ou le tonneau qu'on vient d'allumer
    return cell.bomb.barrel
      ? { src: MAP_BARREL_SPRITE, frames: 1, className: 'entity-bomb is-barrel' }
      : { src: MAP_BOMB_SPRITE, frames: 4, className: 'entity-bomb' }
  }
  if (cell.barrel) {
    return { src: MAP_BARREL_SPRITE, frames: 1, className: 'entity-barrel' }
  }
  if (cell.npc?.role === 'runic_forge') {
    // la forge runique : une planche de huit images (runes qui pulsent, foyer, étincelles)
    return { src: '/assets/Icons/runic_forge_sheet.svg', frames: 8, className: 'entity-npc entity-runic-forge' }
  }
  if (cell.npc?.role === 'duelist') {
    // le Boutefeu : sa planche de quatre images (il respire, la mèche de sa bombe crépite)
    return { src: DUELIST.sprite, frames: 4, className: `entity-npc entity-artisan${cell.npcMark === 'done' ? ' is-done' : ''}` }
  }
  if (ARTISANS[cell.npc?.artisan]) {
    // un artisan : sa propre planche (en cage, il secoue ses barreaux)
    return { src: ARTISANS[cell.npc.artisan].sprite, frames: 4, className: 'entity-npc entity-artisan' }
  }
  if (cell.npc) {
    const isStaticPortrait = (cell.npc.portrait ?? '').endsWith('.svg')
    return {
      src: cell.npc.portrait ?? '',
      frames: isStaticPortrait ? 1 : 4,
      staticFit: isStaticPortrait,
      className: `${isStaticPortrait ? 'entity-npc entity-shrine' : 'entity-npc'}${cell.npcMark === 'done' ? ' is-done' : ''}`,
    }
  }
  if (cell.clue) {
    return { src: '/assets/Icons/event_clue.svg', frames: 1, staticFit: true, className: 'entity-clue' }
  }
  if (cell.lever) {
    const activated = cell.leverActivated
    const justAct = leverJustActivated.has(cell.lever.id)
    const justRst = leverJustReset.has(cell.lever.id)
    return {
      src: activated
        ? '/assets/Icons/levier-actionne.png'
        : '/assets/Icons/levier-non-actionne.png',
      frames: 1,
      staticFit: true,
      className: 'entity-lever'
        + (activated ? ' activated' : '')
        + (justAct ? ' lever-just-activated' : '')
        + (justRst ? ' lever-just-reset' : ''),
    }
  }
  if (cell.resource) {
    if (cell.resource.type === 'tree') {
      return { src: '/assets/world/tree-' + biomeFor(mapId).name + '.png', frames: 1, className: 'entity-resource' }
    }
    const resSpr = MAP_RESOURCE_SPRITES[cell.resource.type] ?? { src: '/assets/Environment/Props/Animated/Pan_03-Sheet.png', frames: 12 }
    return {
      src: resSpr.src,
      frames: resSpr.frames,
      crop: resSpr.crop,
      // (un tertre se devine à peine, tant qu'une chasse au trésor ne l'a pas révélé)
      className: cell.resource.type === 'mound' ? `entity-resource entity-mound${cell.resource.revealed ? ' is-revealed' : ''}` : 'entity-resource',
    }
  }
  if (cell.trap && cell.trap.type === 'spike') {
    return {
      src: TRAP_TYPES[cell.trap.type]?.icon ?? TRAP_TYPES.spike.icon,
      frames: 1,
      staticFit: true,
      className: `entity-trap trap-${cell.trap.type}`,
    }
  }
  if (cell.chestFxFrame != null) {
    return {
      src: chestArt(cell.chestReward, '-opening'),
      frames: 8,
      frame: cell.chestFxFrame,
      className: 'entity-chest opening',
    }
  }
  if (cell.chest) {
    // une bourse posée là : quelques pièces, pas un coffre
    if (cell.chest.purse) return { src: MAP_PURSE_SPRITE, frames: 8, className: 'entity-chest entity-purse' }
    return {
      src: chestArt(cell.chest.reward),
      frames: 1,
      frame: 0,
      className: 'entity-chest',
    }
  }
  if (cell.lootBag) {
    return {
      src: '/assets/Icons/loot_bag.svg',
      frames: 1,
      frame: 0,
      className: 'entity-chest',
    }
  }
  if (cell.hasPortal) {
    return {
      src: MAP_PORTAL_SPRITES.secret,
      frames: 8,
      className: cell.portalHell ? 'entity-portal hell' : 'entity-portal secret',
    }
  }
  if (cell.hasBackPortal) {
    return {
      src: MAP_PORTAL_SPRITES.back,
      frames: 8,
      className: 'entity-portal return',
    }
  }
  if (cell.hasCampPortal) {
    return {
      src: MAP_PORTAL_SPRITES.back,
      frames: 8,
      className: 'entity-portal camp',
    }
  }
  if (cell.isExit) {
    return {
      src: MAP_PORTAL_SPRITES.back,
      frames: 8,
      className: 'entity-portal exit',
    }
  }
  return null
}

/** Ce qui bouge tout seul sur une carte, hors monstres : les rochers et les salves de flèches. */
function hazardsOf(mapState) {
  const hazards = []
  for (const trap of mapState?.traps ?? []) {
    if (trap.type === 'boulder' && trap.boulder) {
      hazards.push({ kind: 'boulder', id: trap.id, x: trap.boulder.x, y: trap.boulder.y, ...trap.dir, falling: Boolean(trap.boulder.falling) })
    }
    if (trap.type === 'arrow' && trap.volley) {
      hazards.push({ kind: 'lane', ...trap.from, ...trap.dir, length: trap.length, warning: trap.volley.step < 0 })
      for (const arrow of trap.volley.arrows) {
        hazards.push({ kind: 'arrow', id: trap.id + ':' + arrow.index, x: arrow.x, y: arrow.y, ...trap.dir })
      }
    }
  }
  return hazards
}

const caveHazards = computed(() => hazardsOf(activeMapState.value))
/** Les dernières explosions de la carte : la carte anime celles qu'elle n'a pas encore vues. */
const caveBlasts = computed(() => activeMapState.value?.blasts ?? [])
/** Ce qui vient d'arriver aux obstacles (un pont qui s'abaisse, un rocher poussé…) : la carte l'anime. */
const caveFx = computed(() => activeMapState.value?.fx ?? [])

/*
 * Outils et bombes : les bruitages et l'outil levé suivent l'état de la carte, pas le bouton pressé.
 * Tout le monde entend et voit donc la même chose — celui qui frappe, son allié à côté, l'invité.
 */
const HEARING_RANGE = 10
/** Le bruit de ce qui arrive à un obstacle (voir `mapState.fx` dans le moteur) : un ou deux sons à la suite. */
const OBSTACLE_SOUNDS = {
  clear: (fx) => (fx.how === 'fire' ? ['burn'] : fx.type === 'mound' ? ['dig', 'sparkle'] : ['brambles', 'web'].includes(fx.type) ? ['cut'] : fx.type === 'grate' ? ['grind', 'slam'] : ['rubble']),
  open: (fx) => (fx.type === 'bridge' ? ['plank', 'plank'] : fx.type === 'drawbridge' ? ['grind', 'slam'] : fx.type === 'slab' ? ['slam', 'grind'] : fx.type === 'secret_wall' ? ['grind', 'slam'] : fx.type === 'rune_door' ? ['sparkle', 'grind'] : ['flame']),
  // un bloc glisse (la rune le ramène dans un souffle), une plaque s'enfonce, un coffre sort du sol
  slide: (fx) => (fx.how === 'reset' ? ['whoosh'] : ['scrape']),
  press: (fx) => (fx.down ? ['click'] : []),
  rise: ['rumble', 'sparkle'],
  rune: ['sparkle'],
  shove: ['roll'],
  plank: ['plank'],
  fire: ['flame'],
  key: ['sparkle'],
  push: ['roll'],
  snap: ['snap'],
  lift: ['whoosh'],
}
/** Ce qu'on connaissait de la carte au dernier passage : de quoi reconnaître ce qui vient de changer. */
let mapNoiseSeen = null

const mapNoiseKey = computed(() => {
  const state = activeMapState.value
  if (!run.value || !state || !hero.value || hero.value.phase === 'hub') return ''
  const resources = (state.resources ?? []).map((entry) => `${entry.x},${entry.y},${entry.hits ?? 0},${entry.charges}`).join(';')
  const bombs = (state.bombs ?? []).map((entry) => `${entry.id},${entry.fuse}`).join(';')
  const blasts = (state.blasts ?? []).map((entry) => entry.id).join(';')
  const asleep = (state.enemies ?? []).filter((entry) => entry.alive && entry.asleep).map((entry) => entry.id).join(';')
  return `${hero.value.mapId}#${resources}#${bombs}#${blasts}#${asleep}#${state.fxSeq ?? 0}`
})

function withinEarshot(at) {
  const here = hero.value?.position
  return Boolean(here && at) && Math.abs(at.x - here.x) + Math.abs(at.y - here.y) <= HEARING_RANGE
}

watch(mapNoiseKey, (key) => {
  const state = activeMapState.value
  if (!key || !state) {
    mapNoiseSeen = null
    return
  }
  const before = mapNoiseSeen
  const mapId = hero.value.mapId
  mapNoiseSeen = {
    mapId,
    resources: new Map((state.resources ?? []).map((entry) => [`${entry.x},${entry.y}`, { hits: entry.hits ?? 0, charges: entry.charges }])),
    bombs: new Map((state.bombs ?? []).map((entry) => [entry.id, entry.fuse])),
    blasts: new Set((state.blasts ?? []).map((entry) => entry.id)),
    asleep: new Set((state.enemies ?? []).filter((entry) => entry.alive && entry.asleep).map((entry) => entry.id)),
    fx: state.fxSeq ?? 0,
  }
  // (une carte où l'on vient d'arriver : rien n'y « vient de se passer »)
  if (!before || before.mapId !== mapId) return
  const quiet = Boolean(heroCombat.value)

  // un coup d'outil : son bruit, l'outil que lève celui qui l'a porté ; le dernier libère le butin
  for (const resource of state.resources ?? []) {
    const known = before.resources.get(`${resource.x},${resource.y}`)
    if (!known || (resource.hits ?? 0) <= known.hits) continue
    const table = WORK_TABLE[resource.type]
    const striker = run.value.players[resource.by]
    const tier = striker?.tools?.[table?.tool] ?? 0
    if (striker && tier > 0) {
      toolSwings[resource.by] = {
        src: TOOLS[table.tool].icon(tier),
        start: performance.now(),
        dx: Math.sign(resource.x - striker.position.x),
        dy: Math.sign(resource.y - striker.position.y),
      }
    }
    if (quiet || !(resource.by === heroId.value || withinEarshot(resource))) continue
    playSfx(tier > 0 ? (table?.sound ?? 'pick') : 'cut')
    // (un obstacle qui cède a son propre bruit, plus bas)
    if (known.charges > 0 && resource.charges <= 0 && !table?.obstacle && !table?.buried) window.setTimeout(() => playSfx('harvest'), 140)
  }

  // un obstacle cède, un pont s'abaisse, un rocher roule : chacun son bruit
  for (const fx of state.fx ?? []) {
    if (fx.id <= before.fx || quiet || !withinEarshot(fx)) continue
    const sounds = OBSTACLE_SOUNDS[fx.kind]
    const list = typeof sounds === 'function' ? sounds(fx) : sounds
    ;(list ?? []).forEach((name, index) => window.setTimeout(() => playSfx(name), index * 320))
  }

  // une mèche : elle s'allume, puis chaque seconde la raccourcit
  for (const bomb of state.bombs ?? []) {
    if (quiet || !withinEarshot(bomb)) continue
    const fuse = before.bombs.get(bomb.id)
    if (fuse === undefined) playSfx('fuse')
    else if (bomb.fuse < fuse) playSfx('fuse_tick')
  }

  // une explosion : tout le monde l'entend sur la carte ; celui qu'elle souffle le sent passer
  for (const blast of state.blasts ?? []) {
    if (before.blasts.has(blast.id)) continue
    if (!quiet) {
      playSfx('boom')
      if (blast.broken?.length || blast.walls?.length) window.setTimeout(() => playSfx('rubble'), 200)
      // un mur qui tient : l'explosion sonne dessus comme sur du métal
      if (blast.bounced?.length) window.setTimeout(() => playSfx('ricochet'), 90)
    }
    const mine = (blast.hurt ?? []).find((entry) => entry.pid === heroId.value)
    if (!mine) continue
    triggerDamageFlash()
    playUiSound(UI_SOUND_BANK.hurt, 0.35)
    if (mine.fell) {
      // elle l'a tué là où il se tenait : seul, il a repris plus loin
      syncMapPlayerToRun()
      announceMapDeath('blast', Boolean(mine.dead))
    } else {
      setInfo(`Explosion ! −${mine.hpLost} PV`)
    }
  }

  // le bruit a réveillé un dormeur
  if (!quiet) {
    const woken = (state.enemies ?? []).some((enemy) => enemy.alive && !enemy.asleep && before.asleep.has(enemy.id) && withinEarshot(enemy))
    if (woken) window.setTimeout(() => playSfx('startle'), 120)
  }
})

/**
 * Les cases de la carte `map` telles que les voit le personnage `viewerId` : sa position, ce qu'il a
 * découvert. `interactive` : c'est la carte du héros de cet appareil, avec ses repères (cible choisie,
 * PNJ encore à voir, coffre qui s'ouvre) ; faux pour la carte qu'un joueur à terre regarde par les
 * yeux d'un allié.
 */
/** Les images des obstacles à mécanisme : `frames` côte à côte, l'état choisit laquelle. */
const GEAR_SPRITES = {
  bridge: { src: '/assets/sprites/obstacles/bridge', frames: 4, ways: true },
  drawbridge: { src: '/assets/sprites/obstacles/drawbridge', frames: 4, ways: true },
  rope: { src: '/assets/sprites/obstacles/rope', frames: 3, ways: true },
  dark: { src: '/assets/sprites/obstacles/dark.svg', frames: 4 },
  brazier: { src: '/assets/sprites/obstacles/brazier.svg', frames: 4 },
  rune_door: { src: '/assets/sprites/obstacles/rune_door.svg', frames: 4 },
  slab: { src: '/assets/sprites/obstacles/slab.svg', frames: 3 },
  plate: { src: '/assets/sprites/obstacles/plate.svg', frames: 2 },
  // les plaques d'une énigme de blocs : la ronde (un bloc, ou quelqu'un à plusieurs), la carrée (un bloc seulement)
  plate_round: { src: '/assets/sprites/obstacles/plate_round.svg', frames: 2 },
  plate_heavy: { src: '/assets/sprites/obstacles/plate_heavy.svg', frames: 2 },
  // un mur à mécanisme, une fois ouvert : il affleure le sol
  sill: { src: '/assets/sprites/obstacles/secret_sill.svg', frames: 1 },
  rock: { src: '/assets/sprites/obstacles/rock.svg', frames: 1 },
  ford: { src: '/assets/sprites/obstacles/ford_done.svg', frames: 1 },
}

/**
 * Ce que la carte doit dessiner des obstacles à mécanisme d'une case : pour chacun son image, l'état
 * où il est, et le sens d'un pont ('h' : on le traverse de gauche à droite, 'v' : de haut en bas).
 */
function gearViews(mapState, gears, ford, x, y) {
  const walk = (cx, cy) => ['.', OBSTACLE_TILE, GATE_TILE].includes(mapState.tiles?.[cy]?.[cx])
  const way = walk(x - 1, y) || walk(x + 1, y) ? 'h' : 'v'
  const views = []
  if (ford?.cleared) views.push({ kind: 'ford', id: ford.id, open: true, ...GEAR_SPRITES.ford })
  // (la dalle se dessine sous le rocher qui la cale)
  for (const gear of [...gears].sort((a, b) => (a.kind === 'plate' ? -1 : 0) - (b.kind === 'plate' ? -1 : 0))) {
    const puzzlePlate = gear.kind === 'plate' && Boolean(gear.puzzle)
    // (fermé, le mur à mécanisme est un mur comme les autres : rien à dessiner par-dessus)
    const sill = gear.kind === 'secret_wall' && gear.open
    const art = sill ? GEAR_SPRITES.sill : puzzlePlate ? GEAR_SPRITES[gear.heavy ? 'plate_heavy' : 'plate_round'] : GEAR_SPRITES[gear.kind]
    if (!art) continue
    const paid = gear.kind === 'bridge' ? Object.values(gear.paid ?? {}).reduce((sum, value) => sum + value, 0) / Math.max(1, Object.values(gear.cost ?? {}).reduce((sum, value) => sum + value, 0)) : 0
    views.push({
      kind: sill ? 'sill' : gear.kind,
      id: gear.id,
      open: Boolean(gear.open),
      broken: Boolean(gear.broken),
      src: art.ways ? `${art.src}_${way}.svg` : art.src,
      frames: art.frames,
      // un pont en chantier : les planches déjà posées
      stage: gear.open ? 2 : paid >= 0.6 ? 2 : paid > 0 ? 1 : 0,
      // une porte runique dont la clé est gagnée : ses runes s'éveillent
      warm: gear.kind === 'rune_door' && Boolean(mapState.runeKey),
      // une dalle qu'un rocher cale
      down: puzzlePlate ? Boolean(gear.down) : gear.kind === 'plate' && (mapState.obstacles ?? []).some((entry) => entry.kind === 'rock' && entry.set && entry.x === x && entry.y === y),
    })
  }
  return views
}

/** Le bloc d'une case : { kind, seated } — `seated` quand il enfonce une plaque — ou null. */
function blockView(mapState, x, y) {
  const block = (mapState.blocks ?? []).find((entry) => entry.x === x && entry.y === y)
  if (!block) return null
  return { kind: block.kind, seated: (mapState.obstacles ?? []).some((entry) => entry.kind === 'plate' && entry.puzzle && entry.x === x && entry.y === y) }
}

function buildMapCells(map, mapState, viewerId, { interactive = true } = {}) {
  const viewer = run.value.players[viewerId]
  const px = viewer.position.x
  const py = viewer.position.y
  const rows = []
  const fx = interactive ? openedChestFx.value : null
  // les monstres que ce joueur distingue : la nuit et la brume épaisse cachent ceux qui sont loin
  const inSight = new Set(mapState.enemies.filter((entry) => entry.alive && enemyInSight(run.value, viewerId, entry)).map((entry) => entry.id))
  const brokenWalls = new Set((mapState.brokenWalls ?? []).map(([wx, wy]) => toKey(wx, wy)))
  // les énigmes de blocs : leur dallage, leur rune (elle bat dès qu'un bloc a quitté sa place), leurs blocs
  const grooves = new Map()
  for (const rock of mapState.obstacles ?? []) {
    if (rock.kind !== 'rock' || rock.set || !Array.isArray(rock.lane)) continue
    for (let i = rock.at; i < rock.lane.length; i++) {
      const cell = rock.lane[i]
      const ends = [i > rock.at && rock.lane[i - 1], rock.lane[i + 1]].filter(Boolean)
      grooves.set(toKey(cell.x, cell.y), ends.map(end => [end.x - cell.x, end.y - cell.y]))
    }
  }
  const paved = new Set()
  const runes = new Map()
  for (const puzzle of mapState.puzzles ?? []) {
    for (const [ax, ay] of puzzle.area ?? []) paved.add(toKey(ax, ay))
    const astray = !puzzle.solved && (mapState.blocks ?? []).some((block) => block.puzzle === puzzle.id && (block.x !== block.home[0] || block.y !== block.home[1]))
    if (puzzle.rune) runes.set(toKey(puzzle.rune[0], puzzle.rune[1]), astray ? 'warm' : 'cold')
  }

  for (let y = 0; y < map.height; y += 1) {
    for (let x = 0; x < map.width; x += 1) {
      const rawTile = mapState.tiles?.[y]?.[x] ?? map.tiles[y]?.[x] ?? '#'
      // un mur de herse abattu, un obstacle debout : pour le décor c'est toujours du sol, on les dessine par-dessus
      const ground = rawTile === GATE_TILE || rawTile === OBSTACLE_TILE ? '.' : rawTile
      const discovered = isTileDiscovered(run.value, viewerId, map.id, x, y)
      // les obstacles à mécanisme de la case (pont, pont-levis, galerie obscure, brasero, porte, rocher, dalle…)
      const gears = (mapState.obstacles ?? []).filter((entry) => entry.x === x && entry.y === y)
      const ford = (mapState.resources ?? []).find((entry) => entry.type === 'ford' && entry.x === x && entry.y === y) ?? null
      // sous un pont ou un gué, l'eau reste de l'eau : le pont est dessiné par-dessus
      const tile = ford || gears.some((entry) => OBSTACLES[entry.kind]?.closed === '~') ? '~' : ground
      const enemyHere = discovered ? enemyAtPosition(run.value, x, y, map.id) : null
      const enemy = enemyHere && inSight.has(enemyHere.id) ? enemyHere : null
      const npc = discovered ? mapState.npcs.find((entry) => entry.x === x && entry.y === y) : null
      const resource = discovered
        ? mapState.resources.find((entry) => entry.charges > 0 && entry.x === x && entry.y === y)
        : null
      const chest = discovered ? mapState.chests.find((entry) => !entry.opened && entry.x === x && entry.y === y) : null
      const lootBag = discovered && (mapState.lootBags ?? []).some((bag) => bag.x === x && bag.y === y)
      // un mur fissuré (encore debout, ou tombé : il reste des gravats), un tonneau de poudre, une mèche qui brûle
      const crack = discovered ? (mapState.cracks ?? []).find((entry) => entry.x === x && entry.y === y) : null
      const barrel = discovered && (mapState.barrels ?? []).some((entry) => entry.x === x && entry.y === y)
      const bomb = discovered ? (mapState.bombs ?? []).find((entry) => entry.x === x && entry.y === y) : null
      // un indice de la chasse au trésor, pas encore ramassé
      const clue = discovered && mapState.event?.kind === 'treasure' ? (mapState.event.clues.find((entry) => !entry.found && entry.x === x && entry.y === y) ?? null) : null
      const trap = discovered ? mapState.traps?.find((entry) => !entry.triggered && entry.x === x && entry.y === y) : null
      const snareTrap = discovered ? mapState.traps?.find((entry) => entry.type === 'snare' && entry.triggered && entry.x === x && entry.y === y) : null
      const snare = !snareTrap ? null : snareTrap.holding ? 'closed' : 'spent'
      // la case où tombe le mur d'une herse : 'armed' (pas encore tombé), 'closed', 'opening' (il tremble), 'spent'
      const gateTrap = discovered ? mapState.traps?.find((entry) => entry.type === 'gate' && entry.gate?.x === x && entry.gate?.y === y) : null
      // la herse d'une réserve (défi à plusieurs) : baissée ('closed') ou levée ('spent')
      const coop = mapState.coop ?? null
      const coopGate = discovered && coop && coop.gate.x === x && coop.gate.y === y
      const gate = coopGate ? (coop.open ? 'spent' : 'closed') : !gateTrap ? null : gateTrap.closed ? (gateTrap.opening ? 'opening' : 'closed') : gateTrap.triggered ? 'spent' : 'armed'
      // sa dalle, bien visible celle-là : 'down' quand quelqu'un s'y tient
      const coopPlate = discovered && coop?.plate && coop.plate.x === x && coop.plate.y === y
        ? (Object.values(run.value.players).some((player) => !player.away && !player.dead && player.phase !== 'hub' && player.mapId === map.id && player.position?.x === x && player.position?.y === y) ? 'down' : 'up')
        : null
      const isExit = discovered && mapState.exit?.x === x && mapState.exit?.y === y
      const hasPortal =
        discovered &&
        mapState.secretPortal &&
        mapState.secretPortalRevealed &&
        mapState.secretPortal.x === x &&
        mapState.secretPortal.y === y
      const hasBackPortal = discovered && mapState.backPortal && mapState.backPortal.x === x && mapState.backPortal.y === y
      const hasCampPortal = discovered && mapState.campPortal && mapState.campPortal.x === x && mapState.campPortal.y === y
      const hasChestFx =
        fx &&
        fx.mapId === map.id &&
        fx.x === x &&
        fx.y === y &&
        typeof fx.startTick === 'number' &&
        mapAnimTick.value - fx.startTick <= 8
      const chestFxFrame = hasChestFx ? Math.max(0, Math.min(7, mapAnimTick.value - fx.startTick)) : null

      const inAgro =
        discovered &&
        ground === '.' &&
        mapState.enemies.some((e) => {
          if (!e.alive || !inSight.has(e.id)) return false
          const adx = Math.abs(x - e.x)
          const ady = Math.abs(y - e.y)
          return adx + ady === 1
        })

      const lever = discovered
        ? [...(map?.levers ?? []), ...(mapState.cacheLevers ?? []), ...(mapState.coop?.levers ?? []), ...(mapState.obstacleLevers ?? [])].find((l) => l.x === x && l.y === y) ?? null
        : null
      const leverActivated = lever ? (mapState.levers?.[lever.id] ?? false) : false
      const justOpened = interactive && leverOpenedWalls.has(`${x},${y}`)

      const cell = {
        id: toKey(x, y),
        x,
        y,
        tile,
        discovered,
        enemy,
        npc,
        npcMark: npc && interactive ? npcStatus(npc) : null,
        targeted: interactive && targetedCellKey.value === toKey(x, y),
        // la télékinésie attend qu'on choisisse : ce qu'elle peut saisir luit en violet
        lift: interactive && telekinesisPick.value && (fieldSkillView.value?.targets ?? []).some((target) => target.x === x && target.y === y),
        resource,
        // la récolte de la ressource : les coups d'outil qu'elle a reçus (à animer), son avancée de 0 à 1, si
        // quelqu'un y travaille ; la couleur de ses éclats
        work: resource
          ? { hits: resource.hits ?? 0, progress: Math.min(1, Number(resource.progress) || 0), busy: Boolean(resource.workers?.length), crits: resource.crits ?? 0, chips: WORK_TABLE[resource.type]?.chips ?? [200, 190, 170] }
          : null,
        crack: crack ? (crack.broken ? 'broken' : 'standing') : null,
        // un mur ordinaire qu'une bombe a abattu : du sol, avec ses gravats
        rubble: discovered && ground === '.' && brokenWalls.has(toKey(x, y)),
        // les obstacles à mécanisme, la dalle d'abord (elle est au sol) ; un gué comblé
        gears: discovered ? gearViews(mapState, gears, ford, x, y) : [],
        groove: discovered && grooves.get(toKey(x, y)),
        paved: discovered && paved.has(toKey(x, y)),
        rune: discovered ? (runes.get(toKey(x, y)) ?? null) : null,
        block: discovered ? blockView(mapState, x, y) : null,
        barrel,
        bomb: bomb ? { fuse: bomb.fuse, barrel: Boolean(bomb.barrel) } : null,
        chest,
        clue,
        trap,
        // jet de flammes : 'idle', 'warn' (il rougeoie) ou 'fire' ; dalle de herse ; mur de herse
        flame: trap?.type === 'flame' ? (trap.phase ?? 'idle') : null,
        plate: trap?.type === 'gate' || trap?.type === 'boulder' || trap?.type === 'snare' || trap?.type === 'arrow',
        // un piège à mâchoires déjà refermé : 'closed' (il tient quelqu'un) ou 'spent' (ouvert, inoffensif)
        snare,
        // un coffre de récompense qu'une colonne de lumière signale (même là où l'on ne voit pas encore)
        beacon: mapState.chests.some((entry) => !entry.opened && entry.beacon && entry.x === x && entry.y === y),
        coopPlate,
        gate,
        blocked: rawTile === GATE_TILE,
        isExit,
        hasPortal,
        portalHell: Boolean(hasPortal && mapState.secretPortal.hell),
        hasBackPortal,
        hasCampPortal,
        chestFxFrame,
        chestReward: hasChestFx && fx.reward,
        player: px === x && py === y,
        inAgro,
        lever,
        leverActivated,
        justOpened,
      }
      cell.lootBag = lootBag
      cell.sprite = buildMapCellSprite(cell, map.id)
      rows.push(cell)
    }
  }

  return rows
}

const mapCells = computed(() => (run.value && activeMap.value && activeMapState.value ? buildMapCells(activeMap.value, activeMapState.value, heroId.value) : []))

/*
 * Les pièges s'entendent quand on est près : le souffle d'un jet de flammes qui s'allume à quatre
 * cases ou moins, le fracas d'un mur de herse qui tombe sur la carte (déclenché par un allié aussi).
 */
const trapSoundKey = computed(() => {
  if (!run.value || !hero.value || heroCombat.value || hero.value.phase === 'hub') return ''
  const { x, y } = hero.value.position
  const parts = []
  for (const trap of activeMapState.value?.traps ?? []) {
    if (trap.type === 'flame' && trap.phase === 'fire' && Math.abs(trap.x - x) + Math.abs(trap.y - y) <= 4) parts.push(`f:${trap.id}`)
    if (trap.type === 'gate' && trap.closed) parts.push(`g:${trap.id}`)
    if (trap.type === 'boulder' && trap.boulder && !trap.boulder.falling) parts.push(`r:${trap.id}:${trap.boulder.x},${trap.boulder.y}`)
  }
  const coop = activeMapState.value?.coop
  if (coop) parts.push(coop.open ? 'c:open' : 'c:closed')
  return `${hero.value.mapId}|${parts.join(',')}`
})

watch(trapSoundKey, (key, before) => {
  const [mapId, list = ''] = key.split('|')
  const [mapBefore, listBefore = ''] = (before ?? '').split('|')
  if (!key || mapId !== mapBefore) return
  const old = new Set(listBefore.split(','))
  const fresh = list.split(',').filter((part) => part && !old.has(part))
  if (fresh.some((part) => part.startsWith('f:'))) playSfx('flame')
  if (fresh.some((part) => part.startsWith('r:'))) playSfx('roll')
  // le mur qu'on vient de faire tomber soi-même a déjà fait son bruit (announceTrap)
  if (fresh.some((part) => part.startsWith('g:')) && !infoMessage.value.startsWith('Herse')) playSfx('slam')
  // la herse d'une réserve : elle grince en se levant, claque en retombant (pas de bruit en arrivant sur la carte)
  if (listBefore.includes('c:') && fresh.includes('c:open')) playSfx('grind')
  if (listBefore.includes('c:') && fresh.includes('c:closed')) playSfx('slam')
})

function itemIcon(item) {
  if (!item) {
    return '/assets/Icons/backpack.png'
  }
  if (item.kind === 'consumable') {
    if (item.effect === 'mana_60') {
      return '/assets/Icons/mana_potion.png'
    }
    if (item.effect === 'heal_80') {
      return '/assets/Icons/potion_de_soin_majeure.png'
    }
    if (item.effect === 'heal_45_mana_35') {
      return '/assets/Icons/kit-de-recuperation.png'
    }
    if (item.effect === 'heal_50') {
      return '/assets/Icons/life_potion.png'
    }
    if (item.effect === 'buff_crit') {
      return '/assets/Icons/huile-focus.png'
    }
    if (item.effect === 'buff_resistance') {
      return '/assets/Icons/tonique-de-resistance.png'
    }
    if (item.effect === 'buff_damage') {
      return '/assets/Icons/fiole-de-furie.png'
    }
    if (item.effect === 'cleanse_and_guard') {
      return '/assets/Icons/orbe_de_clarte.png'
    }
    if (item.effect === 'vision_boost' || item.effect === 'torch') {
      return '/assets/Icons/torche-runique.png'
    }
    if (item.effect === 'campfire') {
      return '/assets/Icons/firecamp.png'
    }
    // un consommable sans icône attitrée garde celle que lui donne sa recette ; à défaut, une potion
    return item.icon || '/assets/Icons/potion.png'
  }
  if (item.kind === 'equipment' && GEAR_BY_ID[item.gearId]?.icon) return GEAR_BY_ID[item.gearId].icon
  if (isWeapon(item)) {
    // une icône par type d'arme : on voit d'un coup d'œil ce qu'on peut manier
    return WEAPON_TYPES[item.weaponType]?.icon ?? WEAPON_TYPES.sword.icon
  }
  if (item.kind === 'equipment' && item.slot === 'armor') {
    return '/assets/Icons/gear/armor.png'
  }
  if (item.kind === 'equipment' && item.slot === 'trinket') {
    return '/assets/Icons/gear/trinket.png'
  }
  return item.icon || '/assets/Icons/backpack.png'
}

function rarityColor(rarity) {
  return RARITIES[rarity]?.color || '#fff'
}

function itemAffixes(item) {
  if (item?.kind === 'spirit_stone' && !item.identified) {
    return []
  }
  const affixes = [...(item?.affixes ?? [])]
  const sockets = item?.sockets ?? []
  if (sockets.length > 0) {
    const filled = sockets.filter(Boolean).length
    affixes.push(`⛋ Emplacements de pierre d'esprit : ${filled}/${sockets.length}`)
  }
  for (const socket of sockets) {
    if (!socket) continue
    affixes.push(`✧ ${socket.name} : ${(socket.affixes ?? []).join(', ')}`)
  }
  return affixes
}

function combatLogClasses(entry) {
  const text = entry.toLowerCase()
  const playerName = hero.value?.name?.toLowerCase?.() ?? ''
  return {
    'log-player': text.includes('tu ') || (playerName && text.includes(playerName)),
    'log-enemy': text.includes('boss') || text.includes('ennemi') || text.includes('esquive ton attaque'),
    'log-damage': text.includes('degats') || text.includes('frappe:') || text.includes('subit'),
    'log-received': text.includes('te blesse') || text.includes('frappe:') || text.includes('tu es renverse'),
    'log-crit': text.includes('critique'),
    'log-heal': text.includes('récupère') || text.includes('vole') || text.includes('potion'),
    'log-status':
      text.includes('debuff') ||
      text.includes('ralentissement') ||
      text.includes('renverse') ||
      text.includes('desorientation') ||
      text.includes('affaiblissement') ||
      text.includes('étourdi') ||
      text.includes('dort') ||
      text.includes('peur') ||
      text.includes('téléporte') ||
      text.includes('sommeil'),
    'log-buff':
      text.includes('buff') ||
      text.includes('bouclier') ||
      text.includes('garde') ||
      text.includes('renforcé') ||
      text.includes('renforcee') ||
      text.includes('prépare') ||
      text.includes('prochain combat') ||
      text.includes('chaque combat'),
  }
}

function setInfo(message) {
  if (!message || message === infoMessage.value) return
  // Les actions contextuelles peuvent être périmées à l’arrivée de la réponse de l’hôte.
  if (/^(?:Case bloqu|Aucune? (?:PNJ|objet interactif|ressource|coffre) à proximité|Rien à faire ici|Impossible de se déplacer en combat)/iu.test(message)) return
  locationToast.value = ''
  infoMessage.value = message
  infoGains.value = []
  if (infoTimer.value) {
    window.clearTimeout(infoTimer.value)
  }
  infoTimer.value = window.setTimeout(() => {
    infoMessage.value = ''
  }, 2600)
}

/** Annonce des matériaux gagnés sur la ligne d'information : une pastille par matériau, sans arrêter le jeu. */
function showGains(gains) {
  const total = new Map()
  for (const gain of gains) total.set(gain.material, (total.get(gain.material) ?? 0) + gain.quantity)
  if (!total.size) return
  locationToast.value = ''
  infoMessage.value = ''
  infoGains.value = [...total].map(([material, quantity]) => ({ key: material, quantity, label: MATERIAL_LABELS[material] ?? material, style: materialIconStyle(material) }))
  if (infoTimer.value) {
    window.clearTimeout(infoTimer.value)
  }
  infoTimer.value = window.setTimeout(() => {
    infoGains.value = []
  }, 2600)
}

function refreshHistory() {
  if (!dbReady.value) {
    return
  }
  runHistory.value = listRunHistory(8)
}

function refreshCampaigns() {
  campaigns.value = dbReady.value ? listCampaigns() : []
}

function formatPlayTime(ms) {
  const minutes = Math.floor((Number(ms) || 0) / 60000)
  if (minutes < 1) return ''
  if (minutes < 60) return `${minutes} min`
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`
}

/** Ce que l'écran-titre montre d'une campagne, à partir de son résumé (campaignSummary). */
function campaignCard(summary, { id = null, savedAt = null } = {}) {
  return {
    id,
    title: summary?.title || 'Campagne',
    players: (summary?.players ?? []).map((player) => ({ ...player, className: classDisplayName(player.classId) })),
    difficultyLabel: summary?.difficultyLabel ?? '',
    where: summary?.atCamp ? 'Au campement' : (summary?.mapName ?? ''),
    playTime: formatPlayTime(summary?.playTimeMs),
    savedAt,
    isTutorial: Boolean(summary?.isTutorial),
    ended: summary?.ended ?? null,
    // plusieurs personnages : c'est une campagne jouée à plusieurs
    coop: (summary?.players ?? []).length > 1,
  }
}

const campaignCards = computed(() =>
  campaigns.value.map((entry) => campaignCard(entry.summary, { id: entry.id, savedAt: entry.updatedAt })),
)
/** Le tutoriel a son propre emplacement, qui ne compte pas. */
const campaignSlotsFull = computed(() => campaigns.value.filter((entry) => !entry.summary?.isTutorial).length >= MAX_CAMPAIGNS)

const STORAGE_FULL_NOTICE =
  'La mémoire de l’appareil est pleine : la dernière partie n’a pas pu être enregistrée. Exporte-la depuis « Campagnes », puis efface une campagne.'
let storageWarnedAt = 0

/** Appelé après chaque écriture d'une campagne sur l'appareil : réussie ou refusée. */
function noteStorage(stored) {
  if (stored) {
    if (titleNotice.value === STORAGE_FULL_NOTICE) titleNotice.value = ''
    return
  }
  titleNotice.value = STORAGE_FULL_NOTICE
  if (run.value && Date.now() - storageWarnedAt > 60000) {
    storageWarnedAt = Date.now()
    setInfo('Mémoire de l’appareil pleine : la partie n’est plus enregistrée.')
  }
}

// retour à l'écran-titre, d'où qu'il vienne : plus de campagne en cours, la liste est relue
watch(
  () => run.value,
  (current, previous) => {
    if (!current) {
      currentCampaignId.value = null
      // retour à l'écran-titre : le salon se ferme, l'invité quitte la partie
      if (hostSession) closeRoom()
      if (guestSession) leaveGuestGame('', previous)
      coop.localPid = null
      coop.roomOpen = false
      flushDatabase()
      refreshCampaigns()
    }
  },
  { flush: 'sync' },
)

function closeMetaModals() {
  fieldSheetOpen.value = false
  inventoryModalOpen.value = false
  skillsModalOpen.value = false
  passivesModalOpen.value = false
  characteristicsModalOpen.value = false
  sideSheetOpen.value = false
  systemMenuOpen.value = false
  riddleModal.value = null
  riddleFeedbackModal.value = null
  lootModal.value = null
  portalConfirmModal.value = null
  stopNpcDialogueAnimation()
  npcDialogueText.value = ''
  clearLootModalTimer()
}

function persistRun() {
  if (!run.value || !dbReady.value || coop.role === 'guest') {
    // un invité n'enregistre pas : la campagne vit chez l'hôte
    return
  }

  if (run.value.gameOver && !run.value.metadata.loggedInHistory) {
    logRun({
      difficulty: run.value.metadata.difficulty,
      classId: hero.value.classId,
      level: hero.value.level,
      result: run.value.hardcoreDeath ? 'hardcore_death' : run.value.victory ? 'victory' : 'retired',
      note: run.value.victory
        ? 'Faille scellee.'
        : run.value.hardcoreDeath
          ? 'Mort definitive.'
          : 'Run terminee.',
      party: run.value.playerOrder.map((id) => {
        const { name, classId, level } = run.value.players[id]
        return { name, classId, level }
      }),
    })
    run.value.metadata.loggedInHistory = true
  }

  currentCampaignId.value ??= newCampaignId()
  if (run.value.hardcoreDeath) {
    // la mort définitive n'efface que cette campagne
    deleteCampaign(currentCampaignId.value)
  } else {
    // en mémoire tout de suite ; l'écriture sur l'appareil suit de peu (noteStorage en est averti)
    saveCampaign(currentCampaignId.value, run.value)
  }

  refreshHistory()
}

function stopMapPlayerMotion() {
  if (mapPlayerMotionTimer.value) {
    window.clearTimeout(mapPlayerMotionTimer.value)
    mapPlayerMotionTimer.value = null
  }
  mapPlayerVisual.walking = false
}

function syncMapPlayerToRun() {
  if (!run.value) {
    return
  }
  const current = hero.value.position
  mapPlayerVisual.x = current.x
  mapPlayerVisual.y = current.y
  mapPlayerVisual.walking = false
}

function animateMapPlayerMove(from, to) {
  stopMapPlayerMotion()
  const dx = to.x - from.x
  const dy = to.y - from.y
  if (Math.abs(dx) + Math.abs(dy) !== 1) {
    mapPlayerVisual.x = to.x
    mapPlayerVisual.y = to.y
    return
  }

  if (dx > 0) {
    mapPlayerVisual.facing = 'right'
  } else if (dx < 0) {
    mapPlayerVisual.facing = 'left'
  } else if (dy > 0) {
    mapPlayerVisual.facing = 'down'
  } else {
    mapPlayerVisual.facing = 'up'
  }

  mapPlayerVisual.x = from.x
  mapPlayerVisual.y = from.y
  mapPlayerVisual.walking = true
  window.requestAnimationFrame(() => {
    mapPlayerVisual.x = to.x
    mapPlayerVisual.y = to.y
  })
  mapPlayerMotionTimer.value = window.setTimeout(() => {
    mapPlayerVisual.walking = false
    mapPlayerMotionTimer.value = null
  }, heroStepMs.value)
}

function ensureMapAnimTicker() {
  if (mapAnimTimer.value) {
    return
  }
  mapAnimTimer.value = window.setInterval(() => {
    mapAnimTick.value += 1
  }, 120)
}

/** Le marchand ambulant de la carte vient de repartir (décidé par le moteur). */
function announceMerchantDeparture(npcId, npcName) {
  if (wanderingMerchantModal.value?.npcId === npcId) {
    wanderingMerchantModal.value = null
  }
  merchantArrivalModal.value = null
  merchantDepartedModal.value = { npcName }
  if (merchantDepartedAutoCloseTimer) clearTimeout(merchantDepartedAutoCloseTimer)
  merchantDepartedAutoCloseTimer = setTimeout(() => { merchantDepartedModal.value = null }, 5000)
}

/** Signale au joueur qu'un marchand ambulant se trouve sur la carte où il arrive. */
function announceMerchantOnMap(showArrival = true) {
  if (!run.value) return
  const mapState = currentMapState(run.value, heroId.value)
  const merchant = mapState.npcs.find((n) => n.role === 'wandering_merchant')
  if (!merchant) return
  if (showArrival) {
    merchantArrivalModal.value = { npcName: merchant.name }
    if (merchantArrivalAutoCloseTimer) clearTimeout(merchantArrivalAutoCloseTimer)
    merchantArrivalAutoCloseTimer = setTimeout(() => { merchantArrivalModal.value = null }, 9000)
  }
}

function showLocationToast(mapName, label = 'Vous êtes en', notice = false) {
  if (!isInHub.value) {
    infoMessage.value = ''
    infoGains.value = []
  }
  if (locationToastTimer) clearTimeout(locationToastTimer)
  locationToastLabel.value = label
  // un avis est une phrase, pas un nom de lieu : il s'écrit plus petit et plus large
  locationToastNotice.value = notice
  locationToast.value = mapName
  locationToastTimer = setTimeout(() => { locationToast.value = '' }, 3500)
}

/*
 * Le dernier monstre de la carte est tombé (voir noteMapCleared dans le moteur) : on l'annonce une
 * fois, sans rien bloquer, dès que l'écran est libre — combat et fenêtre de butin refermés. La
 * pastille « nettoyée » du cadre de la carte, elle, reste.
 */
const clearedNoticePending = ref(false)
const mapClearedView = computed(() => Boolean(run.value && activeMapState.value?.cleared && !activeMapState.value.enemies.some((enemy) => enemy.alive)))
watch(
  () => [hero.value?.mapId ?? '', Boolean(run.value && activeMapState.value?.cleared)],
  ([mapId, cleared], [previousMapId, wasCleared] = []) => {
    if (mapId !== previousMapId) clearedNoticePending.value = false
    else if (cleared && !wasCleared) clearedNoticePending.value = true
  },
)
watch(
  () => clearedNoticePending.value && !activeCombatView.value && !lootModal.value && !hero.value?.pendingLootModal && !hero.value?.levelUpModal,
  (ready) => {
    if (!ready) return
    clearedNoticePending.value = false
    showLocationToast('Plus aucun monstre ici', 'Zone nettoyée')
    playSfx('sparkle')
  },
)

function startNewGame() {
  if (campaignSlotsFull.value) {
    return
  }
  run.value = createRun({
    name: creation.name,
    classId: creation.classId,
    difficulty: creation.difficulty,
  })
  coop.localPid = null
  run.value.players[run.value.playerOrder[0]].device = deviceId()
  // Pour essayer les cartes en deux parties avant le jeu en réseau, en développement seulement :
  // avec « ?duo » dans l'adresse, la campagne reçoit un compagnon absent, donc des cartes agrandies.
  if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('duo')) {
    const companion = addPlayer(run.value, { name: 'Compagnon', classId: creation.classId === 'mage' ? 'warrior' : 'mage' })
    if (companion) companion.away = true
  }
  currentCampaignId.value = newCampaignId()
  syncMapPlayerToRun()
  npcOpen.value = false
  challengeModal.value = null
  twentyOneModal.value = null
  wanderingMerchantModal.value = null
  merchantArrivalModal.value = null
  merchantDepartedModal.value = null
  closeMetaModals()
  passivesModalOpen.value = true
  announceMerchantOnMap(false)
  persistRun()
  showLocationToast(activeMap.value?.name ?? '')
}

const TUTO_GUIDE_SPRITE = "/assets/Entities/Npc's/Wizzard/Idle/Idle-Sheet.png"

const TUTORIAL_WELCOME_PAGES = [
  "Bienvenue, aventurier ! Je suis le Guide Mystique. Cette chambre d'initiation va t'apprendre les bases du jeu, étape par étape.",
  "Pour te déplacer, utilise les touches Z Q S D (ou les flèches du clavier). Sur mobile, utilise les boutons fléchés à l'écran. Tu peux aussi cliquer sur une case voisine.",
  "Approche-toi d'une ressource ou d'un coffre pour interagir : F récolte une ressource, C ouvre un coffre. Sur mobile, le bouton E fait tout cela.",
  "Les PNJ (personnages non joueurs) apparaissent en jaune sur la carte. Approche-toi d'eux et appuie sur E pour leur parler : ils peuvent te soigner, te vendre des objets, te poser des énigmes ou te confier des quêtes.",
  "Les monstres apparaissent en rouge sur la carte. Chacun a une zone de détection : les cases juste autour de lui. Dès que tu entres dedans, le combat s'enclenche automatiquement — prépare-toi avant de t'approcher !",
  "Le combat se joue au tour par tour. À chaque tour, tu disposes de PA (Points d'Action) : chaque attaque ou compétence en consomme. Je t'expliquerai où les voir dès ton premier combat.",
  "Méfie-toi des pièges : des chausse-trapes à peine visibles se cachent au sol, souvent sur 2 ou 3 cases d'affilée. Marcher dessus te fait perdre des PV.",
  "Enfin, le portail de sortie reste verrouillé tant que le boss de la zone est vivant. Vaincs le Gardien du sceau pour l'ouvrir. Bonne chance !",
]

const tutorialWelcomeText = ref('')
const tutorialWelcomePage = ref(0)
const tutorialTyping = ref(false)
let tutorialWelcomeTimer = null

const tutorialTip = ref(null)
const tutorialShownTips = reactive({ chest: false, resource: false, npc: false, portal: false, combatAp: false })

const TUTORIAL_AP_STEPS = [
  {
    key: 'player-ap',
    title: "Tes PA (Points d'Action)",
    text: "Ces bulles bleues sont tes PA. Chaque bulle allumée est un PA disponible : tu en récupères le maximum à chaque début de tour.",
  },
  {
    key: 'actions',
    title: 'Dépenser tes PA',
    text: "Chaque action coûte des PA. L'attaque normale en coûte 2, et chaque compétence affiche son coût (« PA 3 ») sur son bouton. Tu peux enchaîner plusieurs actions tant qu'il te reste des PA.",
  },
  {
    key: 'endturn',
    title: 'Terminer ton tour',
    text: "Quand tu n'as plus de PA — ou plus envie d'agir — clique sur « Fin du tour ». Tes PA sont restaurés au début de ton prochain tour, mais ceux que tu n'as pas utilisés sont perdus.",
  },
  {
    key: 'enemy-ap',
    title: "Les PA de l'ennemi",
    text: "Le monstre a aussi ses PA (bulles orange). Ses gros coups en coûtent beaucoup, donc il agit moins souvent avec des attaques puissantes. Fuir coûte aussi 2 PA.",
  },
]
const tutorialCombatStep = ref(null)
const tutoCoachRef = ref(null)
const tutoCoachPos = reactive({ left: 8, top: 8, arrowX: 30, placement: 'none' })
let tutoCoachTimer = null
const tutorialHighlight = computed(() =>
  tutorialCombatStep.value == null ? null : TUTORIAL_AP_STEPS[tutorialCombatStep.value]?.key ?? null,
)

function nextTutorialCombatStep() {
  if (tutorialCombatStep.value == null) return
  tutorialCombatStep.value += 1
  if (tutorialCombatStep.value >= TUTORIAL_AP_STEPS.length) {
    tutorialCombatStep.value = null
  }
}

function skipTutorialCombatSteps() {
  tutorialCombatStep.value = null
}

function scrollGameToTop() {
  const reset = () => {
    window.scrollTo(0, 0)
    document.documentElement.scrollTop = 0
    document.body.scrollTop = 0
    document.querySelector('.layout')?.scrollTo?.(0, 0)
  }
  reset()
  requestAnimationFrame(reset)
  setTimeout(reset, 250)
}

watch(
  () => Boolean(run.value),
  (hasRun) => {
    if (hasRun) nextTick(scrollGameToTop)
  },
)

function findTutorialTarget(key) {
  const candidates = [...document.querySelectorAll(`[data-tuto="${key}"]`)]
  return candidates.find((el) => {
    const rect = el.getBoundingClientRect()
    return rect.width > 0 && rect.height > 0
  }) ?? null
}

function updateTutorialCoachPosition() {
  const card = tutoCoachRef.value
  if (tutorialCombatStep.value == null || !card) return
  const vw = window.innerWidth
  const vh = window.innerHeight
  const cw = card.offsetWidth
  const ch = card.offsetHeight
  const gap = 16
  const pad = 8
  const target = findTutorialTarget(tutorialHighlight.value)
  if (!target) {
    tutoCoachPos.placement = 'none'
    tutoCoachPos.left = Math.max(pad, (vw - cw) / 2)
    tutoCoachPos.top = Math.max(pad, vh - ch - 16)
    return
  }
  const rect = target.getBoundingClientRect()
  const left = Math.min(Math.max(rect.left + rect.width / 2 - cw / 2, pad), Math.max(pad, vw - cw - pad))
  let placement = 'below'
  let top = rect.bottom + gap
  if (top + ch > vh - pad) {
    placement = 'above'
    top = rect.top - ch - gap
  }
  if (top < pad) {
    placement = 'none'
    top = Math.max(pad, vh - ch - 16)
  }
  tutoCoachPos.left = left
  tutoCoachPos.top = top
  tutoCoachPos.placement = placement
  tutoCoachPos.arrowX = Math.min(Math.max(rect.left + rect.width / 2 - left, 20), Math.max(20, cw - 20))
}

watch(tutorialCombatStep, (step) => {
  clearInterval(tutoCoachTimer)
  tutoCoachTimer = null
  if (step == null) return
  nextTick(() => {
    findTutorialTarget(tutorialHighlight.value)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    updateTutorialCoachPosition()
  })
  tutoCoachTimer = setInterval(updateTutorialCoachPosition, 250)
})

watch(
  () => [Boolean(heroCombat.value), combatIntroActive.value],
  ([inCombat, intro]) => {
    if (!inCombat) {
      tutorialCombatStep.value = null
      return
    }
    if (intro || !run.value?.metadata?.isTutorial || tutorialShownTips.combatAp) return
    tutorialShownTips.combatAp = true
    tutorialCombatStep.value = 0
  },
)

function startTutorialTypewriter() {
  const page = TUTORIAL_WELCOME_PAGES[tutorialWelcomePage.value]
  tutorialWelcomeText.value = ''
  tutorialTyping.value = true
  let i = 0
  tutorialWelcomeTimer = setInterval(() => {
    if (i < page.length) {
      tutorialWelcomeText.value += page[i]
      i++
    } else {
      clearInterval(tutorialWelcomeTimer)
      tutorialWelcomeTimer = null
      tutorialTyping.value = false
    }
  }, 22)
}

function skipTutorialWelcome() {
  if (tutorialWelcomeTimer) {
    clearInterval(tutorialWelcomeTimer)
    tutorialWelcomeTimer = null
    tutorialTyping.value = false
  }
  tutorialWelcomeText.value = TUTORIAL_WELCOME_PAGES[tutorialWelcomePage.value]
}

function skipAllTutorialWelcome() {
  if (tutorialWelcomeTimer) {
    clearInterval(tutorialWelcomeTimer)
    tutorialWelcomeTimer = null
    tutorialTyping.value = false
  }
  tutorialIntroModal.value = false
}

function handleTutorialWelcomeBtn() {
  if (tutorialTyping.value) {
    skipTutorialWelcome()
    return
  }
  const isLast = tutorialWelcomePage.value >= TUTORIAL_WELCOME_PAGES.length - 1
  if (isLast) {
    tutorialIntroModal.value = false
  } else {
    tutorialWelcomePage.value++
    startTutorialTypewriter()
  }
}

function showTutorialTip(key, tip) {
  if (tutorialShownTips[key]) return
  tutorialShownTips[key] = true
  tutorialTip.value = tip
}

function dismissTutorialTip() {
  tutorialTip.value = null
}

watch(
  () => hero.value?.position,
  (pos) => {
    if (!run.value?.metadata?.isTutorial || !pos || heroCombat.value || tutorialIntroModal.value) return
    const r = run.value
    if (!tutorialShownTips.chest && nearbyChest(r, heroId.value)) {
      showTutorialTip('chest', {
        icon: MAP_CHEST_SPRITE,
        title: 'Coffre découvert !',
        text: 'Appuie sur E pour l\'ouvrir. Les coffres renferment équipements, consommables et ressources.',
      })
    } else if (!tutorialShownTips.resource && nearbyResource(r, heroId.value)) {
      showTutorialTip('resource', {
        icon: '🌿',
        title: 'Ressource à portée',
        text: 'Appuie sur E ou F, plusieurs fois : le dernier coup libère le butin. Les matériaux servent à fabriquer des objets.',
      })
    } else if (!tutorialShownTips.npc && nearbyNpc(r, heroId.value)) {
      showTutorialTip('npc', {
        icon: '💛',
        title: 'PNJ à proximité',
        text: 'Les PNJ sont en jaune sur la carte. Appuie sur E pour interagir — soins, commerce, énigmes...',
      })
    } else {
      const exit = MAPS[TUTORIAL_MAP_ID]?.exit
      if (exit && !tutorialShownTips.portal) {
        const dx = Math.abs(pos.x - exit.x)
        const dy = Math.abs(pos.y - exit.y)
        if (dx <= 2 && dy <= 2) {
          showTutorialTip('portal', {
            icon: MAP_PORTAL_SPRITES.back,
            title: 'Portail de sortie',
            text: 'Ce portail est verrouillé tant que le boss est vivant. Vaincs le Gardien du sceau pour l\'activer.',
          })
        }
      }
    }
  },
  { deep: true }
)

function startTutorial() {
  for (const entry of campaigns.value) {
    if (entry.summary?.isTutorial) deleteCampaign(entry.id)
  }
  run.value = createRun({
    name: creation.name,
    classId: creation.classId,
    difficulty: creation.difficulty,
  })
  currentCampaignId.value = newCampaignId()
  const tutMap = MAPS[TUTORIAL_MAP_ID]
  if (tutMap) {
    hero.value.mapId = TUTORIAL_MAP_ID
    hero.value.position = { ...tutMap.start }
    run.value.metadata.isTutorial = true
    const starterWeapon = hero.value.equipment.weapon
    if (starterWeapon) {
      starterWeapon.quality = 'perfect'
      starterWeapon.attack = WEAPON_ATTACK_RANGES.common.perfect[0]
    }
    revealAround(run.value, TUTORIAL_MAP_ID, tutMap.start.x, tutMap.start.y, 3)
  }
  syncMapPlayerToRun()
  npcOpen.value = false
  challengeModal.value = null
  twentyOneModal.value = null
  wanderingMerchantModal.value = null
  merchantArrivalModal.value = null
  merchantDepartedModal.value = null
  closeMetaModals()
  persistRun()
  tutorialShownTips.chest = false
  tutorialShownTips.resource = false
  tutorialShownTips.npc = false
  tutorialShownTips.portal = false
  tutorialShownTips.combatAp = false
  tutorialTip.value = null
  tutorialWelcomePage.value = 0
  tutorialIntroModal.value = true
  startTutorialTypewriter()
}

function startGameFromTutorial() {
  if (campaignSlotsFull.value) {
    returnToMenuFromTutorial()
    return
  }
  const { name, classId } = hero.value
  const { difficulty } = run.value.metadata
  // le tutoriel est fini : son emplacement disparaît, la vraie campagne prend le sien
  if (currentCampaignId.value) deleteCampaign(currentCampaignId.value)
  run.value = createRun({ name, classId, difficulty })
  currentCampaignId.value = newCampaignId()
  tutorialEndModal.value = false
  syncMapPlayerToRun()
  npcOpen.value = false
  challengeModal.value = null
  twentyOneModal.value = null
  closeMetaModals()
  passivesModalOpen.value = true
  announceMerchantOnMap(false)
  setInfo('Tutoriel termine ! Bonne aventure !')
  persistRun()
  showLocationToast(activeMap.value?.name ?? '')
}

async function chooseExitCampement() {
  if (!run.value || !exitChoiceModal.value) return
  const modal = exitChoiceModal.value
  exitChoiceModal.value = null
  // Pour un portail secret : la destination du hub est la zone secrète elle-même
  const returnMapId = modal.portalType === 'secret' ? modal.targetMapId : null
  await act('enterHub', returnMapId)
  playUiSound(UI_SOUND_BANK.portal, 0.3)
  persistRun()
}

async function chooseExitNextLevel() {
  if (!run.value || !exitChoiceModal.value) return
  const modal = exitChoiceModal.value
  exitChoiceModal.value = null

  if (modal.portalType === 'secret' && modal.targetMapId) {
    // Aller directement dans la zone secrète
    const result = await act('navigateToMap', modal.targetMapId)
    if (result.ok) {
      syncMapPlayerToRun()
      playUiSound(UI_SOUND_BANK.portal, 0.3)
      announceMerchantOnMap(true)
      showLocationToast(activeMap.value?.name ?? '')
    }
    persistRun()
    return
  }

  // Portail de sortie normal → niveau suivant
  const result = await act('startNextLevel')
  if (result.ending) { persistRun(); return }
  closeCampSpot()
  forgeSelectedItemId.value = null
  forgeResult.value = null
  syncMapPlayerToRun()
  npcOpen.value = false
  challengeModal.value = null
  twentyOneModal.value = null
  wanderingMerchantModal.value = null
  closeMetaModals()
  playUiSound(UI_SOUND_BANK.portal, 0.3)
  announceMerchantOnMap(false)
  showLocationToast(activeMap.value?.name ?? '')
  persistRun()
}

async function handleGoToNextLevel() {
  if (!run.value) return
  const result = await act('startNextLevel')
  if (result.ending) {
    persistRun()
    return
  }
  closeCampSpot()
  forgeSelectedItemId.value = null
  forgeResult.value = null
  syncMapPlayerToRun()
  npcOpen.value = false
  challengeModal.value = null
  twentyOneModal.value = null
  wanderingMerchantModal.value = null
  closeMetaModals()
  announceMerchantOnMap(false)
  showLocationToast(activeMap.value?.name ?? '')
  persistRun()
}

async function handleForgeUpgrade() {
  if (!run.value || !forgeSelectedItemId.value) return
  clearTimeout(forgeResultTimer)
  // la protection ne part que si elle est cochée ET possible : sinon la forge serait refusée faute d'éclat
  const useShard = forgeUseStabilityShard.value && Boolean(forgeUpgradeView.value?.shard?.enabled)
  const result = await act('upgradeItem', forgeSelectedItemId.value, useShard)
  forgeResult.value = result
  if (result.ok && result.success) {
    playUiSound(UI_SOUND_BANK.craft, 0.35)
    playSfx('sparkle')
  } else if (result.ok && result.success === false) {
    playUiSound(UI_SOUND_BANK.forgeFail, 0.32)
  } else {
    setInfo(result.reason)
  }
  forgeResultTimer = setTimeout(() => { forgeResult.value = null }, 3500)
  persistRun()
}

async function handleForgeRarityUpgrade() {
  if (!run.value || !forgeSelectedItemId.value) return
  clearTimeout(forgeResultTimer)
  const result = await act('upgradeItemRarity', forgeSelectedItemId.value)
  forgeResult.value = result
  if (result.ok && result.success) {
    playUiSound(UI_SOUND_BANK.craft, 0.35)
    playSfx('sparkle')
  } else if (result.ok && result.success === false) {
    playUiSound(UI_SOUND_BANK.forgeFail, 0.32)
  }
  forgeResultTimer = setTimeout(() => { forgeResult.value = null }, 3500)
  persistRun()
}

async function handleInsertSpiritStone(socketIndex, stoneItemId) {
  if (!run.value || !forgeSelectedItemId.value || !stoneItemId) return
  const result = await act('insertSpiritStone', forgeSelectedItemId.value, socketIndex, stoneItemId, { atNpc: Boolean(spiritSocketerModal.value) })
  armedStoneId.value = null
  if (!result.ok) {
    setInfo(result.reason)
  } else if (result.success) {
    playUiSound(UI_SOUND_BANK.craft, 0.3)
    setInfo('Pierre sertie avec succès.')
  } else {
    playUiSound(UI_SOUND_BANK.forgeFail, 0.32)
    setInfo(`${result.stoneName} s'est brisée...`)
  }
  persistRun()
}

function stoneIsSocketable(stoneId) {
  const stone = hero.value?.inventory.find((i) => i.id === stoneId)
  if (stone && !stone.identified) {
    setInfo("Cette pierre doit d'abord être identifiée (PNJ identificateur) avant d'être sertie.")
    return false
  }
  return true
}

function handleStoneTap(stoneId) {
  if (!stoneIsSocketable(stoneId)) return
  armedStoneId.value = armedStoneId.value === stoneId ? null : stoneId
}

function handleSocketTap(socketIndex) {
  if (!armedStoneId.value) return
  handleInsertSpiritStone(socketIndex, armedStoneId.value)
}

async function handleRemoveSpiritStone(socketIndex) {
  if (!run.value || !forgeSelectedItemId.value) return
  const result = await act('removeSpiritStone', forgeSelectedItemId.value, socketIndex)
  if (!result.ok) {
    setInfo(result.reason)
  } else {
    playUiSound(UI_SOUND_BANK.uiConfirm, 0.26)
  }
  persistRun()
}

const unidentifiedStones = computed(() => {
  if (!run.value) return []
  return hero.value.inventory
    .filter((i) => i.kind === 'spirit_stone' && !i.identified)
    .map((stone) => ({ ...stone, xpCost: identifyXpCostForStone(stone) }))
})

async function handleIdentifyStone(stoneId) {
  if (!run.value) return
  const result = await act('identifySpiritStone', stoneId)
  if (!result.ok) {
    setInfo(result.reason)
  } else {
    playUiSound(UI_SOUND_BANK.passiveGet, 0.3)
    setInfo(`${result.stone.name} identifiée !`)
  }
  persistRun()
}

async function handleAddSocket() {
  if (!run.value || !forgeSelectedItemId.value) return
  const result = await act('addSocketToItem', forgeSelectedItemId.value)
  if (!result.ok) {
    setInfo(result.reason)
  } else {
    playUiSound(UI_SOUND_BANK.craft, 0.35)
  }
  persistRun()
}

function returnToMenuFromTutorial() {
  tutorialEndModal.value = false
  if (currentCampaignId.value) deleteCampaign(currentCampaignId.value)
  run.value = null
  stopMapPlayerMotion()
  npcOpen.value = false
  closeMetaModals()
}

/** Reprend la campagne de l'emplacement donné ou, sans précision, la dernière jouée. */
function continueSavedGame(campaignId = null) {
  const id = typeof campaignId === 'string' ? campaignId : campaigns.value[0]?.id
  const loaded = id ? loadCampaign(id) : null
  if (!loaded) {
    titleNotice.value = 'Aucune campagne à reprendre.'
    return
  }
  let loadedRun = null
  let unreadable = false
  try {
    loadedRun = hydrateRun(loaded.snapshot)
  } catch {
    unreadable = true
  }
  if (!loadedRun) {
    titleNotice.value = unreadable
      ? 'Cette campagne est abîmée : impossible de la reprendre.'
      : 'Campagne illisible : elle vient d’une version plus récente du jeu.'
    return
  }
  titleNotice.value = ''
  // le personnage de cet appareil ; les autres attendent que leur joueur se reconnecte
  const device = deviceId()
  const mine = loadedRun.playerOrder.find((pid) => loadedRun.players[pid].device === device) ?? null
  const local = mine ?? loadedRun.playerOrder[0]
  loadedRun.players[local].device ??= device
  for (const pid of loadedRun.playerOrder) {
    if (pid !== local) setPlayerPresence(loadedRun, pid, false)
  }
  coop.localPid = mine
  run.value = loadedRun
  currentCampaignId.value = id
  syncMapPlayerToRun()
  npcOpen.value = false
  challengeModal.value = null
  twentyOneModal.value = null
  wanderingMerchantModal.value = null
  merchantArrivalModal.value = null
  merchantDepartedModal.value = null
  closeMetaModals()
  announceMerchantOnMap(false)
}

/** Abandonne la campagne en cours : son emplacement est effacé, les autres ne bougent pas. */
function abandonAndDeleteSave() {
  if (currentCampaignId.value) deleteCampaign(currentCampaignId.value)
  run.value = null
  stopMapPlayerMotion()
  npcOpen.value = false
  challengeModal.value = null
  twentyOneModal.value = null
  wanderingMerchantModal.value = null
  merchantArrivalModal.value = null
  merchantDepartedModal.value = null
  closeMetaModals()
}

/* ── Écran-titre : effacer, exporter, importer une campagne ── */

function resetTransfer() {
  transferTicket += 1
  pendingImport = null
  exportFileName = ''
  transfer.message = ''
  transfer.error = ''
  transfer.exportText = ''
  transfer.preview = null
}

function deleteSavedCampaign(campaignId) {
  deleteCampaign(campaignId)
  refreshCampaigns()
}

/** Prépare le texte à partager pour la campagne de cet emplacement. */
async function openCampaignExport(campaignId) {
  resetTransfer()
  const ticket = transferTicket
  const loaded = loadCampaign(campaignId)
  if (!loaded) {
    transfer.error = 'Campagne introuvable.'
    return
  }
  try {
    const text = await encodeCampaignFile({ campaignId, saveCount: loaded.saveCount, snapshot: loaded.snapshot })
    if (ticket !== transferTicket) return
    exportFileName = campaignFileName(campaigns.value.find((entry) => entry.id === campaignId)?.summary?.title)
    transfer.exportText = text
  } catch {
    if (ticket === transferTicket) transfer.error = 'Impossible de préparer cette campagne pour l’export.'
  }
}

async function copyCampaignExport() {
  if (!transfer.exportText) return
  transfer.error = ''
  try {
    await navigator.clipboard.writeText(transfer.exportText)
    transfer.message = 'Code copié. Colle-le dans un message ou une note pour le transmettre.'
  } catch {
    transfer.message = ''
    transfer.error = 'Copie impossible ici : touche le code pour le sélectionner, puis copie-le à la main.'
  }
}

function downloadCampaignExport() {
  if (!transfer.exportText) return
  const url = URL.createObjectURL(new Blob([transfer.exportText], { type: 'text/plain;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = exportFileName || campaignFileName('')
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 2000)
  transfer.error = ''
  transfer.message = `Téléchargement de « ${link.download} » lancé.`
}

/**
 * Lit une campagne reçue (fichier ou code collé) et en montre l'aperçu. Rien n'est rangé tant
 * que le joueur n'a pas confirmé. Ce texte vient de l'extérieur : il est contrôlé avant tout.
 */
async function readCampaignImport(text) {
  resetTransfer()
  const ticket = transferTicket
  const file = await decodeCampaignFile(text)
  if (ticket !== transferTicket) return
  if (!file.ok) {
    transfer.error = file.reason
    return
  }
  let imported = null
  let unreadable = false
  try {
    imported = hydrateRun(file.snapshot)
  } catch {
    unreadable = true
  }
  if (!imported) {
    transfer.error = unreadable
      ? 'Le fichier est abîmé : la campagne qu’il contient est illisible.'
      : 'Cette campagne vient d’une version plus récente du jeu. Mets le jeu à jour pour l’importer.'
    return
  }
  const problems = runProblems(imported)
  if (problems.length) {
    transfer.error = `Le fichier est abîmé (${problems[0]}) : import refusé.`
    return
  }
  if (imported.metadata.isTutorial) {
    transfer.error = 'Ce fichier contient un tutoriel, pas une campagne.'
    return
  }
  const local = campaignInfo(file.campaignId)
  if (!local && campaignSlotsFull.value) {
    transfer.error = `Les ${MAX_CAMPAIGNS} emplacements sont pris. Efface une campagne avant d’importer celle-ci.`
    return
  }
  pendingImport = { id: file.campaignId, run: imported, saveCount: file.saveCount }
  transfer.preview = {
    campaign: campaignCard(campaignSummary(imported)),
    exportedAt: file.exportedAt,
    replaces: local
      ? {
          campaign: campaignCard(local.summary, { id: file.campaignId, savedAt: local.updatedAt }),
          localIsAhead: local.saveCount > file.saveCount,
        }
      : null,
  }
}

function confirmCampaignImport() {
  if (!pendingImport) return
  const stored = importCampaign(pendingImport)
  if (!stored) {
    transfer.error = 'Pas assez de place sur l’appareil pour cette campagne. Efface une campagne, puis réessaie.'
    return
  }
  const title = transfer.preview?.campaign.title ?? 'Campagne'
  resetTransfer()
  transfer.message = `« ${title} » est importée. Tu peux la reprendre.`
  refreshCampaigns()
}

function portalModalFromPrompt(prompt) {
  if (!prompt) {
    return null
  }

  if (prompt.type === 'secret') {
    const targetName = MAPS[prompt.targetMapId]?.name ?? 'salle secrete'
    return {
      title: 'Portail secret',
      text: `Entrer dans ${targetName} ?`,
      color: '#9f74ff',
    }
  }

  if (prompt.type === 'camp') {
    return {
      title: 'Portail de camp',
      text: 'Retourner au camp pour te préparer (forge, artisanat) ? Tu pourras revenir reprendre cette zone où tu l\'as laissée.',
      color: '#6dff9b',
    }
  }

  if (prompt.type === 'back') {
    const returnTargetId = prompt.targetMapId === 'return' ? hero.value?.returnMapId : prompt.targetMapId
    const targetName = MAPS[returnTargetId]?.name ?? 'la salle précédente'
    return {
      title: 'Portail de retour',
      text: `Retourner vers ${targetName} ?`,
      color: 'rgb(255, 93, 134)',
    }
  }

  if (hero.value?.mapId === TUTORIAL_MAP_ID) {
    return {
      title: 'Fin du tutoriel',
      text: 'Commencer une nouvelle partie ? Ton inventaire sera reinitialise (lvl 1).',
      color: '#6dff9b',
    }
  }

  const targetName = MAPS[prompt.targetMapId]?.name ?? 'la zone suivante'
  return {
    title: 'Portail de zone',
    text: `Aller vers ${targetName} ?`,
    color: '#6db5ff',
  }
}

async function confirmPortalMove() {
  if (!run.value || !portalConfirmModal.value) {
    return
  }

  if (hero.value.mapId === TUTORIAL_MAP_ID) {
    portalConfirmModal.value = null
    tutorialEndModal.value = true
    return
  }

  portalConfirmModal.value = null
  await usePortalHere()
}

let portalInFlight = false

/**
 * Le héros prend le portail sur lequel il se tient. Chez un invité la réponse vient de l'hôte : en
 * l'attendant, on ne lance ni un second passage ni un pas.
 */
async function usePortalHere() {
  if (!run.value || portalInFlight) {
    return
  }
  portalInFlight = true
  let result
  try {
    result = await act('usePortalAtPosition')
  } finally {
    portalInFlight = false
  }
  if (!result || !run.value) {
    return
  }
  if (!result.ok) {
    if (result.reason) {
      setInfo(result.reason)
    }
  } else if (result.blockedExit) {
    setInfo(result.bossesLeft > 1 ? `Sortie verrouillée : ${result.bossesLeft} boss encore en vie.` : 'Sortie verrouillée : boss encore en vie.')
  } else if (result.exitChoice) {
    exitChoiceModal.value = {
      portalType: result.portalType,
      targetMapId: result.targetMapId ?? null,
      currentMapId: hero.value.mapId,
      hell: Boolean(result.hell),
    }
    persistRun()
    return
  } else if (result.hub) {
    playUiSound(UI_SOUND_BANK.portal, 0.3)
  } else {
    syncMapPlayerToRun()
    playUiSound(UI_SOUND_BANK.portal, 0.3)
    announceMerchantOnMap(true)
  }
  persistRun()
}

function cancelPortalMove() {
  portalConfirmModal.value = null
}

let moveInFlight = false

/** Un pas du héros. Chez un invité, on attend la réponse de l'hôte avant le pas suivant. */
async function handleMove(dx, dy) {
  if (moveInFlight) {
    return
  }
  moveInFlight = coop.role === 'guest'
  try {
    await stepHero(dx, dy)
  } finally {
    moveInFlight = false
  }
}

async function stepHero(dx, dy) {
  if (!run.value) {
    return
  }
  if (portalConfirmModal.value || portalInFlight) {
    return
  }
  const previousMapId = hero.value.mapId
  const from = {
    x: hero.value.position.x,
    y: hero.value.position.y,
  }
  // (le moteur reçoit l'heure juste avant le pas : c'est à son horloge que se mesure la cadence de marche)
  if (coop.role !== 'guest') beatWorld()
  // il tient un bloc et recule : il le tire ; il part de côté : il le lâche
  const held = heldBlock.value
  const pull = Boolean(held) && held.x === from.x - dx && held.y === from.y - dy
  if (held && !pull && !(held.x === from.x + dx && held.y === from.y + dy)) blockGrab.value = null
  const stepOptions = { deferPortalTransition: true, paced: true, ...(pull ? { pull: true } : {}) }
  let result = await act('attemptMove', dx, dy, stepOptions)
  if (result?.tooSoon) {
    // pas arrivé un peu tôt chez le moteur (à-coup du réseau) : il attend le reste du délai, sans être perdu
    await new Promise((resolve) => window.setTimeout(resolve, Math.min(400, (result.wait ?? 0) + 8)))
    if (!run.value || heroCombat.value) return
    if (coop.role !== 'guest') beatWorld()
    result = await act('attemptMove', dx, dy, stepOptions)
    if (result?.tooSoon) return
  }
  if (!result.ok) {
    // il bute : il se tourne au moins vers ce qui l'arrête (le bouton d'action prend d'abord ce qu'il regarde)
    if (Math.abs(dx) + Math.abs(dy) === 1 && !pull) mapPlayerVisual.facing = dx > 0 ? 'right' : dx < 0 ? 'left' : dy > 0 ? 'down' : 'up'
    if (result.obstacle && result.reason) setInfo(result.reason)
    if (result.obstacle === 'block') playSfx('deny')
  } else {
    const to = {
      x: hero.value.position.x,
      y: hero.value.position.y,
    }
    const movedToAnotherMap = previousMapId !== hero.value.mapId || Boolean(result.mapId)
    if (movedToAnotherMap) {
      syncMapPlayerToRun()
      playUiSound(UI_SOUND_BANK.portal, 0.3)
    } else if (result.fell) {
      // il est mort sur la carte (brume, piège, brûlure) : seul il a repris plus loin (on l'y pose, sans le faire glisser) ; à plusieurs il gît sur place
      syncMapPlayerToRun()
    } else if (from.x !== to.x || from.y !== to.y) {
      animateMapPlayerMove(from, to)
      // il recule en tirant : il regarde toujours son bloc
      if (result.pulled) mapPlayerVisual.facing = dx > 0 ? 'left' : dx < 0 ? 'right' : dy > 0 ? 'up' : 'down'
    }
    if (result.burnEvent?.hpLost) {
      // la brûlure d'un jet de flammes le suit : ce pas lui a coûté des points de vie
      setInfo(result.burnEvent.left > 0 ? `Tu brûles : −${result.burnEvent.hpLost} PV (encore ${result.burnEvent.left} pas)` : `Tu brûles : −${result.burnEvent.hpLost} PV. Les flammes s’éteignent.`)
    }
    if (result.fell) {
      announceMapDeath(result.fell, result.dead)
    } else if (heroInMist.value && !heroCombat.value) {
      // la brume tue : quand il ne reste que quelques pas à vivre, on le dit à chaque pas
      const left = mistStepsLeft()
      if (left <= MIST_LAST_STEPS) {
        setInfo(left <= 1 ? 'La brume te tue : un pas de plus et tu tombes !' : `La brume te tue : encore ${left} pas au plus.`)
        playSfx('deny')
      }
    }
    if (result.portalPrompt) {
      if (result.portalPrompt.type === 'secret') {
        // Portail secret → pas de confirmation : directement le choix campement / entrer. Aucune
        // fenêtre intermédiaire n'est ouverte (chez un invité elle s'affichait le temps de la réponse
        // de l'hôte, puis disparaissait toute seule).
        usePortalHere()
      } else {
        portalConfirmModal.value = portalModalFromPrompt(result.portalPrompt)
      }
    }
    if (result.blockedExit) {
      setInfo(result.bossesLeft > 1 ? `Sortie verrouillée : ${result.bossesLeft} boss encore en vie.` : 'Sortie verrouillée : boss encore en vie.')
    }
    if (result.coopOpened) {
      setInfo('À deux, la porte de pierre cède : la réserve est ouverte !')
    }
    if (result.trapEvent) {
      announceTrap(result.trapEvent)
    }
    if (!heroCombat.value && !movedToAnotherMap && !result.portalPrompt) {
      const px = hero.value.position.x
      const py = hero.value.position.y
      const underfoot = interactionChoices.value.find(
        (choice) => choice.x === px && choice.y === py && (choice.kind === 'chest' || choice.kind === 'resource' || choice.kind === 'bag'),
      )
      if (underfoot) {
        triggerInteraction(underfoot)
      }
    }
  }
  npcOpen.value = false
  persistRun()
}

function clickCell(cell) {
  if (!run.value) {
    return
  }
  const px = hero.value.position.x
  const py = hero.value.position.y
  const dx = cell.x - px
  const dy = cell.y - py
  // toucher un PNJ ou un levier à portée, c'est le choisir (un coffre s'ouvre en marchant dessus)
  const target = interactionChoices.value.find(
    (choice) => choice.x === cell.x && choice.y === cell.y && (choice.kind === 'npc' || choice.kind === 'lever'),
  )
  if (target && !topOverlay()) {
    triggerInteraction(target)
    return
  }
  if (Math.abs(dx) + Math.abs(dy) === 1) {
    handleMove(dx, dy)
  }
}

function stopNpcDialogueAnimation() {
  if (npcDialogueTimer.value) {
    window.clearInterval(npcDialogueTimer.value)
    npcDialogueTimer.value = null
  }
}

function startNpcDialogueAnimation(text) {
  stopNpcDialogueAnimation()
  const full = (text ?? '').toString()
  npcDialogueText.value = ''
  if (!full.length) {
    return
  }

  let index = 0
  npcDialogueTimer.value = window.setInterval(() => {
    index += 1
    npcDialogueText.value = full.slice(0, index)
    if (index >= full.length) {
      stopNpcDialogueAnimation()
    }
  }, 18)
}

async function openNpcPanel() {
  if (!run.value) {
    return
  }
  const npc = currentNpc.value
  if (!npc) return
  if (npcStatus(npc) === 'done') {
    // plus rien à faire ici : un mot suffit, on ne rouvre pas une fenêtre vide
    const line = (NPC_DONE_LINES[npc.role] ?? ((name) => `${name} n’a plus rien à te proposer.`))(npc.name)
    setInfo(line)
    showSpeechBubble('Plus rien à faire ici.')
    playSfx('deny')
    return
  }
  const firstMeeting = !npcStateFor(npc, heroId.value).met
  void act('markNpcMet', npc.id)
  if (npc.role === 'challenger') {
    challengeModal.value = { npcId: npc.id, npcName: npc.name, npcLine: npc.dialogue ?? '', result: null }
    await act('appendLog', `${npc.name}: ${npc.dialogue}`)
    persistRun()
    return
  }
  if (npc.role === 'gambler') {
    twentyOneSteps.value = []
    twentyOneModal.value = { npcId: npc.id, npcName: npc.name }
    if (firstMeeting) await act('appendLog', `${npc.name}: ${npc.dialogue}`)
    persistRun()
    return
  }
  if (npc.role === 'wandering_merchant') {
    // le stock est tiré par l'hôte, pour que tous voient le même
    await act('getWanderingMerchantStock', npc.id)
    wanderingMerchantModal.value = { npcId: npc.id, npcName: npc.name, npcLine: npc.dialogue ?? '', portrait: npc.portrait ?? '' }
    await act('appendLog', `${npc.name}: ${npc.dialogue}`)
    persistRun()
    return
  }
  if (npc.role === 'spirit_socketer') {
    forgeSelectedItemId.value = null
    armedStoneId.value = null
    spiritSocketerModal.value = { npcId: npc.id, npcName: npc.name, npcLine: npc.dialogue ?? '' }
    await act('appendLog', `${npc.name}: ${npc.dialogue}`)
    persistRun()
    return
  }
  if (npc.role === 'spirit_identifier') {
    spiritIdentifierModal.value = { npcId: npc.id, npcName: npc.name, npcLine: npc.dialogue ?? '' }
    await act('appendLog', `${npc.name}: ${npc.dialogue}`)
    persistRun()
    return
  }
  npcGreeting.value = firstMeeting || run.value.metadata?.isTutorial ? npc.dialogue : (ARTISANS[npc.artisan]?.again ?? NPC_RETURN_LINES[npc.role] ?? npc.dialogue)
  npcOpen.value = true
  if (firstMeeting) {
    await act('appendLog', `${npc.name}: ${npc.dialogue}`)
  }
  persistRun()
}

/**
 * Se met à récolter la ressource à portée : cela prend un temps, pendant lequel le héros reste à
 * l'ouvrage (un pas, et il lâche). Le butin arrive avec l'horloge du monde (événement `harvested`).
 * Appuyer de nouveau ne change rien.
 */
async function harvestAction() {
  if (!run.value || heroCombat.value) {
    return
  }
  const result = await act('startHarvest', currentResource.value)
  if (!result?.ok) {
    if (result?.reason) setInfo(result.reason)
    playSfx('deny')
  } else if (result.crit) {
    // un éclat sur le premier coup d'outil : il s'annonce sans arrêter le jeu
    showGains([result.crit])
  }
}

/** Pose une bombe sous ses pieds : la mèche brûle trois secondes, qu'il bouge ou non. */
async function placeBombAction() {
  if (!run.value || heroCombat.value || !heroBombs.value) {
    return
  }
  const result = await act('placeBomb')
  if (!result?.ok && result?.reason) setInfo(result.reason)
  persistRun()
}

/** Met le feu à un tonneau de poudre (à portée de main : une mèche ; de loin, pour l'archer et le mage : il saute). */
async function igniteBarrelAction(barrel) {
  if (!run.value || !barrel) {
    return
  }
  const result = await act('igniteBarrel', barrel.id)
  if (!result?.ok && result?.reason) setInfo(result.reason)
  persistRun()
}

async function openChestAction() {
  if (!run.value) {
    return
  }
  const result = await act('openNearbyChest', currentChest.value)
  if (!result.ok) {
    setInfo(result.reason)
  } else if (result.chest) {
    openedChestFx.value = result.chest.purse ? null : {
      reward: Boolean(result.chest.reward),
      mapId: hero.value.mapId,
      x: result.chest.x,
      y: result.chest.y,
      startTick: mapAnimTick.value,
    }
    playUiSound(UI_SOUND_BANK.chestOpen, 0.3)
    if ((result.gold ?? 0) > 0 || result.loots?.length > 0 || result.materials?.length > 0) {
      lootModal.value = {
        chestIcon: result.chest.purse ? null : chestArt(result.chest.reward, '-opening'),
        enemyName: 'Coffre ouvert',
        xp: 0,
        gold: result.gold,
        materials: result.materials ?? [],
        items: result.loots ?? [],
      }
    }
    if (result.chestEvent) {
      window.clearTimeout(chestEventTimer)
      chestEvent.value = result.chestEvent
      const duration = result.chestEvent.teleport ? 5000 : 3500
      chestEventTimer = window.setTimeout(() => { chestEvent.value = null }, duration)
      if (result.chestEvent.teleport) {
        syncMapPlayerToRun()
      }
    }
  }
  persistRun()
}

function dismissVisibleNotice() {
  return !activeCombatView.value && !isInHub.value && !topOverlay() && dismissNotice()
}

/** L'avis est facultatif. Échap ou une pression sur toute la cartouche suffit. */
function dismissNotice() {
  const visible = Boolean(chestEvent.value || locationToast.value || infoMessage.value || infoGains.value.length)
  window.clearTimeout(chestEventTimer)
  window.clearTimeout(locationToastTimer)
  window.clearTimeout(infoTimer.value)
  chestEvent.value = null
  locationToast.value = ''
  infoMessage.value = ''
  infoGains.value = []
  return visible
}

async function closeChallengeModal() {
  challengeRolling.value = false
  // Ne jamais perdre une récompense non réclamée (ni un lancer en cours) si la fenêtre est fermée directement.
  const result = challengeModal.value?.result ?? challengeModal.value?.pending
  if (result?.won && !result.claimed && run.value) {
    await act('claimChallengeReward', result.gold, result.xp)
    persistRun()
  }
  challengeModal.value = null
}

/*
 * Le jeu du 21. La partie vit dans la fiche du héros (hero.twentyOne) : la table affiche celle qu'il
 * a avec ce PNJ, envoie ses coups au moteur et rejoue les lancers que le moteur rend.
 */
const twentyOneView = computed(() => {
  const modal = twentyOneModal.value
  if (!modal || !run.value || !hero.value) return null
  const npc = activeMapState.value?.npcs.find((entry) => entry.id === modal.npcId) ?? null
  const game = hero.value.twentyOne?.npcId === modal.npcId ? hero.value.twentyOne : null
  return {
    npcName: modal.npcName,
    line: npc?.dialogue ?? '',
    game,
    purse: npc?.purse ?? 0,
    stakes: npc ? twentyOneStakes(run.value, heroId.value, modal.npcId) : [],
    // une partie en cours ailleurs : il faut d'abord la finir (ou y renoncer)
    elsewhere: hero.value.twentyOne && !game && hero.value.twentyOne.turn !== 'over' ? hero.value.twentyOne.npcName : '',
  }
})

async function startTwentyOneGame(stake) {
  if (!run.value || !twentyOneModal.value || twentyOneBusy.value) return
  twentyOneBusy.value = true
  // une ancienne partie finie (contre lui ou un autre) est rangée avant de remiser
  if (hero.value.twentyOne?.turn === 'over') await act('leaveTwentyOne')
  twentyOneSteps.value = []
  const result = await act('startTwentyOne', twentyOneModal.value.npcId, stake)
  twentyOneBusy.value = false
  if (!result.ok) {
    setInfo(result.reason ?? 'Impossible de jouer maintenant.')
    return
  }
  playUiSound(UI_SOUND_BANK.sellOrBuy, 0.25)
  persistRun()
}

async function playTwentyOneMove(move) {
  if (!run.value || !twentyOneModal.value || twentyOneBusy.value) return
  twentyOneBusy.value = true
  const result = await act('playTwentyOne', move)
  // les lancers d'abord : la table les rejoue avant de montrer où en est la partie
  if (result.ok) twentyOneSteps.value = result.steps ?? []
  twentyOneBusy.value = false
  if (!result.ok) {
    setInfo(result.reason ?? 'Ce coup n’est pas possible.')
    return
  }
  persistRun()
}

/** « Rejouer » : la partie finie est rangée, la table revient au choix de la mise. */
async function resetTwentyOne() {
  twentyOneSteps.value = []
  await act('leaveTwentyOne')
  persistRun()
}

/** Ferme la table. Une partie finie est rangée ; une partie en cours reste où elle en est. */
async function closeTwentyOne() {
  const over = hero.value?.twentyOne?.turn === 'over'
  twentyOneModal.value = null
  twentyOneSteps.value = []
  if (over && run.value) {
    await act('leaveTwentyOne')
    persistRun()
  }
}

/** Le moteur tire les dés tout de suite ; DiceDuel les met en scène puis appelle settleChallengeGame. */
async function rollChallengeGame() {
  if (!run.value || !challengeModal.value || challengeRolling.value) return
  const result = await act('performChallengeRoll', challengeModal.value.npcId)
  if (!result.ok) {
    setInfo(result.reason)
    challengeModal.value = null
    return
  }
  persistRun()
  challengeModal.value = { ...challengeModal.value, pending: result }
  challengeRolling.value = true
}

function settleChallengeGame() {
  const modal = challengeModal.value
  if (!modal?.pending) return
  challengeRolling.value = false
  challengeModal.value = { npcId: modal.npcId, npcName: modal.npcName, npcLine: modal.npcLine ?? '', result: { ...modal.pending, claimed: false } }
  playSfx(modal.pending.won ? 'sparkle' : 'deny')
}

async function claimChallengeRewardAction() {
  if (!run.value || !challengeModal.value?.result?.won || challengeModal.value.result.claimed) return
  const { gold, xp } = challengeModal.value.result
  await act('claimChallengeReward', gold, xp)
  challengeModal.value = { ...challengeModal.value, result: { ...challengeModal.value.result, claimed: true } }
  playUiSound(UI_SOUND_BANK.levelUp, 0.3)
  persistRun()
}

async function buyFromWanderingMerchant(itemId) {
  if (!run.value || !wanderingMerchantModal.value) return
  const result = await act('buyWanderingItem', wanderingMerchantModal.value.npcId, itemId)
  if (!result.ok) {
    setInfo(result.reason)
  } else {
    setInfo(`Acheté ${result.item.name}.`)
    playUiSound(UI_SOUND_BANK.sellOrBuy, 0.3)
  }
  persistRun()
}

function openRiddle(npc) {
  if (!run.value || !npc) {
    return
  }
  const riddle = heroRiddle(npc)
  if (!riddle) {
    return
  }
  // une seule tentative pour tout le groupe : on dit qui a répondu
  const who = riddle.answeredBy && riddle.answeredBy !== heroId.value ? run.value.players[riddle.answeredBy]?.name : null
  if (riddle.solved) {
    setInfo(who ? `${who} a déjà résolu cette énigme.` : 'Énigme déjà résolue.')
    return
  }
  if (riddle.failed) {
    setInfo(who ? `${who} s’est trompé à cette énigme : il n’y a pas de seconde chance.` : 'Tentative déjà utilisée pour cette énigme.')
    return
  }
  riddleModal.value = {
    npcId: npc.id,
    npcName: npc.name,
    ...riddle,
  }
}

async function answerRiddle(optionId) {
  if (!run.value || !riddleModal.value) {
    return
  }
  const result = await act('answerNpcRiddle', riddleModal.value.npcId, optionId)
  if (!result.ok && result.reason) {
    setInfo(result.reason)
  } else if (result.ok) {
    riddleFeedbackModal.value = {
      title: result.correct ? 'Bonne réponse' : 'Mauvaise réponse',
      correct: Boolean(result.correct),
      text: !result.correct && groupCampaign.value ? `${result.text} C’était la seule tentative du groupe : plus personne ne peut y répondre.` : result.text,
      portalOpened: Boolean(result.portalOpened),
    }
    if (result.portalOpened) {
      playUiSound(UI_SOUND_BANK.portal_spawned, 0.3)
    } else {
      playSfx(result.correct ? 'sparkle' : 'deny')
    }
    npcOpen.value = false
    riddleModal.value = null
  }
  persistRun()
}

async function turnInQuestAction(questId) {
  if (!run.value) return
  const result = await act('turnInQuest', questId)
  if (!result.ok) {
    setInfo(result.reason)
  } else {
    lootModal.value = {
      enemyName: `Quête accomplie : ${result.questName}`,
      xp: 0,
      gold: result.rewards.gold,
      materials: result.rewards.materials,
      items: result.rewards.items,
    }
    setInfo('Quête terminée ! Récompense reçue.')
    playUiSound(UI_SOUND_BANK.levelUp, 0.3)
  }
  persistRun()
}

/* ───────── Le Duel des mèches ───────── */

/** Le héros accepte le défi du Boutefeu : le moteur ouvre la partie, l'arène prend tout l'écran. */
async function enterDuel(npc) {
  if (!npc || duelArena.value || duelPending.value) return
  duelPending.value = true
  const result = await act('startDuel', npc.id)
  if (result?.ok) {
    npcOpen.value = false
    duelArena.value = { npcId: npc.id, seed: result.seed, tier: result.tier, outcome: null }
    persistRun()
  } else {
    setInfo(result?.reason ?? 'Le duel ne peut pas commencer.')
    playSfx('deny')
  }
  duelPending.value = false
}

/** Ce que le héros donne à voir dans l'arène : son nom et ses planches de carte. */
const duelHeroView = computed(() => {
  const sheets = playerSheets.value
  return {
    name: hero.value?.name ?? '',
    idle: sheets?.mapIdle ?? MAP_PLAYER_SPRITES.idle,
    walk: sheets?.mapWalk ?? MAP_PLAYER_SPRITES.walk,
    death: sheets?.death ?? sheets?.mapIdle ?? MAP_PLAYER_SPRITES.idle,
  }
})

/** La partie est jouée (ou abandonnée) : le moteur donne la récompense, l'arène la montre. */
async function finishDuelArena(won) {
  const arena = duelArena.value
  if (!arena || arena.outcome) return
  // (l'hôte injoignable : la partie est perdue, mais on sort toujours de l'arène)
  const result = await Promise.resolve(act('finishDuel', won)).catch(() => null)
  if (duelArena.value !== arena) return
  const rewards = []
  if (result?.won) {
    for (const entry of result.materials ?? []) {
      rewards.push({ key: entry.material, label: MATERIAL_LABELS[entry.material] ?? entry.material, quantity: entry.quantity, style: materialIconStyle(entry.material), times: true })
    }
    rewards.push({ key: 'gold', label: 'Or', quantity: result.gold, style: { backgroundImage: "url('/assets/Icons/gold_coin.png')" } })
    rewards.push({ key: 'xp', label: 'XP', quantity: result.xp, style: { backgroundImage: `url('${GLYPHS.up}')` } })
  }
  duelArena.value = { ...arena, outcome: { won: Boolean(result?.won), rewards } }
  persistRun()
}

function closeDuelArena() {
  duelArena.value = null
}

// Un duel resté ouvert dans la campagne sans arène à l'écran (page rechargée, invité revenu) : il est perdu.
watch(
  () => Boolean(hero.value?.duel) && !duelArena.value && !duelPending.value,
  (stale) => {
    if (stale) void act('finishDuel', false)
  },
  { immediate: true },
)
watch(
  () => Boolean(run.value && hero.value),
  (playing) => {
    if (!playing) duelArena.value = null
  },
)

async function npcAction(action, payload = null) {
  if (!run.value || !currentNpc.value) {
    return
  }

  if (action === 'lore') {
    const riddle = heroRiddle(currentNpc.value)
    if (riddle && !riddle.locked) {
      openRiddle(currentNpc.value)
    } else {
      const hasSecret = activeMapState.value?.secretPortal && !activeMapState.value?.secretPortalRevealed
      const hint = hasSecret
        ? 'On raconte qu’un passage secret se révèle parfois après une victoire contre la Brume.'
        : 'Je t’ai dit tout ce que je savais. Bonne route.'
      await act('appendLog', `${currentNpc.value.name}: ${hint}`)
      void act('markNpcHintGiven', currentNpc.value.id)
      if (npcDialogueSceneEnabled.value) {
        startNpcDialogueAnimation(hint)
      } else {
        stopNpcDialogueAnimation()
        npcDialogueText.value = hint
      }
    }
  }

  if (action === 'duel') {
    await enterDuel(currentNpc.value)
    return
  }

  if (action === 'heal') {
    const result = await act('healAtNpc')
    const healDialogue = result.ok ? 'Te voila remis sur pied.' : result.reason
    if (npcDialogueSceneEnabled.value) {
      startNpcDialogueAnimation(healDialogue)
    } else {
      stopNpcDialogueAnimation()
      npcDialogueText.value = healDialogue
    }
    if (!result.ok) {
    } else {
      playUiSound(UI_SOUND_BANK.drinkPotion, 0.28)
    }
  }

  if (typeof action === 'string' && action.startsWith('sell_material:')) {
    await sellMaterialAction(action.slice('sell_material:'.length), 1)
    return
  }

  if (action === 'buy') {
    const result = await act('buyConsumable', payload)
    if (!result.ok) {
      setInfo(result.reason)
    } else if (result.remainingStock != null) {
      setInfo(`Achat confirme. Stock restant: ${result.remainingStock}.`)
      playUiSound(UI_SOUND_BANK.sellOrBuy, 0.3)
    } else {
      playUiSound(UI_SOUND_BANK.sellOrBuy, 0.3)
    }
  }

  if (action === 'craft' && isEquipmentRecipe(payload) && canCraft(run.value, heroId.value, payload) && !recipeLockOf(run.value, heroId.value, payload)) {
    startForgeGame(payload)
    return
  }

  if (action === 'craft') {
    const result = await act('craftItem', payload)
    if (!result.ok) {
      setInfo(result.reason)
    } else {
      playUiSound(UI_SOUND_BANK.craft, 0.3)
      if (currentNpc.value?.role === 'runic_forge') {
        // la forge runique répond : on voit ce qu'on vient de forger sans quitter la fenêtre
        playSfx('sparkle')
        stopNpcDialogueAnimation()
        npcDialogueText.value = `Les runes flamboient : ${result.recipe?.name ?? 'objet'} forgé.`
      }
    }
  }

  if (action === 'free_prisoner' || action === 'interrupt_ritual' || action === 'defend_altar' || action === 'help_artisan') {
    const call = { free_prisoner: 'freePrisoner', interrupt_ritual: 'interruptRitual', defend_altar: 'defendAltar', help_artisan: 'helpArtisan' }[action]
    const result = await act(call, currentNpc.value.id)
    if (!result?.ok) {
      setInfo(result?.reason ?? 'Impossible.')
      playSfx('deny')
    } else {
      // la fenêtre se referme : le combat de la vague commence, le cercle a disparu, le prisonnier ouvre son étal
      npcOpen.value = false
      if (action === 'interrupt_ritual') {
        setInfo(`Rituel interrompu : +${result.gold} or.`)
        playSfx('crash')
      } else if (action === 'free_prisoner' && !result.artisan) {
        setInfo(`Prisonnier libéré : +${result.gold} or. Son étal t’est ouvert.`)
        playSfx('sparkle')
      }
      // (un artisan qui rejoint le campement : l'annonce vient du campement lui-même, pour tout le groupe)
    }
    persistRun()
    return
  }

  if (action === 'shrine') {
    const result = await act('activateLunarShrine')
    const shrineDialogue = result.ok
      ? 'Une lumière argentée vous traverse. Vous sentez une force nouvelle, permanente.'
      : result.reason
    if (npcDialogueSceneEnabled.value) {
      startNpcDialogueAnimation(shrineDialogue)
    } else {
      stopNpcDialogueAnimation()
      npcDialogueText.value = shrineDialogue
    }
    if (!result.ok) {
      setInfo(result.reason)
    } else {
      setInfo('Bénédiction de l\'autel lunaire reçue !')
      playUiSound(UI_SOUND_BANK.levelUp, 0.28)
      shrineBlessingModal.value = { lines: result.lines }
    }
  }

  if (action === 'respec') {
    const result = await act('resetPassiveTree')
    if (!result.ok) {
      setInfo(result.reason)
    } else {
      setInfo(`Talents réinitialisés (${result.refunded} points récupérés).`)
      playUiSound(UI_SOUND_BANK.uiConfirm, 0.26)
    }
  }

  if (action === 'quest_accept') {
    const result = await act('acceptQuest', payload)
    if (!result.ok) {
      setInfo(result.reason)
    } else {
      setInfo('Nouvelle quête acceptée.')
      playUiSound(UI_SOUND_BANK.uiConfirm, 0.26)
    }
  }

  if (action === 'quest_turn_in') {
    turnInQuestAction(payload)
  }

  persistRun()
}

/** Vrai quand le héros de cet écran a la main : son tour, et pas celui d'un allié (à plusieurs, un seul joue à la fois). */
function heroHasHand() {
  return Boolean(heroCombat.value && heroCombat.value.actor === 'player' && !heroWaiting.value && !combatFeedHold.value)
}

function skillReady(skill) {
  if (!heroHasHand()) {
    return false
  }
  const battle = heroCombat.value
  const cooldown = battle.playerCooldowns[skill.id] ?? 0
  const manaCost = effectiveSkillManaCost(skill)
  return cooldown <= 0 && battle.playerAp >= skill.apCost && hero.value.mana >= manaCost
}

function effectiveSkillManaCost(skill) {
  const reduction = stats.value?.manaCostReductionPercent ?? 0
  return Math.max(0, Math.floor((skill?.manaCost ?? 0) * (1 - reduction)))
}

function normalAttackReady() {
  if (!heroHasHand()) {
    return false
  }
  return heroCombat.value.playerAp >= (stats.value?.normalAttackCost ?? 2)
}

async function useSkillAction(skillId) {
  if (!run.value || combatFeedHold.value) {
    return
  }
  const result = await act('playerUseSkill', skillId)
  if (!result.ok) {
    setInfo(result.reason)
  }
  persistRun()
}

const combatTactics = computed(() => tacticsFor(heroCombat.value))

function showTactic(fx, view) {
  const spec = tacticFx(fx.choice, run.value.players[fx.pid]?.classId)
  const all = fx.choice === 'barrel' || fx.choice === 'crystal'
  if (view?.group) {
    const targets = all ? view.foes.map(foe => 'foe:' + foe.enemyRefId) : ['foe:' + fx.refId]
    emitCombatFx(spec, 'member:' + fx.pid, targets)
  } else {
    setActorState('player', 'attack', 380)
    emitCombatFx(spec, 'player', ['enemy'])
  }
}

watch(() => heroCombat.value?.tacticFx, (fx, old) => {
  if (fx && fx.seq !== old?.seq && !combatIntroActive.value) showTactic(fx, heroCombat.value)
})

async function useTactic(refId, choice) {
  if (!normalAttackReady()) return
  const result = await act('playerTactic', refId, choice)
  if (!result.ok) setInfo(result.reason)
  persistRun()
}

async function useNormalAttack() {
  if (!run.value || combatFeedHold.value) {
    return
  }
  const result = await act('playerNormalAttack')
  if (!result.ok) {
    setInfo(result.reason)
  }
  persistRun()
}

async function attemptFleeAction() {
  if (!run.value || combatFeedHold.value) {
    return
  }
  const result = await act('fleeCombat')
  if (!result.ok) {
    setInfo(result.reason)
  } else {
    setInfo(result.success ? 'Fuite reussie.' : 'Fuite echouee.')
  }
  persistRun()
}

async function endTurnAction() {
  if (!run.value || combatFeedHold.value) {
    return
  }
  await act('endPlayerTurn')
  persistRun()
}

async function consumeItem(itemId) {
  if (!run.value) {
    return
  }
  const result = await act('useConsumable', itemId)
  if (!result.ok) {
    setInfo(result.reason)
  } else {
    playUiSound(UI_SOUND_BANK.drinkPotion, 0.28)
  }
  persistRun()
}

async function equipAction(itemId) {
  if (!run.value) {
    return
  }
  const result = await act('equipItem', itemId)
  if (!result.ok) {
    setInfo(result.reason)
    playSfx('deny')
  } else {
    playUiSound(UI_SOUND_BANK.uiConfirm, 0.22)
    playSfx('equip')
  }
  persistRun()
}

async function unequipAction(slot) {
  if (!run.value) {
    return
  }
  const result = await act('unequipItem', slot)
  if (!result.ok) {
    setInfo(result.reason)
    playSfx('deny')
  } else {
    playUiSound(UI_SOUND_BANK.uiConfirm, 0.22)
    playSfx('equip')
  }
  persistRun()
}

const HIGH_VALUE_RARITIES = new Set(['legendary', 'mythic', UNIQUE_RARITY])

function isHighValueItem(item) {
  return HIGH_VALUE_RARITIES.has(item?.rarity)
}

async function doSellItem(itemId) {
  if (!run.value) return
  const result = await act('sellItem', itemId)
  if (!result.ok) {
    setInfo(result.reason)
  } else {
    playUiSound(UI_SOUND_BANK.sellOrBuy, 0.3)
  }
  persistRun()
}

/*
 * Au campement, ce qu'un recyclage vient de rapporter : un bandeau en bas de l'écran, qui ne bloque
 * rien. La fenêtre de butin et la ligne de message n'existent que sur l'écran d'exploration : sans ce
 * bandeau on recyclait à l'aveugle. On recycle souvent plusieurs objets d'affilée : tant qu'il est
 * affiché, les gains s'additionnent.
 *   { count, name, gained: [{ material, quantity }] }
 */
const recycleToast = ref(null)
let recycleToastTimer = null

function showRecycleToast(name, gained) {
  const current = recycleToast.value
  const totals = new Map((current?.gained ?? []).map((entry) => [entry.material, entry.quantity]))
  for (const entry of gained ?? []) {
    totals.set(entry.material, (totals.get(entry.material) ?? 0) + entry.quantity)
  }
  recycleToast.value = {
    count: (current?.count ?? 0) + 1,
    name,
    gained: [...totals].map(([material, quantity]) => ({ material, quantity })),
  }
  clearTimeout(recycleToastTimer)
  recycleToastTimer = setTimeout(() => {
    recycleToast.value = null
  }, 4500)
}

function dismissRecycleToast() {
  clearTimeout(recycleToastTimer)
  recycleToast.value = null
}

async function doRecycleItem(itemId) {
  if (!run.value) return
  const recycled = hero.value.inventory.find((item) => item.id === itemId)
  const name = recycled ? itemDisplayName(recycled) : 'Objet'
  const result = await act('recycleItem', itemId)
  if (!result.ok) {
    setInfo(result.reason)
  } else {
    if (isInHub.value) {
      showRecycleToast(name, result.gained)
    } else {
      lootModal.value = {
        enemyName: 'Objet recyclé',
        xp: 0,
        gold: 0,
        materials: result.gained,
        items: [],
      }
      setInfo(`Recycle: ${materialGainsLabel(result.gained) || 'rien de notable'}.`)
    }
    playUiSound(UI_SOUND_BANK.craft, 0.28)
  }
  persistRun()
}

async function doRecycleLootItem(itemId) {
  if (!run.value || !lootModal.value) return
  const result = await act('recycleItem', itemId)
  if (!result.ok) {
    setInfo(result.reason)
    return
  }
  lootModal.value.items = (lootModal.value.items ?? []).filter((item) => item.id !== itemId)
  setLootModalBanner(`Recyclé : ${materialGainsLabel(result.gained) || 'rien de notable'}.`)
  playUiSound(UI_SOUND_BANK.craft, 0.28)
  persistRun()
}

let lootModalBannerTimer = null
function setLootModalBanner(message) {
  if (!lootModal.value) return
  lootModal.value.banner = message
  clearTimeout(lootModalBannerTimer)
  lootModalBannerTimer = setTimeout(() => {
    if (lootModal.value) lootModal.value.banner = null
  }, 3000)
}

async function doSellLootItem(itemId) {
  if (!run.value || !lootModal.value) return
  const soldItem = (lootModal.value.items ?? []).find((item) => item.id === itemId)
  const soldValue = soldItem ? sellValueForItem(soldItem) : 0
  const result = await act('sellItem', itemId)
  if (!result.ok) {
    setInfo(result.reason)
    return
  }
  lootModal.value.items = (lootModal.value.items ?? []).filter((item) => item.id !== itemId)
  setLootModalBanner(`Vendu pour ${soldValue} or.`)
  playUiSound(UI_SOUND_BANK.sellOrBuy, 0.3)
  persistRun()
}

function sellAction(itemId) {
  if (!run.value) return
  const item = hero.value.inventory.find((i) => i.id === itemId)
  if (item && isHighValueItem(item)) {
    sellConfirmModal.value = { type: 'sell-item', itemId, label: item.name, rarity: item.rarity, icon: itemIcon(item) }
    return
  }
  doSellItem(itemId)
}

function recycleAction(itemId) {
  if (!run.value) return
  const item = hero.value.inventory.find((i) => i.id === itemId)
  if (item && isHighValueItem(item)) {
    sellConfirmModal.value = { type: 'recycle-item', itemId, label: item.name, rarity: item.rarity, icon: itemIcon(item) }
    return
  }
  doRecycleItem(itemId)
}

function sellLootItem(itemId) {
  if (!run.value || !lootModal.value) return
  const item = (lootModal.value.items ?? []).find((i) => i.id === itemId)
  if (item && isHighValueItem(item)) {
    sellConfirmModal.value = { type: 'sell-loot-item', itemId, label: item.name, rarity: item.rarity, icon: itemIcon(item) }
    return
  }
  doSellLootItem(itemId)
}

function recycleLootItem(itemId) {
  if (!run.value || !lootModal.value) return
  const item = (lootModal.value.items ?? []).find((i) => i.id === itemId)
  if (item && isHighValueItem(item)) {
    sellConfirmModal.value = { type: 'recycle-loot-item', itemId, label: item.name, rarity: item.rarity, icon: itemIcon(item) }
    return
  }
  doRecycleLootItem(itemId)
}

async function equipLootItem(itemId) {
  if (!run.value || !lootModal.value) {
    return
  }
  const result = await act('equipItem', itemId)
  if (!result.ok) {
    setInfo(result.reason)
    return
  }
  lootModal.value.items = (lootModal.value.items ?? []).filter((item) => item.id !== itemId)
  playUiSound(UI_SOUND_BANK.uiConfirm, 0.2)
  persistRun()
}

async function doSellAllFromActiveCategory() {
  if (!run.value || !inventoryActiveGroup.value?.items?.length) return
  const ids = inventoryActiveGroup.value.items.map((item) => item.id)
  let soldCount = 0
  for (const itemId of ids) {
    const result = await act('sellItem', itemId)
    if (result.ok) soldCount += 1
  }
  if (soldCount > 0) {
    setInfo(`${soldCount} objet(s) vendus.`)
    playUiSound(UI_SOUND_BANK.sellOrBuy, 0.3)
  } else {
    setInfo('Aucun objet vendu.')
  }
  persistRun()
}

function sellAllFromActiveCategory() {
  if (!run.value || !inventoryActiveGroup.value?.items?.length) return
  sellConfirmModal.value = {
    type: 'sell-all',
    label: inventoryActiveGroup.value.label,
  }
}

function confirmSell() {
  if (!sellConfirmModal.value) return
  const { type, itemId } = sellConfirmModal.value
  sellConfirmModal.value = null
  if (type === 'sell-all') doSellAllFromActiveCategory()
  else if (type === 'sell-item') doSellItem(itemId)
  else if (type === 'sell-loot-item') doSellLootItem(itemId)
  else if (type === 'recycle-item') doRecycleItem(itemId)
  else if (type === 'recycle-loot-item') doRecycleLootItem(itemId)
}

function cancelSell() {
  sellConfirmModal.value = null
}

async function unlockPassiveAction(passiveId) {
  if (!run.value) {
    return
  }
  const result = await act('unlockPassive', passiveId)
  if (!result.ok) {
    setInfo(result.reason)
  } else {
    playUiSound(UI_SOUND_BANK.passiveGet, 0.3)
  }
  persistRun()
}

function passiveCanUnlock(passive) {
  if (!run.value) {
    return false
  }
  if (hero.value.unlockedPassives.includes(passive.id)) {
    return false
  }
  if (hero.value.passivePoints <= 0) {
    return false
  }
  if (passive.requires && !hero.value.unlockedPassives.includes(passive.requires)) {
    return false
  }
  return true
}

async function closeLevelUp() {
  if (!run.value) {
    return
  }
  await act('dismissLevelUpModal')
  passivesModalOpen.value = true
  persistRun()
}

function exportSqliteBase64() {
  try {
    const blob = exportRawDatabaseBase64()
    navigator.clipboard.writeText(blob)
    exportMessage.value = 'Export SQLite copie dans le presse-papier.'
  } catch {
    exportMessage.value = 'Impossible de copier (clipboard bloque).'
  }
  window.setTimeout(() => {
    exportMessage.value = ''
  }, 2400)
}

const EQUIP_SLOTS = [
  { id: 'weapon', label: 'Arme', icon: '/assets/Icons/gear/sword.png' },
  { id: 'armor', label: 'Armure', icon: '/assets/Icons/gear/armor.png' },
  { id: 'trinket', label: 'Bijou', icon: '/assets/Icons/gear/trinket.png' },
]

/* ───────── Talents, compétences, fiche de personnage : vues « prêtes à afficher » ───────── */
const passiveTreeView = computed(() => {
  const player = hero.value
  if (!player) return []
  const source = passiveBranches.value.length
    ? passiveBranches.value
    : passiveCatalog.value.length
      ? [{ id: 'all', name: 'Talents', description: '', passives: passiveCatalog.value }]
      : []
  return source.map((branch) => ({
    id: branch.id,
    name: branch.name,
    description: branch.description ?? '',
    passives: branch.passives.map((passive) => {
      const unlocked = player.unlockedPassives.includes(passive.id)
      const missing = Boolean(passive.requires) && !player.unlockedPassives.includes(passive.requires)
      let blocked = ''
      if (!unlocked && missing) blocked = `Requiert : ${passive.requiresName ?? passive.requires}`
      else if (!unlocked && player.passivePoints <= 0) blocked = 'Aucun point de talent'
      return {
        id: passive.id,
        name: passive.name,
        lines: passive.effectLines?.length ? passive.effectLines : [passive.description],
        icon: passiveIcon(passive),
        isMajor: Boolean(passive.isMajor),
        unlocked,
        available: passiveCanUnlock(passive),
        blocked,
      }
    }),
  }))
})

const skillsView = computed(() =>
  skillCatalog.value.map((skill) => ({
    id: skill.id,
    name: skill.name,
    description: skill.description,
    icon: skillIcon(skill, currentClass.value?.id),
    unlocked: unlockedPlayerSkills.value.some((entry) => entry.id === skill.id),
    unlockLevel: skill.unlockLevel,
    apCost: skill.apCost,
    manaCost: effectiveSkillManaCost(skill),
    cooldown: skill.cooldown,
  })),
)

const characterStatView = computed(() => characterStatRows.value.map((row) => ({ ...row, icon: statIcon(row.id) })))

const levelUpView = computed(() => {
  const modal = hero.value?.levelUpModal
  if (!modal) return null
  return {
    level: modal.level,
    gained: modal.gained,
    points: hero.value.passivePoints,
    skills: (modal.newSkills ?? []).map((name) => {
      const skill = skillCatalog.value.find((entry) => entry.name === name)
      return { name, icon: skillIcon(skill, currentClass.value?.id) }
    }),
  }
})

/* ───────── PNJ : services, étal, atelier, quêtes ───────── */
const HEAL_PRICE = 55
/** Liseré des objets sans rareté (consommables de boutique). */
const NEUTRAL_ITEM_COLOR = '#c4a877'

const npcServicesView = computed(() => {
  const npc = currentNpc.value
  const player = hero.value
  if (!npc || !player) return []
  if (npc.role === 'duelist') {
    return [{ id: 'duel', label: 'Descendre dans l’arène', icon: MATERIAL_ICONS.bomb.path }]
  }
  if (npc.role === 'hell_keeper') {
    // une énigme, une seule tentative pour tout le groupe ; la bonne réponse ouvre le portail des Enfers
    const riddle = heroRiddle(npc)
    if (riddle && !riddle.locked) return [{ id: 'lore', label: 'Écouter son énigme', icon: GLYPHS.scroll }]
    return [{ id: 'keeper_done', label: riddle?.solved ? 'Le portail des Enfers est ouvert' : 'Il ne te connaît plus', icon: GLYPHS.lock, disabled: true }]
  }
  if (npc.role === 'lore' && !run.value.metadata?.isTutorial) {
    const riddle = heroRiddle(npc)
    if (riddle && !riddle.locked) return [{ id: 'lore', label: 'Écouter l’énigme', icon: GLYPHS.scroll }]
    // l'énigme n'a qu'une tentative pour tout le groupe : si un allié y a répondu, on le dit
    const who = riddle?.answeredBy && riddle.answeredBy !== heroId.value ? run.value.players[riddle.answeredBy]?.name : null
    const closed = who
      ? [{
          id: 'riddle-closed',
          label: 'Énigme',
          icon: GLYPHS.scroll,
          disabled: true,
          note: riddle.failed ? `${who} s’est trompé : pas de seconde chance` : `${who} l’a déjà résolue`,
          tip: 'Une seule tentative pour tout le groupe',
        }]
      : []
    if (npcStateFor(npc, heroId.value).hintGiven) return closed
    return [...closed, { id: 'lore', label: 'Un indice ?', icon: GLYPHS.scroll }]
  }
  if (npc.role === 'healer') {
    return [{ id: 'heal', label: 'Soin complet', icon: '/assets/Icons/heart.png', price: HEAL_PRICE }]
  }
  if (npc.role === 'merchant') {
    // il rachète ce qui a un prix : les gemmes, une à la fois (comme au campement : on garde celles qu'on veut forger)
    return sellableMaterialsView.value.map((entry) => ({
      id: `sell_material:${entry.material}`,
      label: `Vendre : ${entry.label}`,
      icon: MATERIAL_ICONS[entry.material]?.path ?? '/assets/Icons/gold_coin.png',
      note: `+${entry.price} or · ×${entry.quantity}`,
    }))
  }
  if (npc.role === 'shrine') {
    if (player.lunarBlessingReceived) return []
    return [{ id: 'shrine', label: 'Se recueillir', icon: '/assets/Icons/lunar_altar.svg' }]
  }
  // les objets des événements d'étage : une cage, un cercle rituel, un autel
  const floorEvent = activeMapState.value?.event
  if (npc.role === 'artisan') {
    // ce qu'il demande, et où on en est
    const [material, needed] = Object.entries(ARTISANS[npc.artisan]?.wants ?? {})[0] ?? []
    if (!material) return []
    const owned = player.materials[material] ?? 0
    return [{ id: 'help_artisan', label: `Donner : ${MATERIAL_LABELS[material] ?? material}`, icon: MATERIAL_ICONS[material]?.path ?? GLYPHS.check, disabled: owned < needed, note: `${Math.min(owned, needed)}/${needed}` }]
  }
  if (npc.role === 'prisoner') {
    const key = Boolean(floorEvent?.key)
    return [{ id: 'free_prisoner', label: 'Ouvrir la cage', icon: '/assets/Icons/ui/key.png', disabled: !key, tip: key ? '' : 'Un des monstres de l’étage est le geôlier : il porte une clé au-dessus de la tête' }]
  }
  if (npc.role === 'ritual') {
    return [{ id: 'interrupt_ritual', label: 'Briser le cercle', icon: '/assets/Icons/event_ritual.svg', note: `${floorEvent?.stepsLeft ?? 0} pas` }]
  }
  if (npc.role === 'defense_altar') {
    return [{ id: 'defend_altar', label: 'Défendre l’autel', icon: '/assets/Icons/event_altar.svg' }]
  }
  if (npc.role === 'respec') {
    const left = passiveResetRemaining.value
    return [{
      id: 'respec',
      label: 'Réinitialiser les talents',
      icon: GLYPHS.hourglass,
      price: PASSIVE_RESET_RULES.cost,
      disabled: left <= 0 || player.gold < PASSIVE_RESET_RULES.cost,
      note: `Restant : ${left} / ${PASSIVE_RESET_RULES.limit}`,
      tip: left <= 0 ? 'Plus de réinitialisation possible' : player.gold < PASSIVE_RESET_RULES.cost ? 'Pas assez d’or' : '',
    }]
  }
  return []
})

/** Les matériaux que le héros peut vendre (ceux qui ont un prix, s'il en a). */
const sellableMaterialsView = computed(() =>
  Object.entries(MATERIAL_PRICES)
    .map(([material, price]) => ({ material, price, quantity: hero.value?.materials?.[material] ?? 0, label: MATERIAL_LABELS[material] ?? material }))
    .filter((entry) => entry.quantity > 0),
)

/** Vend `quantity` unités d'un matériau (au campement, ou chez le marchand à qui l'on parle). */
async function sellMaterialAction(material, quantity) {
  const result = await act('sellMaterial', material, quantity)
  if (!result.ok) {
    setInfo(result.reason)
    return
  }
  playUiSound(UI_SOUND_BANK.sellOrBuy, 0.3)
  setInfo(`${MATERIAL_LABELS[result.material] ?? result.material} ×${result.quantity} : +${result.gold} or.`)
  persistRun()
}

const npcShopView = computed(() => {
  if (currentNpc.value?.role !== 'merchant' || !run.value) return null
  const gold = hero.value.gold
  return merchantShopEntries.value.map((shop) => ({
    id: shop.id,
    icon: itemIcon(shop),
    name: shop.name,
    color: shop.rarity ? rarityColor(shop.rarity) : NEUTRAL_ITEM_COLOR,
    rarity: shop.rarity,
    rarityLabel: shop.rarity ? rarityLabel(shop.rarity) : '',
    typeLabel: 'Consommable',
    description: shop.description ?? '',
    quantity: shop.limited ? shop.remaining : null,
    price: shop.price,
    sold: shop.limited && shop.remaining <= 0,
    affordable: gold >= shop.price,
  }))
})

/** Fiche d'une recette (case = objet produit) pour RecipePicker. */
/**
 * L'écart d'une pièce à forger avec la pièce portée, quand il tient dans une fourchette : « ▲5–8 » (toujours
 * mieux), « ▼2–5 » (toujours moins bien), « ▼2 à ▲1 » (selon la forge).
 */
function forgedDelta(low, high) {
  if (low === high) return { delta: low }
  if (low >= 0) return { delta: high, deltaText: `▲${low}–${high}` }
  if (high <= 0) return { delta: low, deltaText: `▼${-high}–${-low}` }
  return { delta: 0, deltaText: `▼${-low} à ▲${high}`, deltaTone: 'mixed' }
}

function recipeView(recipe) {
  const result = recipe.result ?? {}
  const craftable = canCraftRecipe(recipe)
  const stats = []
  // une pièce à forger se lit face à celle qu'on porte au même endroit, comme dans le sac
  const worn = result.kind === 'equipment' ? (hero.value?.equipment?.[result.slot] ?? null) : null
  if (result.kind === 'equipment') {
    // ce que la pièce vaudra vraiment : du moins bon « de bonne facture » au meilleur « forgé par les dieux »
    const range = craftedStatRanges(result.slot, result.rarity)
    for (const [id, key] of [['atk', 'attack'], ['def', 'defense']]) {
      const [low, high] = range[key]
      const mine = worn?.[key] ?? 0
      // (une armure sans attaque n'affiche pas « ATK 0 », sauf si elle en fait perdre)
      if (!high && !mine) continue
      stats.push({ id, label: id.toUpperCase(), icon: STAT_ICONS[id], tip: STAT_NAMES[id], value: low === high ? low : `${low}–${high}`, ...(worn ? forgedDelta(low - mine, high - mine) : { delta: 0 }) })
    }
  }
  return {
    id: recipe.id,
    icon: itemIcon(result),
    name: recipe.name,
    color: rarityColor(recipe.rarity),
    rarity: recipe.rarity,
    rarityLabel: recipe.rarity ? rarityLabel(recipe.rarity) : '',
    typeLabel: isWeapon(result)
      ? (WEAPON_TYPES[result.weaponType]?.label ?? 'Arme')
      : result.kind === 'equipment' ? (EQUIP_SLOTS.find((slot) => slot.id === result.slot)?.label ?? '') : result.kind === 'material' ? 'Matériau' : 'Consommable',
    // une arme forgée pour une autre classe reste possible (à vendre, à échanger) mais se signale
    wield: wieldInfo(result),
    unusable: isWeapon(result) && !canWield(hero.value?.classId, result),
    quantity: (result.quantity ?? 1) > 1 ? result.quantity : null,
    description: recipe.description ?? '',
    stats,
    // (ses bonus se tirent à la forge : on ne compare que l'attaque et la défense, et on dit à quoi)
    versus: worn ? { name: itemDisplayName(worn), color: rarityColor(worn.rarity), deltas: [] } : null,
    costs: recipeRequirementEntries(recipe).map((cost) => ({ ...cost, style: materialIconStyle(cost.material) })),
    craftable,
    dim: !craftable,
    forge: result.kind === 'equipment',
  }
}

/**
 * Ce qui se forge sur une carte : seulement à une forge runique (les éclats), les mêmes recettes pour
 * toutes les classes. Il n'y a plus de forgeron sur les cartes — tout le reste se fait au campement.
 */
const npcRecipesView = computed(() => {
  if (!run.value || currentNpc.value?.role !== 'runic_forge') return null
  // ses recettes propres d'abord (l'éclat de boss), puis celle qu'elle partage avec la forge du campement
  return RECIPES.filter((recipe) => recipe.category === 'runic' || recipe.runic)
    .sort((a, b) => Number(b.category === 'runic') - Number(a.category === 'runic'))
    .map(recipeView)
})

function questRewardsView(quest) {
  const rewards = quest.rewards ?? {}
  const list = []
  if (rewards.gold) list.push({ key: 'gold', icon: '/assets/Icons/gold_coin.png', text: `${rewards.gold}`, tip: 'Or' })
  for (const [material, quantity] of Object.entries(rewards.materials ?? {})) {
    list.push({ key: `m-${material}`, style: materialIconStyle(material), text: `×${quantity}`, tip: MATERIAL_LABELS[material] ?? material })
  }
  for (const entry of rewards.consumables ?? []) {
    list.push({ key: `c-${entry.name}`, icon: itemIcon({ kind: 'consumable', ...entry }), text: `×${entry.quantity ?? 1}`, tip: entry.name })
  }
  if (rewards.loot) list.push({ key: 'loot', icon: '/assets/Icons/backpack.png', text: 'Équipement', tip: 'Une pièce d’équipement' })
  return list
}

const npcQuestsView = computed(() => {
  if (currentNpc.value?.role !== 'quest') return null
  return npcQuests.value.map((quest) => ({
    id: quest.id,
    name: quest.name,
    description: quest.description,
    isActive: quest.isActive,
    isComplete: quest.isComplete,
    progress: quest.progress ?? { current: 0, target: 1 },
    rewards: questRewardsView(quest),
  }))
})

/* ───────── Pierres d'esprit : établi de sertissage, identification ───────── */
const benchItemsView = computed(() =>
  [...hubEquipmentItems.value, ...hubInventoryEquipment.value].map((item) => ({
    ...inventorySlotView(item),
    isNew: false,
    equipped: Boolean(item._isEquipped),
    level: item.enhancementLevel ?? 0,
    maxLevel: maxEnhancementLevel(item),
  })),
)

const benchSocketsView = computed(() => {
  const info = forgeSocketInfo.value
  if (!info) return null
  return info.sockets.map((socket) =>
    socket ? { name: socket.name, color: rarityColor(socket.rarity), rarity: socket.rarity, affixes: socket.affixes ?? [] } : null,
  )
})

const benchStonesView = computed(() =>
  (forgeSocketInfo.value?.availableStones ?? []).map((stone) => ({
    id: stone.id,
    icon: itemIcon(stone),
    name: stone.name,
    color: rarityColor(stone.rarity),
    rarity: stone.rarity,
    affixesText: stoneDisplayAffixes(stone),
    identified: Boolean(stone.identified),
    successRate: stone.successRate ?? 0,
  })),
)

const identifierStonesView = computed(() => {
  const xp = hero.value?.xp ?? 0
  return unidentifiedStones.value.map((stone) => ({
    ...itemSheetView(stone),
    isNew: false,
    description: 'Sa nature reste voilée. Fais-la identifier pour pouvoir la sertir.',
    xpCost: stone.xpCost,
    affordable: xp >= stone.xpCost,
  }))
})

const itemDetailView = computed(() => (itemDetailItem.value ? { ...itemSheetView(itemDetailItem.value), isNew: false } : null))

const forgeGameView = computed(() => {
  const game = forgeGame.value
  if (!game) return null
  return {
    title: findRecipe(game.recipeId)?.name ?? 'Forge',
    game,
    item: game.item ? { ...itemSheetView(game.item), isNew: false, versus: null } : null,
  }
})

const sellConfirmView = computed(() => {
  const modal = sellConfirmModal.value
  if (!modal) return null
  const recycle = Boolean(modal.type?.startsWith('recycle'))
  const all = modal.type === 'sell-all'
  return {
    all,
    recycle,
    title: all ? 'Tout vendre ?' : recycle ? 'Recycler ?' : 'Vendre ?',
    label: modal.label,
    slot: all ? null : { id: 'confirm', icon: modal.icon, name: modal.label, color: rarityColor(modal.rarity), rarity: modal.rarity },
    color: all ? '' : rarityColor(modal.rarity),
    rarityLabel: all ? '' : rarityLabel(modal.rarity),
    warning: all
      ? 'Tous les objets de cette catégorie seront vendus.'
      : recycle
        ? 'L’objet sera détruit pour récupérer des matériaux. C’est irréversible.'
        : 'Objet de grande valeur : la vente est irréversible.',
  }
})

/* ───────── Journal de quêtes ───────── */
const journalActiveView = computed(() =>
  activeQuestsList.value.map((quest) => ({
    id: quest.id,
    name: quest.name,
    description: quest.description,
    isComplete: quest.isComplete,
    progress: quest.progress ?? { current: 0, target: 1 },
    rewards: questRewardsView(quest),
  })),
)

const journalDoneView = computed(() => completedQuestsList.value.map((quest) => ({ id: quest.id, name: quest.name })))

/* ───────── Campement : vues « prêtes à afficher » pour HubScreen, ForgeBench, RecipePicker ───────── */
const CAMP_WORKS = { id: 'works', label: 'Travaux', icon: GLYPHS.up }
/** Ce qu'on trouve dans chaque bâtiment, une section par onglet. */
const CAMP_SECTIONS = {
  tent: [
    { id: 'character', label: 'Héros', icon: MENU_ICONS.character },
    { id: 'inventory', label: 'Sac', icon: MENU_ICONS.bag },
    { id: 'craft', label: 'Provisions', icon: '/assets/Icons/torche-runique.png' },
  ],
  forge: [
    { id: 'craft', label: 'Forger', icon: '/assets/Icons/gear/sword.png' },
    { id: 'upgrade', label: 'Enclume', icon: GLYPHS.hammer },
    { id: 'socket', label: 'Pierres', icon: '/assets/Icons/spirit_stone.svg' },
    { id: 'tools', label: 'Établi', icon: TOOLS.pickaxe.icon(2) },
    CAMP_WORKS,
  ],
  apothecary: [{ id: 'craft', label: 'Fioles', icon: '/assets/Icons/life_potion.png' }, CAMP_WORKS],
  workshop: [{ id: 'bombs', label: 'Poudre', icon: BOMB_ICON }, CAMP_WORKS],
  enchanting: [{ id: 'reforge', label: 'Refonte', icon: '/assets/Icons/materials/reforge_stone_epic.svg' }, CAMP_WORKS],
  // (la vieille malle n'est pas un bâtiment : elle n'a ni niveau ni chantier)
  trunk: [{ id: 'chest', label: 'Malle', icon: '/assets/sprites/camp/icon_chest.svg' }],
}
/** La vieille malle : ce que contenait le coffre commun d'une ancienne campagne. Elle disparaît une fois vidée. */
const CAMP_TRUNK = { id: 'trunk', name: 'Malle', sprite: '/assets/sprites/camp/trunk.svg', frames: 4 }
/** L'image de chaque bâtiment : debout (une planche animée), et en ruine ou en terrain vide. */
const CAMP_SPRITES = {
  tent: { built: '/assets/sprites/camp/tent.svg', frames: 4 },
  forge: { built: '/assets/sprites/camp/forge.svg', frames: 4, ruin: '/assets/sprites/camp/forge_ruin.svg' },
  apothecary: { built: '/assets/sprites/camp/apothecary.svg', frames: 4, ruin: '/assets/sprites/camp/apothecary_ruin.svg' },
  workshop: { built: '/assets/sprites/camp/workshop.svg', frames: 4, ruin: '/assets/sprites/camp/workshop_ruin.svg' },
  enchanting: { built: '/assets/sprites/camp/enchanting.svg', frames: 4, ruin: '/assets/sprites/camp/enchanting_ruin.svg' },
}
// (du fond de la clairière vers le devant : ce qui est devant se dessine par-dessus)
const CAMP_SPOT_ORDER = ['forge', 'workshop', 'apothecary', 'tent', 'enchanting']

function campSpriteOf(id, built) {
  const art = CAMP_SPRITES[id]
  return built ? { sprite: art.built, frames: art.frames } : { sprite: art.ruin, frames: 1 }
}

/** La clairière : chaque emplacement, bâti ou non, et ce qu'on peut y faire. */
const campSpotsView = computed(() => {
  if (!run.value || !hero.value) return []
  const trunk = campStorageOf(run.value).used > 0
    ? [{ id: CAMP_TRUNK.id, name: CAMP_TRUNK.name, level: 1, maxLevel: 1, built: true, open: true, sprite: CAMP_TRUNK.sprite, frames: CAMP_TRUNK.frames, line: '', ready: false }]
    : []
  return [...campBuildingSpots(), ...trunk]
})

function campBuildingSpots() {
  return CAMP_SPOT_ORDER.map((id) => {
    const def = BUILDINGS[id]
    const plan = buildingPlanOf(run.value, heroId.value, id)
    const built = plan.level >= 1
    return {
      id,
      name: def.name,
      level: plan.level,
      maxLevel: def.maxLevel,
      built,
      // (un bâtiment reste fermé tant que son artisan n'est pas là)
      open: built || Boolean(def.build),
      ...campSpriteOf(id, built),
      line: def.locked ?? '',
      // la flèche : j'ai sur moi de quoi finir le chantier (un apport partiel se fait à l'intérieur)
      ready: plan.next != null && Object.entries(plan.missing).every(([material, needed]) => (plan.mine[material] ?? 0) >= needed),
    }
  })
}

/** Le bâtiment où l'on est entré (ou la vieille malle), pour le bandeau du campement. */
const campSpotView = computed(() => {
  if (!run.value) return null
  if (campSpot.value === CAMP_TRUNK.id) return campStorageOf(run.value).used > 0 ? { id: CAMP_TRUNK.id, name: CAMP_TRUNK.name, level: 1, maxLevel: 1 } : null
  const def = BUILDINGS[campSpot.value]
  if (!def) return null
  return { id: def.id, name: def.name, level: buildingLevelOf(run.value, def.id), maxLevel: def.maxLevel }
})

/** Ses sections : un bâtiment pas encore bâti n'a que son chantier ; la tente n'en a pas. */
const campSectionsView = computed(() => {
  const spot = campSpotView.value
  if (!spot) return []
  const sections = CAMP_SECTIONS[spot.id] ?? []
  return spot.level < 1 ? sections.filter((section) => section.id === 'works') : sections
})

function openCampSpot(id) {
  const spot = campSpotsView.value.find((entry) => entry.id === id)
  if (!spot?.open) return
  campSpot.value = id
  hubTab.value = (spot.built ? CAMP_SECTIONS[id]?.[0]?.id : null) ?? 'works'
  forgeResult.value = null
}

function closeCampSpot() {
  campSpot.value = ''
  hubTab.value = 'character'
}

// (un bâtiment qui vient d'être bâti montre aussitôt ce qu'il sait faire de plus ; s'il disparaît de la campagne, on ressort)
watch(
  () => campSectionsView.value.map((section) => section.id).join(' '),
  (sections) => {
    if (campSpot.value && !sections) closeCampSpot()
    else if (campSpot.value && !sections.split(' ').includes(hubTab.value)) hubTab.value = sections.split(' ')[0]
  },
)

// on arrive toujours au campement par la clairière, d'où qu'on vienne (portail, fin d'étage, autre campagne)
watch(
  () => `${currentCampaignId.value}|${isInHub.value}`,
  () => closeCampSpot(),
)

/** Ceux qui se chauffent au feu : le héros, et les alliés qui sont au campement. */
const campPartyView = computed(() => {
  if (!run.value || !hero.value) return []
  return [
    { pid: heroId.value, name: hero.value.name, sprite: playerIdleSprite.value },
    ...partyView.value.filter((ally) => ally.state === 'camp').map((ally) => ({ pid: ally.pid, name: ally.name, sprite: sheetsFor(ally.pid)?.idle })),
  ]
})

/** Le chantier du bâtiment ouvert : ses niveaux, ce que demande le suivant, ce que le groupe a apporté. */
const worksView = computed(() => {
  const def = BUILDINGS[campSpot.value]
  if (!def || !run.value || !hero.value) return null
  const plan = buildingPlanOf(run.value, heroId.value, def.id)
  const built = plan.level >= 1
  return {
    id: def.id,
    name: def.name,
    built,
    level: plan.level,
    maxLevel: def.maxLevel,
    ...campSpriteOf(def.id, built),
    levels: Array.from({ length: def.maxLevel }, (_, index) => {
      const level = index + 1
      return { level, grants: def.levels[level].grants, state: level <= plan.level ? 'done' : level === plan.next ? 'next' : 'later' }
    }),
    next: plan.next == null
      ? null
      : {
          level: plan.next,
          verb: 'Apporter',
          canGive: plan.canGive,
          costs: Object.entries(plan.cost).map(([material, needed]) => ({
            key: material,
            style: materialIconStyle(material),
            label: MATERIAL_LABELS[material] ?? material,
            paid: plan.paid[material] ?? 0,
            needed,
            mine: plan.mine[material] ?? 0,
            done: (plan.paid[material] ?? 0) >= needed,
          })),
        },
  }
})

/** Le bâtiment qui vient de monter d'un niveau : son chantier s'illumine un instant. */
const worksFlash = ref('')
let worksFlashTimer = null

function flashWorks(id) {
  worksFlash.value = ''
  clearTimeout(worksFlashTimer)
  requestAnimationFrame(() => {
    worksFlash.value = id
    worksFlashTimer = setTimeout(() => { worksFlash.value = '' }, 1200)
  })
}

async function handleContribute(buildingId) {
  if (!run.value) return
  const result = await act('contributeToBuilding', buildingId)
  if (!result?.ok) {
    if (result?.reason) setInfo(result.reason)
    playSfx('deny')
  } else {
    playUiSound(UI_SOUND_BANK.craft, 0.3)
  }
  persistRun()
}

/** La vieille malle du campement et le sac de celui qui regarde. */
const chestView = computed(() => {
  if (!run.value || !hero.value) return null
  const storage = campStorageOf(run.value)
  return {
    used: storage.used,
    items: storage.items.map((item) => ({ ...inventorySlotView(item), isNew: false, upgrade: false })),
    bag: hero.value.inventory.map((item) => ({ ...inventorySlotView(item), isNew: false })),
  }
})

/* ───────── La table d'enchantement ───────── */
/** Les pièces qu'on peut refondre : celles dont la rareté porte des bonus aléatoires. */
const enchantItemsView = computed(() => benchItemsView.value.filter((item) => REFORGE_RULES.rarities.includes(item.rarity)))
/** Ce que la table peut faire de la pièce choisie (null : rien de choisi, ou une pièce qu'on ne refond pas). */
const enchantPlan = computed(() => {
  // (la table relit la pièce à chaque refonte : `hero` change, la vue suit)
  if (!run.value || !hero.value || !forgeSelectedItemId.value) return null
  return reforgePlanOf(run.value, heroId.value, forgeSelectedItemId.value)
})
const enchantDetailView = computed(() => {
  const item = forgeSelectedItem.value
  const plan = enchantPlan.value
  if (!item || !plan) return null
  return { ...inventorySlotView(item), isNew: false, upgrade: false, lines: plan.lines, canLock: plan.canLock }
})
const enchantStonesView = computed(() =>
  (enchantPlan.value?.stones ?? REFORGE_RULES.rarities.map((rarity) => ({ rarity, material: reforgeStoneKey(rarity), owned: hero.value?.materials?.[reforgeStoneKey(rarity)] ?? 0, fits: false }))).map((stone) => ({
    rarity: stone.rarity,
    label: MATERIAL_LABELS[stone.material] ?? stone.material,
    icon: MATERIAL_ICONS[stone.material]?.path ?? '',
    color: rarityColor(stone.rarity),
    owned: stone.owned,
    fits: stone.fits,
  })),
)
/** La réponse du moteur à la dernière refonte demandée : la table attend sa venue pour montrer les nouveaux bonus. */
const enchantResult = ref(null)
let enchantSeq = 0

async function handleReforge({ stone, lock }) {
  if (!run.value || !forgeSelectedItemId.value) return
  const result = await act('reforgeItem', forgeSelectedItemId.value, stone, lock ?? null)
  enchantSeq += 1
  enchantResult.value = { seq: enchantSeq, ok: Boolean(result?.ok) }
  if (!result?.ok) {
    if (result?.reason) setInfo(result.reason)
    playSfx('deny')
  }
  persistRun()
}

async function handleChooseReforge(index) {
  if (!run.value) return
  const result = await act('chooseReforge', index === 1 ? 1 : 0)
  if (!result?.ok && result?.reason) setInfo(result.reason)
  persistRun()
}

const chestMoved = ref('')
let chestMovedTimer = null

async function moveChestItem(action, itemId) {
  if (!run.value) return
  const result = await act(action, itemId)
  if (!result?.ok) {
    if (result?.reason) setInfo(result.reason)
    playSfx('deny')
  } else {
    playSfx('equip')
    chestMoved.value = result.item?.id ?? itemId
    clearTimeout(chestMovedTimer)
    chestMovedTimer = setTimeout(() => { chestMoved.value = '' }, 500)
  }
  persistRun()
}

/*
 * Ce que le campement vient de gagner se voit et s'entend chez tout le monde, où qu'il soit : on suit
 * les niveaux des bâtiments de la campagne. Un artisan qui arrive, un chantier qui s'achève.
 */
const campLevelsKey = computed(() => (run.value ? CAMP_SPOT_ORDER.map((id) => `${id}:${buildingLevelOf(run.value, id)}`).join(' ') : ''))
let campLevelsSeen = null

watch([currentCampaignId, campLevelsKey], ([campaign, key]) => {
  const now = Object.fromEntries(key ? key.split(' ').map((entry) => entry.split(':')).map(([id, level]) => [id, Number(level)]) : [])
  const before = campLevelsSeen
  // (retour à l'écran-titre : on oublie ce qu'on avait vu)
  campLevelsSeen = key ? { campaign, levels: now } : null
  // (une autre campagne qu'on ouvre, ou la première lecture : rien à annoncer)
  if (!before || !campLevelsSeen || before.campaign !== campaign) return
  for (const id of CAMP_SPOT_ORDER) {
    if (!(now[id] > (before.levels[id] ?? 0))) continue
    const def = BUILDINGS[id]
    const artisan = ARTISANS[def.artisan]
    playSfx('sparkle')
    playUiSound(UI_SOUND_BANK.levelUp ?? UI_SOUND_BANK.craft, 0.35)
    if (now[id] === 1) setInfo(artisan ? artisan.freed : `${def.name} : bâti.`)
    else setInfo(`${def.name} : niveau ${now[id]}. ${def.levels[now[id]].grants}.`)
    flashWorks(id)
  }
})

const hubDepartView = computed(() => {
  const next = hubNextLevel.value
  if (!next) return { label: 'Fin de l’aventure', ending: true }
  return { label: next.isReturn ? `Aller dans ${next.name}` : `Partir vers ${next.name}`, ending: false }
})

/** Les matériaux de la colonne : la pierre de résurrection n'y figure qu'à plusieurs. */
const sideMaterialLabels = computed(() =>
  Object.fromEntries(Object.entries(MATERIAL_LABELS).filter(([key]) => !BELT_MATERIALS.includes(key) && (groupCampaign.value || key !== 'resurrection_stone'))),
)

const hubMaterialsView = computed(() =>
  Object.entries(hero.value?.materials ?? {})
    .filter(([material, quantity]) => quantity > 0 && !BELT_MATERIALS.includes(material))
    .map(([material, quantity]) => ({
      material,
      quantity,
      label: MATERIAL_LABELS[material] ?? material,
      style: materialIconStyle(material),
      // (ce qui a un prix se vend ici : les gemmes)
      price: MATERIAL_PRICES[material] ?? 0,
    })),
)

/** (les bombes se fabriquent à l'établi de la forge, avec la ceinture : pas dans les provisions) */
const isBeltRecipe = (recipe) => recipe.result?.kind === 'material' && BELT_MATERIALS.includes(recipe.result.material)
/** Les recettes du bâtiment ouvert : celles d'un niveau qu'il n'a pas encore sont là, sous clé. */
const campRecipesView = computed(() => {
  const buildingId = campSpot.value
  if (!run.value || !BUILDINGS[buildingId]) return []
  const batch = campBatchOf(run.value, buildingId)
  // (les armes sont celles de la classe du héros : une recette par type qu'il manie, à chaque palier)
  return recipesFor(hero.value?.classId).filter((recipe) => recipe.camp?.building === buildingId && !isBeltRecipe(recipe)).map((recipe) => {
    const view = recipeView(recipe)
    const lock = recipeLockOf(run.value, heroId.value, recipe.id)
    const quantity = recipe.result?.kind === 'equipment' ? 1 : (recipe.result?.quantity ?? 1) * batch
    return {
      ...view,
      quantity: quantity > 1 ? quantity : null,
      ...(lock ? { craftable: false, dim: true, locked: `Niveau ${lock.level}` } : {}),
    }
  })
})

/** L'établi : chaque outil, le temps qu'il demande par ressource (en secondes), ce que coûte son prochain rang. */
const toolBenchView = computed(() => {
  if (!run.value || !hero.value) return []
  return TOOL_IDS.map((id) => {
    const tool = TOOLS[id]
    const plan = toolUpgradeOf(run.value, heroId.value, id)
    return {
      id,
      label: plan.tier ? toolLabel(id, plan.tier) : tool.name,
      icon: tool.icon(plan.tier),
      tier: plan.tier,
      maxTier: TOOL_MAX_TIER,
      // (un outil qui ne récolte rien — la pelle — montre ce qu'il dégage : le tertre d'un coffre enfoui)
      works: (Object.entries(RESOURCE_TABLE).some(([, table]) => table.tool === id)
        ? Object.entries(RESOURCE_TABLE).filter(([, table]) => table.tool === id).map(([type, table]) => ({ key: type, table, type }))
        : Object.entries(WORK_TABLE).filter(([, table]) => table.tool === id).map(([type, table]) => ({ key: type, table, type })))
        .map(({ type, table }) => ({
          key: type,
          name: table.name,
          style: table.drops?.[0] ? materialIconStyle(table.drops[0].material) : { backgroundImage: `url('${table.icon}')`, backgroundSize: 'contain', backgroundRepeat: 'no-repeat', backgroundPosition: 'center' },
          now: harvestSecondsAt(type, plan.tier),
          next: plan.next ? harvestSecondsAt(type, plan.next) : null,
        })),
      next: plan.next
        ? { label: toolLabel(id, plan.next), icon: tool.icon(plan.next), costs: forgeCostsView({ materials: plan.cost }), affordable: plan.enough, forge: plan.forge }
        : null,
    }
  })
})

const bombBenchView = computed(() => {
  const recipe = RECIPES.find((entry) => entry.category === 'camp' && isBeltRecipe(entry))
  if (!run.value || !hero.value || !recipe) return null
  const batch = campBatchOf(run.value, recipe.camp?.building)
  return { recipeId: recipe.id, count: heroBombs.value, icon: BOMB_ICON, costs: forgeCostsView({ materials: recipe.materials }), affordable: canCraftRecipe(recipe), batch }
})

/** Ce qui vient de sortir de l'établi (un outil, ou 'bomb') : sa carte s'illumine un instant. */
const benchFlash = ref('')
let benchFlashTimer = null

function flashBench(id) {
  benchFlash.value = ''
  clearTimeout(benchFlashTimer)
  requestAnimationFrame(() => {
    benchFlash.value = id
    benchFlashTimer = setTimeout(() => { benchFlash.value = '' }, 950)
  })
}

async function handleToolUpgrade(toolId) {
  if (!run.value) return
  const result = await act('upgradeTool', toolId)
  if (!result?.ok) {
    if (result?.reason) setInfo(result.reason)
    playSfx('deny')
  } else {
    playUiSound(UI_SOUND_BANK.craft, 0.35)
    playSfx('sparkle')
    flashBench(toolId)
  }
  persistRun()
}

async function handleBombCraft() {
  const bench = bombBenchView.value
  if (!run.value || !bench) return
  const result = await act('craftItem', bench.recipeId)
  if (!result?.ok) {
    if (result?.reason) setInfo(result.reason)
    playSfx('deny')
  } else {
    playUiSound(UI_SOUND_BANK.craft, 0.3)
    flashBench('bomb')
  }
  persistRun()
}

/** Coût (or + matériaux) en pastilles « possédé / requis ». */
function forgeCostsView(cost) {
  const player = hero.value
  const list = []
  if (cost.goldCost > 0) {
    list.push({ key: 'gold', icon: '/assets/Icons/gold_coin.png', label: 'Or', owned: player.gold, needed: cost.goldCost, enough: player.gold >= cost.goldCost })
  }
  for (const [material, needed] of Object.entries(cost.materials ?? {})) {
    const owned = player.materials[material] ?? 0
    list.push({ key: material, style: materialIconStyle(material), label: MATERIAL_LABELS[material] ?? material, owned, needed, enough: owned >= needed })
  }
  return list
}

const forgeDetailView = computed(() =>
  forgeSelectedItem.value ? { ...itemSheetView(forgeSelectedItem.value), isNew: false, versus: null } : null,
)

const forgeUpgradeView = computed(() => {
  const cost = forgeUpgradeCost.value
  const item = forgeSelectedItem.value
  if (!cost || !item || !run.value) return null
  const stock = hero.value.materials.stability_shard ?? 0
  const shardCost = forgeStabilityShardCost.value
  return {
    next: (item.enhancementLevel ?? 0) + 1,
    costs: forgeCostsView(cost),
    rate: cost.successRate ?? 1,
    affordable: Boolean(cost.canAfford),
    shard: (cost.successRate ?? 1) < 1 ? { cost: shardCost, stock, style: materialIconStyle('stability_shard'), enabled: stock >= shardCost } : null,
  }
})

// La case « protéger du recul » ne reste pas cochée dans le dos du joueur : elle se décoche quand on
// change d'objet, quand il n'a plus assez d'éclats, ou quand l'amélioration ne peut pas échouer.
watch(
  () => [forgeSelectedItemId.value, Boolean(forgeUpgradeView.value?.shard?.enabled)],
  ([itemId, enabled], [itemBefore] = []) => {
    if (!enabled || itemId !== itemBefore) forgeUseStabilityShard.value = false
  },
)

const forgeAscendView = computed(() => {
  const cost = forgeRarityUpgradeCost.value
  if (!cost || !run.value) return null
  return {
    label: rarityLabel(cost.nextRarity),
    color: rarityColor(cost.nextRarity),
    costs: forgeCostsView(cost),
    rate: cost.successRate ?? 1,
    affordable: Boolean(cost.canAfford),
  }
})

const forgeResultView = computed(() => {
  const result = forgeResult.value
  if (!result) return null
  if (!result.ok) return { tone: 'error', text: result.reason ?? 'Impossible.' }
  if (result.success) {
    if (result.newRarity) return { tone: 'good', text: `Transcendé : ${rarityLabel(result.newRarity)}`, sub: (result.affixes ?? []).join(' · ') }
    return { tone: 'good', text: 'Amélioration réussie !' }
  }
  if (result.newRarity !== undefined) return { tone: 'bad', text: 'Transcendance échouée', sub: 'La rareté est conservée.' }
  if (result.protectedByShard) return { tone: 'bad', text: 'Échec', sub: 'L’éclat de stabilité a évité le recul.' }
  return { tone: 'bad', text: 'Échec', sub: 'La pièce perd un niveau.' }
})

const benchAddSocketView = computed(() => {
  const info = forgeSocketInfo.value
  return info ? { enabled: Boolean(info.canAddSocket), stock: info.chiselStock ?? 0, cap: info.cap ?? 0 } : null
})

/* ───────── Combat : vues « prêtes à afficher » pour CombatScreen ───────── */
const combatPlayerView = computed(() => {
  const view = activeCombatView.value
  const player = hero.value
  return {
    name: player?.name ?? '',
    hp: player?.hp ?? 0,
    maxHp: stats.value?.maxHp ?? player?.hp ?? 1,
    mana: player?.mana ?? 0,
    maxMana: stats.value?.maxMana ?? player?.mana ?? 0,
    hasMana: true,
    ap: view?.playerAp ?? 0,
    maxAp: stats.value?.ap ?? 0,
    effects: playerEffectPills.value,
    auras: auraKindsOf(heroCombat.value?.playerEffects),
  }
})

const combatEnemyView = computed(() => {
  const view = activeCombatView.value
  return {
    name: (view?.group ? foeLabelsOf(view)[view.enemyRefId] : null) ?? view?.enemyName ?? '',
    boss: Boolean(view?.enemyIsBoss),
    hp: view?.enemyHp ?? 0,
    maxHp: view?.enemyStats?.maxHp ?? 1,
    mana: view?.enemyMana ?? 0,
    maxMana: view?.enemyStats?.maxMana ?? 0,
    hasMana: combatEnemyHasMana.value,
    ap: view?.enemyAp ?? 0,
    maxAp: view?.enemyStats?.ap ?? 0,
    effects: [...(view && !view.enemyIsBoss && floorHas('enraged') ? [{ id: 'floor-enraged', label: 'Enragé', cls: 'eff-debuff', turns: 0 }] : []), ...enemyEffectPills.value],
    auras: auraKindsOf(heroCombat.value?.enemyEffects),
  }
})

/** Pourquoi une action coûtant `apCost` PA et `manaCost` mana est refusée ('' si possible). */
function combatBlockReason(apCost, manaCost = 0, remaining = 0) {
  const battle = heroCombat.value
  if (!battle) return ''
  if (battle.actor !== 'player' || combatFeedHold.value) return 'Attends ton tour'
  if (battle.group && heroWaiting.value) {
    const turnOf = battle.turnOf
    if (battle.party?.[heroId.value]?.down) return 'Tu es à terre'
    return turnOf && turnOf !== heroId.value ? `C’est le tour de ${run.value?.players?.[turnOf]?.name ?? 'ton allié'}` : 'Tu as fini ton tour'
  }
  if (remaining > 0) return `Recharge : ${remaining} tour${remaining > 1 ? 's' : ''}`
  if (battle.playerAp < apCost) return 'Pas assez de PA'
  if ((hero.value.mana ?? 0) < manaCost) return 'Pas assez de mana'
  return ''
}

const combatAttackView = computed(() => {
  const apCost = stats.value?.normalAttackCost ?? 2
  return { ready: normalAttackReady(), apCost, blocked: combatBlockReason(apCost) }
})

const combatSkillsView = computed(() => {
  const battle = heroCombat.value
  if (!battle) return []
  return unlockedPlayerSkills.value.map((skill, index) => {
    const manaCost = effectiveSkillManaCost(skill)
    const remaining = battle.playerCooldowns[skill.id] ?? 0
    return {
      id: skill.id,
      index: index + 1,
      name: skill.name,
      description: skill.description,
      icon: skillIcon(skill, currentClass.value?.id),
      apCost: skill.apCost,
      manaCost,
      cooldown: skill.cooldown ?? 0,
      remaining,
      ready: skillReady(skill),
      blocked: combatBlockReason(skill.apCost, manaCost, remaining),
    }
  })
})

const combatItemGroupsView = computed(() =>
  combatConsumableGroups.value.map((group) => ({
    id: group.id,
    label: group.label,
    icon: group.icon,
    items: group.items.map((item) => ({
      ...inventorySlotView(item),
      effect: consumableDescription(item.effect, item),
      usable: canUseConsumable(item),
      reason: consumableDisableReason(item),
    })),
  })),
)

const combatLogView = computed(() => combatLogEntries.value.map((text) => ({ text: normalizeCombatLog(text), cls: combatLogClasses(text) })))

const combatWarning = computed(() => {
  const battle = heroCombat.value
  if (!battle) return ''
  const foes = battle.foes ?? [battle]
  const trials = foes.filter(foe => foe.enemyCharge?.replies)
  if (trials.length) {
    return trials.map(foe => {
      const charge = foe.enemyCharge
      const { safe, progress } = trialResult(charge, heroId.value, foe.enemyHp, hero.value.mana, stats.value.maxMana, battle.playerAp)
      return [safe ? 'Zone ✓ −80 %' : 'Zone', charge.text, progress].filter(Boolean).join(' · ')
    }).join(' / ')
  }
  const charge = battle.enemyCharge ?? foes.find(foe => foe.enemyCharge)?.enemyCharge
  return charge ? `${charge.text} Attaque puissante au prochain tour !` : ''
})

/** Rappel affiché pendant le combat du tutoriel. */
const combatHint = computed(() => {
  const battle = heroCombat.value
  if (!battle || !run.value?.metadata?.isTutorial) return ''
  if (battle.actor === 'enemy') return 'L’ennemi agit. Attends qu’il passe la main.'
  if (battle.actor !== 'player') return ''
  return battle.playerAp <= 0 ? 'Plus de PA : termine ton tour.' : 'Dépense tes PA pour attaquer, puis termine ton tour.'
})

/* ───────── Inventaire en grille : objets « prêts à afficher » pour InventoryPanel ───────── */
const STAT_ICONS = { atk: '/assets/Icons/gear/sword.png', def: '/assets/Icons/gear/armor.png' }
const STAT_NAMES = { atk: 'Attaque', def: 'Défense' }
const ITEM_KIND_LABELS = { spirit_stone: 'Pierre d’esprit', material: 'Matériau' }

function inventorySlotView(item) {
  return {
    id: item.id,
    icon: itemIcon(item),
    name: itemDisplayName(item),
    color: rarityColor(item.rarity),
    rarity: item.rarity,
    quantity: item.kind === 'consumable' ? (item.quantity ?? 0) : null,
    isNew: itemIsNew(item.id),
    perfect: item.quality === 'perfect',
    qualityIcon: itemQuality(item)?.icon ?? '',
    // arme d'une autre classe : la case porte un cadenas
    unusable: isWeapon(item) && !canWield(hero.value?.classId, item),
    // mieux que l'objet porté au même emplacement : la case porte une flèche
    upgrade: isUpgradeFor(item),
  }
}

const inventoryGroupViews = computed(() =>
  inventoryGroups.value.map((group) => ({
    id: group.id,
    label: group.label,
    icon: group.icon,
    hasNew: inventoryGroupHasNew(group.id),
    items: group.items.map(inventorySlotView),
  })),
)

const inventoryEquippedView = computed(() =>
  EQUIP_SLOTS.map((slot) => {
    const item = hero.value?.equipment?.[slot.id] ?? null
    return { ...slot, item: item ? inventorySlotView(item) : null }
  }),
)

function inventoryWornItem(itemId) {
  return Object.values(hero.value?.equipment ?? {}).find((entry) => entry?.id === itemId) ?? null
}

const inventorySelectedItem = computed(() => {
  const id = inventorySelectedId.value
  if (!run.value || !id) return null
  return hero.value.inventory.find((entry) => entry.id === id) ?? inventoryWornItem(id)
})

/** Fiche « prête à afficher » d'un objet (voir ItemSheet), comparée à l'équipement porté. */
function itemSheetView(item) {
  const isEquipment = item.kind === 'equipment'
  const equipped = isEquipment && hero.value.equipment?.[item.slot]?.id === item.id
  const worn = isEquipment && !equipped ? equippedItemForComparison(item) : null
  return {
    ...inventorySlotView(item),
    kind: item.kind,
    slot: item.slot ?? '',
    slotIcon: EQUIP_SLOTS.find((slot) => slot.id === item.slot)?.icon ?? '',
    equipped,
    rarityLabel: rarityLabel(item.rarity),
    quality: itemQuality(item),
    typeLabel: isWeapon(item) ? (WEAPON_TYPES[item.weaponType]?.label ?? 'Arme') : (ITEM_KIND_LABELS[item.kind] ?? ''),
    wield: wieldInfo(item),
    // les équipements montrent leurs stats en tuiles : pas de doublon en texte
    description: isEquipment ? (item.description ?? '') : itemDescription(item),
    affixes: itemAffixes(item),
    stats: isEquipment
      ? equipmentCompareRows(item)
          .map((row) => ({
            id: row.id,
            label: row.label,
            icon: STAT_ICONS[row.id],
            tip: STAT_NAMES[row.id],
            value: row.candidate,
            delta: worn ? row.delta : 0,
          }))
          // une armure sans attaque n'affiche pas « ATK 0 », sauf si elle en fait perdre
          .filter((stat) => stat.value !== 0 || stat.delta !== 0)
      : [],
    versus: worn
      ? {
          name: itemDisplayName(worn),
          color: rarityColor(worn.rarity),
          deltas: bonusCompareRows(item)
            .filter((row) => row.delta !== 0)
            .map((row) => ({ id: row.id, label: row.label, text: row.deltaText, delta: row.delta })),
        }
      : null,
    sellPrice: itemSellPrice(item),
    canUse: item.kind === 'consumable' && canUseConsumable(item),
    useReason: item.kind === 'consumable' ? consumableDisableReason(item) : '',
    // une pierre d'esprit non identifiée se lit aussi à la loupe, sans expérience (une loupe par pierre)
    loupe: item.kind === 'spirit_stone' && !item.identified ? loupeView() : null,
  }
}

function loupeView() {
  const count = hero.value?.materials?.jeweler_loupe ?? 0
  const reason = heroCombat.value ? 'Pas en plein combat.' : count < 1 ? 'Il te faut une Loupe de sertisseur : elle se forge au campement.' : ''
  return { count, ok: !reason, reason }
}

async function identifyWithLoupe(stoneId) {
  const result = await act('identifySpiritStone', stoneId, 'loupe')
  if (!result?.ok) {
    setInfo(result?.reason ?? '')
    playSfx('deny')
    return
  }
  playUiSound(UI_SOUND_BANK.levelUp, 0.25)
  persistRun()
}

const inventoryDetailView = computed(() => (inventorySelectedItem.value ? itemSheetView(inventorySelectedItem.value) : null))

const lootView = computed(() => {
  const loot = lootModal.value
  if (!loot || !run.value) return null
  return {
    // à plusieurs, un combat peut compter plusieurs ennemis : le titre reste court
    chestIcon: loot.chestIcon,
    source: loot.group && String(loot.enemyName ?? '').includes(',') ? `${String(loot.enemyName).split(',').length} ennemis vaincus` : (loot.enemyName ?? ''),
    banner: loot.banner ?? (loot.bag ? 'Son butin est resté sur place : fouille la bourse sur la carte.' : ''),
    xp: loot.xp ?? 0,
    gold: loot.gold ?? 0,
    materials: (loot.materials ?? []).map((entry) => ({
      key: entry.material,
      label: MATERIAL_LABELS[entry.material] ?? entry.material,
      quantity: entry.quantity,
      style: materialIconStyle(entry.material),
    })),
    items: (loot.items ?? []).map((item) => ({ ...itemSheetView(item), isNew: false })),
  }
})

const merchantStockView = computed(() => {
  const gold = hero.value?.gold ?? 0
  return wanderingMerchantStock.value.map((item) => ({
    ...itemSheetView(item),
    isNew: false,
    price: item.merchantPrice,
    sold: Boolean(item.soldOut),
    affordable: gold >= item.merchantPrice,
  }))
})

function selectInventoryItem(itemId) {
  inventorySelectedId.value = itemId
  markInventoryItemSeen(itemId)
}

// Garde toujours une case sélectionnée : après une vente, la suivante prend sa place.
let inventorySelectedIndex = 0
watch(
  () => [
    inventoryModalOpen.value,
    inventoryActiveGroup.value?.id ?? '',
    (inventoryActiveGroup.value?.items ?? []).map((item) => item.id).join('|'),
  ],
  ([open, groupId], previous = []) => {
    if (!open) return
    const items = inventoryActiveGroup.value?.items ?? []
    const index = items.findIndex((item) => item.id === inventorySelectedId.value)
    if (index >= 0) {
      inventorySelectedIndex = index
      return
    }
    const sameGroup = groupId === previous[1]
    if (sameGroup && previous[0] && inventoryWornItem(inventorySelectedId.value)) return
    const next = items[Math.min(sameGroup ? inventorySelectedIndex : 0, items.length - 1)] ?? null
    inventorySelectedId.value = next?.id ?? null
  },
)

const PAD_SIDES = [
  { id: 'left', label: 'À gauche' },
  { id: 'right', label: 'À droite' },
]

const KEY_HINTS = [
  { key: 'E', icon: MENU_ICONS.interact, label: 'Interagir' },
  { key: 'Tab', icon: MENU_ICONS.targetCycle, label: 'Changer de cible' },
  { key: 'I', icon: MENU_ICONS.bag, label: 'Inventaire' },
  { key: 'K', icon: MENU_ICONS.skills, label: 'Compétences' },
  { key: 'P', icon: MENU_ICONS.talents, label: 'Passifs' },
  { key: 'B', icon: MENU_ICONS.character, label: 'Caractéristiques' },
  { key: 'J', icon: MENU_ICONS.quests, label: 'Quêtes' },
  { key: 'M', icon: GLYPHS.scroll, label: 'Carte' },
]

const INTERACTION_ICONS = {
  npc: '/assets/Icons/quest.png',
  npc_done: GLYPHS.check,
  runic_forge: '/assets/Icons/runic_forge.svg',
  chest: '/assets/Icons/ui/key.png',
  resource: '/assets/Icons/backpack.png',
  lever: '/assets/Icons/levier-non-actionne.png',
  bag: '/assets/Icons/loot_bag.svg',
  ally: '/assets/Icons/coop.svg',
  corpse: '/assets/Icons/resurrection_stone.svg',
  fallen: '/assets/Icons/backpack.png',
  barrel: MAP_BARREL_SPRITE,
}

/** Action contextuelle du bouton « E » : la cible choisie parmi ce qui est à portée du héros. */
const primaryInteraction = computed(() => {
  const target = primaryInteractionTarget.value
  return target
    ? {
        label: target.label,
        done: Boolean(target.done),
        // une récolte en cours : son avancée (de 0 à 1) et les secondes qu'il reste
        busy: Boolean(target.busy),
        progress: target.progress ?? 0,
        left: target.left ?? 0,
        icon: target.icon ?? INTERACTION_ICONS[target.type] ?? '/assets/Icons/use_action.svg',
      }
    : null
})

/** Pastilles de choix, affichées seulement quand plusieurs cibles sont à portée. */
const interactionOptions = computed(() => {
  const choices = interactionChoices.value
  if (choices.length < 2 || !run.value) return []
  const { x: px, y: py } = hero.value.position
  return choices.map((choice) => {
    const info = describeInteraction(choice)
    const dir = choice.y < py ? 'up' : choice.y > py ? 'down' : choice.x < px ? 'left' : choice.x > px ? 'right' : 'here'
    return {
      key: choice.key,
      choice,
      name: info.name,
      label: info.label,
      done: Boolean(info.done),
      icon: info.icon ?? INTERACTION_ICONS[info.type] ?? '/assets/Icons/use_action.svg',
      dir,
      focused: choice.key === focusedInteraction.value?.key,
    }
  })
})

/* Écran étroit : les pastilles sont compactes (icône seule), on choisit d'abord, on agit ensuite. */
const compactLayout = ref(false)
let compactQuery = null
function syncCompactLayout() {
  compactLayout.value = Boolean(compactQuery?.matches)
}
onMounted(() => {
  compactQuery = window.matchMedia('(max-width: 900px)')
  syncCompactLayout()
  compactQuery.addEventListener('change', syncCompactLayout)
})
onBeforeUnmount(() => compactQuery?.removeEventListener('change', syncCompactLayout))

/** Pastille touchée : sur grand écran on interagit tout de suite ; en compact, le premier appui choisit. */
function chooseInteraction(option) {
  if (compactLayout.value && !option.focused) {
    interactionFocusKey.value = option.key
    return
  }
  triggerInteraction(option.choice)
}

function openSystemMenu() {
  abandonArmed.value = false
  systemMenuOpen.value = true
}

function closeSystemMenu() {
  systemMenuOpen.value = false
  abandonArmed.value = false
}

const dockActions = computed(() => [
  {
    id: 'inventory',
    icon: MENU_ICONS.bag,
    label: newUpgradeCount.value ? 'Inventaire (I) — mieux que ton équipement !' : newInventoryCount.value ? 'Inventaire (I) — nouvel objet' : 'Inventaire (I)',
    badge: newInventoryCount.value,
    badgeTone: newUpgradeCount.value ? 'up' : '',
    run: () => { inventoryModalOpen.value = true },
  },
  { id: 'skills', icon: MENU_ICONS.skills, label: 'Compétences (K)', badge: 0, run: () => { skillsModalOpen.value = true } },
  { id: 'passives', icon: MENU_ICONS.talents, label: 'Passifs (P)', badge: passivePointBadge.value, run: () => { passivesModalOpen.value = true } },
  { id: 'stats', icon: MENU_ICONS.character, label: 'Caractéristiques (B)', badge: 0, run: () => { characteristicsModalOpen.value = true } },
  { id: 'gear', icon: MENU_ICONS.gear, label: 'Équipement et butin', badge: 0, active: sideSheetOpen.value, run: () => { sideSheetOpen.value = true } },
  { id: 'quests', icon: MENU_ICONS.quests, label: 'Quêtes (J)', badge: activeQuestsList.value.filter((quest) => quest.isComplete).length, active: questPanelOpen.value, run: () => { questPanelOpen.value = !questPanelOpen.value } },
  ...(run.value?.metadata?.isTutorial
    ? []
    : [{ id: 'coop', icon: MENU_ICONS.party, label: 'Jouer à plusieurs', badge: coop.role === 'host' ? coop.guests.length : 0, active: coop.roomOpen, run: () => { coop.roomOpen = true } }]),
  { id: 'menu', icon: MENU_ICONS.system, label: 'Menu (Échap)', badge: 0, run: openSystemMenu },
])

/*
 * Sur téléphone, la barre du bas tient en cinq médaillons, chacun avec son nom : Sac, Héros, Quêtes,
 * Groupe, Menu. « Héros » regroupe ce qui concerne le personnage (compétences, passifs,
 * caractéristiques, équipement et butin) : un appui ouvre un volet au-dessus de la barre. Tous les
 * écrans restent à un ou deux appuis.
 */
const dockGroupOpen = ref('')
const mobileDock = computed(() => {
  const by = Object.fromEntries(dockActions.value.map((entry) => [entry.id, entry]))
  const heroItems = [
    { ...by.skills, short: 'Compétences', hint: 'Tes attaques et tes sorts' },
    { ...by.passives, short: 'Passifs', hint: by.passives.badge ? `${by.passives.badge} point${by.passives.badge > 1 ? 's' : ''} à placer` : 'Tes talents' },
    { ...by.stats, short: 'Caractéristiques', hint: 'Vie, attaque, défense…' },
    { ...by.gear, short: 'Équipement et butin', hint: partyView.value.length ? 'Groupe, objets portés, matériaux' : 'Objets portés et matériaux' },
  ]
  const heroBadge = heroItems.reduce((sum, entry) => sum + (Number(entry.badge) || 0), 0)
  return [
    { ...by.inventory, short: 'Sac' },
    {
      id: 'hero',
      icon: `/assets/Icons/class_${hero.value?.classId ?? 'warrior'}.svg`,
      label: heroBadge ? `Héros : compétences, passifs, caractéristiques, équipement — ${heroBadge} point${heroBadge > 1 ? 's' : ''} de passif à placer` : 'Héros : compétences, passifs, caractéristiques, équipement',
      short: 'Héros',
      title: hero.value?.name ?? 'Héros',
      badge: heroBadge,
      active: dockGroupOpen.value === 'hero',
      group: heroItems,
    },
    { ...by.quests, short: 'Quêtes' },
    ...(by.coop ? [{ ...by.coop, short: 'Groupe' }] : []),
    { ...by.menu, short: 'Menu' },
  ]
})
const dockGroupView = computed(() => mobileDock.value.find((entry) => entry.group && entry.id === dockGroupOpen.value) ?? null)

/** Un appui sur un médaillon de la barre : ouvrir son écran, ou déplier son volet. */
function runDockEntry(entry) {
  if (entry.group) {
    dockGroupOpen.value = dockGroupOpen.value === entry.id ? '' : entry.id
    if (dockGroupOpen.value) {
      // clavier, manette : le premier choix du volet reçoit le focus
      nextTick(() => document.querySelector('.gs-dock-drawer__item')?.focus({ preventScroll: true }))
    }
    return
  }
  dockGroupOpen.value = ''
  entry.run()
}

function closeDockGroup() {
  if (!dockGroupOpen.value) return
  const id = dockGroupOpen.value
  dockGroupOpen.value = ''
  nextTick(() => document.querySelector(`.gs-dock-btn--${id}`)?.focus({ preventScroll: true }))
}

// un combat commence, on change d'écran, une fenêtre s'ouvre au clavier : le volet se referme
watch(
  () => [
    Boolean(heroCombat.value),
    isInHub.value,
    Boolean(run.value),
    inventoryModalOpen.value,
    skillsModalOpen.value,
    passivesModalOpen.value,
    characteristicsModalOpen.value,
    systemMenuOpen.value,
    coop.roomOpen,
  ],
  () => {
    dockGroupOpen.value = ''
    atlasOpen.value = false
    sideSheetOpen.value = false
  },
)

const gameInput = useGameInput({
  move: (dx, dy) => handleMove(dx, dy),
  stepMs: () => heroStepMs.value,
  canMove: () =>
    Boolean(run.value) &&
    !heroCombat.value &&
    !run.value.gameOver &&
    !isInHub.value &&
    !sideSheetOpen.value && !dockGroupOpen.value && !questPanelOpen.value &&
    !topOverlay(),
  actions: {
    interact: () => triggerPrimaryInteraction(),
    dismiss: dismissVisibleNotice,
    cycleTarget: () => cycleInteractionFocus(),
    inventory: () => { inventoryModalOpen.value = true },
    skills: () => { skillsModalOpen.value = true },
    passives: () => { passivesModalOpen.value = true },
    stats: () => { characteristicsModalOpen.value = true },
    quests: () => { questPanelOpen.value = !questPanelOpen.value },
    menu: () => { if (run.value && !isInHub.value) openSystemMenu() },
  },
})

function keyHandler(event) {
  const targetTag = event.target?.tagName?.toLowerCase()
  if (targetTag === 'input' || targetTag === 'select' || targetTag === 'textarea') {
    return
  }
  // liste déroulante ouverte ou focalisée : ses touches (frappe, Échap) lui appartiennent
  if (event.target?.closest?.('[role="combobox"], [role="listbox"]')) {
    return
  }
  if (!run.value || run.value.gameOver) {
    return
  }
  // pendant une épreuve de réflexes, les touches sont à elle (voir StageTrial)
  if (reflexTrial.value) {
    event.preventDefault()
    return
  }
  // pendant la cinématique d'un boss, le jeu ne répond pas : seule Échap agit (elle la passe)
  if (bossCinematic.value) {
    event.preventDefault()
    if (event.key === 'Escape') skipBossCinematic()
    return
  }

  const key = event.key.toLowerCase()
  if (key === 'm' && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey &&
      !isInHub.value && !heroCombat.value && !chatOpen.value &&
      (atlasOpen.value || (!topOverlay() && !sideSheetOpen.value && !questPanelOpen.value && !dockGroupOpen.value))) {
    event.preventDefault()
    atlasOpen.value = !atlasOpen.value
    return
  }
  if (atlasOpen.value) return
  if (key === 'escape' && !event.defaultPrevented && dismissVisibleNotice()) {
    event.preventDefault()
    return
  }
  if (forgeGame.value) {
    if (key === ' ' || key === 'enter') {
      event.preventDefault()
      if (forgeGame.value.status === 'done') closeForgeGame()
      else forgeGameStrike()
    }
    return
  }
  if (portalConfirmModal.value) {
    if (key === 'enter') {
      confirmPortalMove()
    } else if (key === 'escape') {
      cancelPortalMove()
    }
    return
  }
  // Entrée : ouvrir la discussion du groupe (le curseur va dans le champ ; Échap la referme)
  if (key === 'enter' && chatAvailable.value && !chatOpen.value && !event.defaultPrevented && !event.target?.closest?.('button, a, [role="button"]')) {
    event.preventDefault()
    chatOpen.value = true
    return
  }
  if (key === 'escape') {
    if (event.defaultPrevented) return
    if (chatOpen.value) {
      chatOpen.value = false
      return
    }
    const overlay = topOverlay()
    if (dockGroupOpen.value) closeDockGroup()
    else if (questPanelOpen.value) questPanelOpen.value = false
    else if (sideSheetOpen.value) sideSheetOpen.value = false
    else if (overlay?.matches('.overlay-meta')) overlay.click()
    else if (!overlay && isInHub.value && campSpot.value) closeCampSpot()
    else if (!overlay && !isInHub.value) openSystemMenu()
    return
  }
  if (key === 'j') {
    event.preventDefault()
    questPanelOpen.value = !questPanelOpen.value
    return
  }
  if (key === 'i') {
    event.preventDefault()
    inventoryModalOpen.value = !inventoryModalOpen.value
    return
  }
  if (key === 'b') {
    event.preventDefault()
    characteristicsModalOpen.value = !characteristicsModalOpen.value
    return
  }
  if (key === 'k') {
    event.preventDefault()
    skillsModalOpen.value = !skillsModalOpen.value
    return
  }
  if (key === 'p') {
    event.preventDefault()
    passivesModalOpen.value = !passivesModalOpen.value
    return
  }
  if (!heroCombat.value) {
    // Déplacements (flèches / ZQSD / WASD / manette / pad tactile) : voir useGameInput.
    if (key === 'e') {
      event.preventDefault()
      // face à un bloc : E le tient tant qu'elle est enfoncée (voir grabStart)
      if (focusedInteraction.value?.kind === 'block') {
        if (!event.repeat) grabStart()
      } else if (!event.repeat || !blockGrab.value) triggerPrimaryInteraction()
    }
    if (key === 'tab' && interactionChoices.value.length > 1 && !topOverlay() && !event.shiftKey) {
      event.preventDefault()
      cycleInteractionFocus()
    }
    if (key === 'f') {
      event.preventDefault()
      harvestAction()
    }
    if (key === 'r') {
      event.preventDefault()
      handleFieldSkill()
    }
    if (key === 'g') {
      event.preventDefault()
      placeBombAction()
    }
    if (key === 'c') {
      event.preventDefault()
      openChestAction()
    }
    return
  }

  if (heroCombat.value.actor !== 'player') {
    return
  }

  if (key === 'a') {
    useNormalAttack()
  }
  if (key === 'v') {
    attemptFleeAction()
  }
  if (key === ' ') {
    event.preventDefault()
    endTurnAction()
  }
  const skillIndexByKey = {
    '1': 0, '2': 1, '3': 2, '4': 3, '5': 4,
    '&': 0, 'é': 1, '"': 2, "'": 3, '(': 4,
  }
  const skillIndex = skillIndexByKey[key]
  if (skillIndex != null) {
    const skill = unlockedPlayerSkills.value[skillIndex]
    if (skill) {
      event.preventDefault()
      useSkillAction(skill.id)
    }
  }
}




let stopUiSfx = null

onMounted(async () => {
  stopUiSfx = installUiSfx()
  window.addEventListener('pointerdown', primeUiSounds, { once: true, passive: true })
  window.addEventListener('keydown', primeUiSounds, { once: true })
  try {
    await initDatabase()
    dbReady.value = true
    onCampaignWritten(noteStorage)
    refreshCampaigns()
    refreshHistory()
  } catch (error) {
    dbError.value = `Erreur SQLite: ${error instanceof Error ? error.message : String(error)}`
  } finally {
    loading.value = false
  }
  window.addEventListener('keydown', keyHandler)
  window.addEventListener('keyup', keyUpHandler)
  ensureMapAnimTicker()
  syncMapPlayerToRun()
  startWorldHeartbeat()
})

onBeforeUnmount(() => {
  stopUiSfx?.()
  clearInterval(tutoCoachTimer)
  window.removeEventListener('pointerdown', primeUiSounds)
  window.removeEventListener('keydown', primeUiSounds)
  window.removeEventListener('keydown', keyHandler)
  window.removeEventListener('keyup', keyUpHandler)
  if (combatIntroTimer) {
    window.clearTimeout(combatIntroTimer)
    combatIntroTimer = null
  }
  clearCombatFxTimers()
  stopAllSpriteTickers()
  stopMusicTrack(worldMusic, true)
  stopMusicTrack(battleMusic, true)
  if (tutorialWelcomeTimer) {
    clearInterval(tutorialWelcomeTimer)
    tutorialWelcomeTimer = null
  }
  dismissNotice()
  stopMapPlayerMotion()
  stopWorldHeartbeat()
  if (mapAnimTimer.value) {
    window.clearInterval(mapAnimTimer.value)
    mapAnimTimer.value = null
  }
  stopNpcDialogueAnimation()
  clearLootModalTimer()
  if (merchantDepartedAutoCloseTimer) { clearTimeout(merchantDepartedAutoCloseTimer); merchantDepartedAutoCloseTimer = null }
  if (merchantArrivalAutoCloseTimer) { clearTimeout(merchantArrivalAutoCloseTimer); merchantArrivalAutoCloseTimer = null }
})
</script>

<template>
  <main class="layout" :class="{ 'layout--title': !loading && !run }">
    <div class="damage-flash" :class="{ active: damageFlashActive }"></div>
    <section v-if="loading" class="loading-screen">
      <h1>Chargement du moteur RPG...</h1>
    </section>

    <TitleScreen
      v-else-if="!run"
      v-model:name="creation.name"
      v-model:class-id="creation.classId"
      v-model:difficulty="creation.difficulty"
      :lore="MAIN_LORE"
      :classes="CLASS_DEFINITIONS"
      :difficulties="difficultyOptions"
      :class-sprite="selectedClassSprite"
      :sprite-style="animatedSpriteStripStyle"
      :sprite-fit="avatarFitStyle"
      :class-weapons="classWeaponTypes"
      :field-skills="FIELD_SKILLS"
      :class-label="classDisplayName"
      :campaigns="campaignCards"
      :max-campaigns="MAX_CAMPAIGNS"
      :slots-full="campaignSlotsFull"
      :transfer="transfer"
      :can-download="canDownloadFiles"
      :run-history="runHistory"
      :db-error="dbError || titleNotice"
      :export-message="exportMessage"
      @start="startNewGame"
      @continue="continueSavedGame"
      @tutorial="startTutorial"
      @export="exportSqliteBase64"
      @delete-campaign="deleteSavedCampaign"
      @export-open="openCampaignExport"
      @export-copy="copyCampaignExport"
      @export-file="downloadCampaignExport"
      @import-read="readCampaignImport"
      @import-confirm="confirmCampaignImport"
      @import-cancel="resetTransfer"
      @coop="openLobby"
    />

    <HubScreen
      v-else-if="isInHub"
      :sub="`Étape ${hero.mapIndex} terminée`"
      :gold="hero.gold"
      :spot="campSpotView"
      :tabs="campSectionsView"
      :tab="hubTab"
      :depart="hubDepartView"
      @tab="hubTab = $event"
      @back="closeCampSpot"
      @depart="handleGoToNextLevel"
    >
      <CampScene v-if="!campSpotView" :spots="campSpotsView" :notice="recycleToast ? '' : infoMessage" @open="openCampSpot">
        <template #party>
          <span v-for="member in campPartyView" :key="member.pid" class="campsite-hero" v-tip="member.name">
            <span class="animated-avatar" :style="avatarFitStyle(member.sprite)">
              <img class="animated-avatar-strip" :src="member.sprite" alt="" :style="animatedSpriteStripStyle(member.sprite, 4, 1)" />
            </span>
          </span>
        </template>
      </CampScene>

      <BuildingWorks v-else-if="hubTab === 'works' && worksView" :works="worksView" :flash="worksFlash === worksView.id" @give="handleContribute" />

      <CampChest v-else-if="hubTab === 'chest' && chestView" :chest="chestView" :moved="chestMoved" @take="moveChestItem('takeStoredItem', $event)" />

      <div v-else-if="hubTab === 'reforge'" class="camp-forge">
        <EnchantBench
          :items="enchantItemsView"
          :selected-id="enchantDetailView?.id ?? null"
          :detail="enchantDetailView"
          :stones="enchantStonesView"
          :pending="enchantPlan?.pending ?? null"
          :result="enchantResult"
          @select="forgeSelectedItemId = $event"
          @reforge="handleReforge"
          @choose="handleChooseReforge"
        />
      </div>

      <div v-else-if="hubTab === 'character'" class="camp-home">
        <CharacterSheet
          embedded
          :name="hero.name"
          :class-name="currentClass?.name"
          :level="hero.level"
          :xp="hero.xp"
          :next-xp="hero.nextXp"
          :stats="characterStatView"
          :equipped="inventoryEquippedView"
          :field="fieldSkillView?.skill"
          @field="fieldSheetOpen = true"
        >
          <template #avatar>
            <div class="animated-avatar" :style="avatarFitStyle(playerIdleSprite)">
              <img class="animated-avatar-strip" :src="playerIdleSprite" alt=""
                :style="animatedSpriteStripStyle(playerIdleSprite, 4, 1)" />
            </div>
          </template>
        </CharacterSheet>

        <section class="camp-rest rpg-well-dark" aria-label="Repos">
          <img class="camp-rest__icon" src="/assets/Icons/firecamp.png" alt="" />
          <div class="camp-rest__bars">
            <RpgBar kind="hp" :value="hero.hp" :max="stats.maxHp" show-value label="Points de vie" />
            <RpgBar kind="mana" :value="hero.mana" :max="stats.maxMana" show-value label="Mana" />
          </div>
          <span class="camp-rest__go" v-tip="campfireCount > 0 ? 'Rend tous les PV et tout le mana' : 'Aucun feu de camp : fabriques-en dans Provisions'">
            <RpgButton variant="green" icon="/assets/Icons/firecamp.png" :disabled="campfireCount === 0" @click="handleHubUseCampfire">
              Se reposer ×{{ campfireCount }}
            </RpgButton>
          </span>
        </section>

        <section class="camp-mats rpg-well-dark" aria-label="Matériaux">
          <template v-for="entry in hubMaterialsView" :key="entry.material">
            <button v-if="entry.price" type="button" class="rpg-cost camp-mat sell-chip" v-tip="`Vendre : ${entry.label} (+${entry.price} or)`" :aria-label="`Vendre : ${entry.label}, ${entry.price} or`" @click="sellMaterialAction(entry.material, 1)">
              <i class="rpg-mat" :style="entry.style"></i><b>{{ entry.quantity }}</b>
              <img class="sell-chip__coin" src="/assets/Icons/gold_coin.png" alt="" /><b class="sell-chip__price">+{{ entry.price }}</b>
            </button>
            <span v-else class="rpg-cost camp-mat" v-tip="entry.label">
              <i class="rpg-mat" :style="entry.style"></i><b>{{ entry.quantity }}</b>
            </span>
          </template>
          <p v-if="!hubMaterialsView.length" class="camp-empty">Aucun matériau.</p>
        </section>
      </div>

      <InventoryPanel
        v-else-if="hubTab === 'inventory'"
        embedded
        :groups="inventoryGroupViews"
        :active-group-id="inventoryActiveGroup?.id ?? ''"
        :equipped="inventoryEquippedView"
        :selected-id="inventorySelectedId"
        :detail="inventoryDetailView"
        :total="hero.inventory.length"
        @tab="selectInventoryTab"
        @select="selectInventoryItem"
        @seen="markInventoryItemSeen"
        @equip="equipAction"
        @unequip="unequipAction"
        @use="consumeItem"
        @recycle="recycleAction"
        @sell="sellAction"
        @sell-all="sellAllFromActiveCategory"
        @identify="identifyWithLoupe"
      />

      <ToolBench v-else-if="hubTab === 'tools'" :tools="toolBenchView" :flash="benchFlash" @upgrade="handleToolUpgrade" />

      <ToolBench v-else-if="hubTab === 'bombs'" :tools="[]" :bomb="bombBenchView" :flash="benchFlash" @bomb="handleBombCraft" />

      <div v-else-if="hubTab === 'upgrade' || hubTab === 'socket'" class="camp-forge">
        <ForgeBench
          v-if="hubTab === 'upgrade'"
          v-model:use-shard="forgeUseStabilityShard"
          :items="benchItemsView"
          :selected-id="forgeSelectedItemId"
          :detail="forgeDetailView"
          :level="forgeSelectedItem?.enhancementLevel ?? 0"
          :max-level="forgeSelectedItem ? maxEnhancementLevel(forgeSelectedItem) : 5"
          :upgrade="forgeUpgradeView"
          :ascend="forgeAscendView"
          :result="forgeResultView"
          @select="forgeSelectedItemId = $event; forgeResult = null"
          @upgrade="handleForgeUpgrade"
          @ascend="handleForgeRarityUpgrade"
        />
        <SocketBench
          v-else
          :items="benchItemsView"
          :selected-id="forgeSelectedItemId"
          :sockets="benchSocketsView"
          :stones="benchStonesView"
          :armed-id="armedStoneId"
          :add-socket="benchAddSocketView"
          @select="forgeSelectedItemId = $event"
          @arm="handleStoneTap"
          @insert="handleSocketTap"
          @remove="handleRemoveSpiritStone"
          @add-socket="handleAddSocket"
        />
      </div>

      <RecipePicker v-else :recipes="campRecipesView" :min-slots="8" @craft="handleHubCraft" />
    </HubScreen>

    <section v-else class="game-screen gs" :class="{ 'gs--side-open': sideSheetOpen, 'gs--dock-open': Boolean(dockGroupView) }">
      <div v-if="questPanelOpen || sideSheetOpen || dockGroupView" class="gs-veil" @click="questPanelOpen = false; sideSheetOpen = false; dockGroupOpen = ''"></div>
      <aside class="quest-panel" :class="{ open: questPanelOpen }">
        <QuestJournal :active="journalActiveView" :done="journalDoneView" @turn-in="turnInQuestAction" @close="questPanelOpen = false" />
      </aside>

      <GameHud
        :name="hero.name"
        :class-name="classDisplayName(hero.classId)"
        :level="hero.level"
        :hp="hero.hp"
        :max-hp="stats.maxHp"
        :mana="hero.mana"
        :max-mana="stats.maxMana"
        :xp="hero.xp"
        :next-xp="hero.nextXp"
        :gold="hero.gold"
        :low="!hero.dead && hero.hp <= stats.maxHp * 0.3"
        :torch-steps="torchStepsLeft(run, heroId)"
        :portrait="playerFacePortrait"
        :sprite-style="animatedSpriteStripStyle"
        @character="characteristicsModalOpen = true"
      >
        <RpgIconButton
          v-for="entry in dockActions"
          :key="entry.id"
          class="gs-dock-item"
          :class="`gs-dock-item--${entry.id}`"
          :icon="entry.icon"
          :label="entry.label"
          :badge="entry.badge"
          :badge-tone="entry.badgeTone"
          :active="entry.active"
          @click="entry.run"
        />
      </GameHud>

      <Transition name="gs-note">
        <button
          v-if="!activeCombatView && (chestEvent || infoMessage || infoGains.length || locationToast)"
          type="button" class="gs-note" :class="{ 'is-trap': chestEvent?.type === 'trap' }"
          title="Fermer" @click="dismissNotice"
        >
          <span class="gs-note__body" role="status">
            <template v-if="chestEvent">
              <strong>{{ chestEvent.title }}</strong> {{ chestEvent.desc }}
            </template>
            <template v-else-if="infoMessage">{{ infoMessage }}</template>
            <template v-else-if="infoGains.length">
              <span v-for="gain in infoGains" :key="gain.key" class="gs-gain"><b>+{{ gain.quantity }}</b><i class="rpg-mat" :style="gain.style"></i>{{ gain.label }}</span>
            </template>
            <template v-else>
              <strong v-if="locationToastNotice || locationToastLabel !== 'Vous êtes en'">{{ locationToastLabel }}</strong>
              <span>{{ locationToast }}</span>
              <template v-if="!locationToastNotice">
                <b v-for="modifier in floorModifiersView" :key="modifier.id" :class="{ 'is-hard': modifier.hard }">{{ modifier.name }}</b>
                <b v-if="floorEventView?.status === 'active'">{{ floorEventView.name }}</b>
                <b v-if="floorCoopView?.status === 'active'">{{ floorCoopView.name }}</b>
              </template>
            </template>
          </span>
          <span class="gs-note__close" aria-label="Fermer">×</span>
        </button>
      </Transition>

      <div class="gs-body">
        <div class="gs-stage" :class="{ 'gs-stage--pad-right': controlPrefs.padSide === 'right' }">
          <article class="gs-map">
            <button type="button" class="gs-atlas" :aria-label="`Agrandir la carte — ${activeMap.name}`" @click="atlasOpen = true">
              <MapChart :cols="activeMap.width" :rows="activeMap.height" :cells="mapCells" :hero="hero.position" :party="partyView" />
              <span class="gs-atlas__star" aria-hidden="true"></span>
              <svg class="gs-atlas__expand" viewBox="0 0 20 20" aria-hidden="true">
                <path d="M4 9V4h5m2 0h5v5m0 2v5h-5m-2 0H4v-5" fill="none" stroke="currentColor" stroke-width="2" />
              </svg>
            </button>
            <RpgModal :open="atlasOpen" :title="activeMap.name" width="900px" @close="atlasOpen = false">
              <MapChart expanded :viewport="mapViewport" :cols="activeMap.width" :rows="activeMap.height" :cells="mapCells" :hero="hero.position" :party="partyView" />
              <div class="gs-atlas-key">
                <b class="is-hero" style="--ink-pin: #fff9cd">{{ hero.name }}</b>
                <span v-for="member in partyView" :key="member.pid" :style="{ '--ink-pin': member.color }">
                  {{ member.name }} · {{ memberLocation(member) }}
                </span>
              </div>
              <div class="gs-atlas-key">
                <span class="is-portal" style="--ink-pin: #81baff">Portail</span>
                <span style="--ink-pin: #b9ff91">PNJ</span>
                <span class="is-chest" style="--ink-pin: #ffcc5d">Butin</span>
                <span class="is-enemy" style="--ink-pin: #ff6047">Ennemi</span>
              </div>
            </RpgModal>
            <header class="gs-locale">{{ activeMap.name }}</header>
            <div class="gs-map__edge">
              <span v-tip="mapClearedView ? 'Il ne reste aucun monstre sur cette carte' : 'Niveaux recommandés'" class="gs-map__levels rpg-chip" :class="{ 'is-cleared': mapClearedView }">
                Niv. {{ activeMap.levelRange }}<b v-if="mapClearedView" class="gs-map__cleared"><img :src="GLYPHS.check" alt="" />nettoyée</b>
              </span>
              <!-- les règles de l'étage (déjà annoncées par le bandeau d'arrivée) : une pastille qui se déplie à la demande -->
              <div v-if="floorRulesCount" class="gs-rules" :class="{ 'is-open': rulesOpen }">
                <button
                  type="button"
                  class="gs-rules__toggle rpg-chip"
                  :class="{ 'is-hard': floorRulesHard }"
                  :aria-expanded="rulesOpen"
                  aria-controls="gs-rules-list"
                  :aria-label="`Règles de cet étage : ${floorRulesCount}`"
                  data-sfx="tick"
                  @click="toggleRules"
                >
                  <img :src="GLYPHS.scroll" alt="" /><b>{{ floorRulesCount }}</b><i class="gs-rules__caret" aria-hidden="true"></i>
                </button>
                <div v-show="rulesOpen" id="gs-rules-list" class="gs-rules__list" role="group" aria-label="Règles spéciales, événement et défi de cet étage" @click.self="toggleRules">
                  <!-- (téléphone : la liste peut couvrir sa pastille, il lui faut sa propre croix) -->
                  <button type="button" class="rpg-modal__close gs-rules__close" aria-label="Replier les règles" @click="toggleRules"></button>
                  <button
                    v-for="modifier in floorModifiersView"
                    :key="modifier.id"
                    type="button"
                    class="gs-mod rpg-chip"
                    :class="{ 'is-hard': modifier.hard }"
                    v-tip="modifier.text"
                    :aria-label="`${modifier.name} : ${modifier.text}`"
                    data-sfx="tick"
                    @click="explainFloorModifier(modifier)"
                  >
                    {{ modifier.name }}<small v-if="modifier.id === 'thick_mist' && caveSky.storm">zone {{ caveSky.storm.radius }}</small>
                  </button>
                  <!-- l'événement facultatif de l'étage, et où l'on en est -->
                  <button
                    v-if="floorEventView"
                    type="button"
                    class="gs-mod gs-mod--event rpg-chip"
                    :class="`is-${floorEventView.status}`"
                    v-tip="floorEventView.text"
                    :aria-label="`Événement facultatif — ${floorEventView.name} : ${floorEventView.progress}`"
                    data-sfx="tick"
                    @click="explainFloorEvent"
                  >
                    <img :src="floorEventView.status === 'done' ? GLYPHS.check : GLYPHS.star" alt="" />{{ floorEventView.name }}<small>{{ floorEventView.progress }}</small>
                  </button>
                  <!-- le défi à plusieurs : la réserve et sa herse -->
                  <button
                    v-if="floorCoopView"
                    type="button"
                    class="gs-mod gs-mod--event gs-mod--coop rpg-chip"
                    :class="`is-${floorCoopView.status}`"
                    v-tip="floorCoopView.text"
                    :aria-label="`Défi à plusieurs — ${floorCoopView.name} : ${floorCoopView.progress}`"
                    data-sfx="tick"
                    @click="explainFloorCoop"
                  >
                    <img :src="floorCoopView.status === 'done' ? GLYPHS.check : GLYPHS.lock" alt="" />{{ floorCoopView.name }}<small>{{ floorCoopView.progress }}</small>
                  </button>
                </div>
              </div>
              <!-- ce qui arrive au héros en ce moment : pris au piège, en feu, furtif -->
              <span v-if="hero.snared" class="gs-mod gs-mod--snared rpg-chip is-hard" role="status">Pris au piège</span>
              <span v-if="hero.burning" class="gs-mod gs-mod--burning rpg-chip is-hard" role="status">Brûlure<span class="gs-mod__more"> :</span> {{ hero.burning.steps }}<span class="gs-mod__more"> pas</span></span>
              <span v-if="hero.stealth" class="gs-mod gs-mod--stealth rpg-chip" role="status">Furtif<span class="gs-mod__more"> :</span> {{ hero.stealth.steps }}<span class="gs-mod__more"> pas</span></span>
            </div>
            <CaveCanvas
              :map-id="activeMap.id"
              :cols="activeMap.width"
              follow
              :rows="activeMap.height"
              :cells="mapCells"
              :player="cavePlayer"
              :enemies="caveEnemies"
              :allies="caveAllies"
              :hazards="caveHazards"
              :blasts="caveBlasts"
              :fx="caveFx"
              :mist="caveMist"
              :light-radius="caveLightRadius"
              :night="caveSky.night"
              :storm="caveSky.storm"
              :torch-lit="(hero.visionBoostSteps ?? 0) > 0"
              :paused="Boolean(heroCombat) || Boolean(heroFallen && spectatorView)"
              :speech="playerSpeechBubble"
              :label="`Carte : ${activeMap.name}`"
              @viewport="mapViewport = $event"
              @cell-click="clickCell"
            />
            <div
              v-if="interactionOptions.length"
              class="gs-targets"
              role="group"
              aria-label="Choisir avec quoi interagir"
            >
              <span class="gs-targets__name" aria-hidden="true"><b>{{ primaryInteraction?.label }}</b></span>
              <kbd class="gs-key gs-targets__key" aria-hidden="true">Tab</kbd>
              <button
                v-for="option in interactionOptions"
                :key="option.key"
                v-tip="option.label"
                type="button"
                class="gs-target"
                :aria-label="option.label"
                :class="{ 'is-focused': option.focused, 'is-done': option.done }"
                :aria-pressed="option.focused"
                @click="chooseInteraction(option)"
              >
                <i v-if="option.dir !== 'here'" class="gs-target__dir" :class="`gs-target__dir--${option.dir}`" aria-hidden="true"></i>
                <img :src="trimmedIcon(option.icon)" alt="" />
                <span>{{ option.name }}</span>
              </button>
            </div>
          </article>

          <aside v-if="partyView.length" class="gs-bearings" aria-label="Le groupe">
            <button
              v-for="member in partyView" :key="member.pid"
              type="button" class="gs-bearing" :style="{ '--ink-pin': member.color }"
              :aria-label="`${member.name} — ${memberLocation(member)}`"
              v-tip="`${member.name} — ${memberLocation(member)}`" @click="atlasOpen = true"
            >
              <i class="gs-bearing__arrow" :class="{ 'is-dot': member.angle == null }" :style="{ rotate: (member.angle ?? 0) + 'rad' }"></i>
              <strong>{{ member.name }}</strong>
              <span>{{ member.stateLabel || (member.here ? member.distance + ' pas' : member.where) }}</span>
              <i class="gs-bearing__life"><i :style="{ width: Math.min(100, 100 * member.hp / Math.max(1, member.maxHp)) + '%' }"></i></i>
            </button>
          </aside>

          <div v-if="!heroCombat" class="gs-controls">
            <VirtualPad class="gs-controls__pad" @press="gameInput.pressDirection" @release="gameInput.releaseDirection" />
            <div class="gs-controls__actions">
              <!-- le sort de terrain de sa classe : hors de la carte, à côté des autres actions. Un appui le lance,
                   un appui long ou le « ? » ouvre sa fiche. -->
              <div v-if="fieldSkillView" class="gs-skill-box" :class="{ 'is-back': fieldSkillBack }">
                <button
                  v-tip="fieldSkillTip"
                  type="button"
                  class="rpg-ibtn gs-skill"
                  :class="{ 'is-ready': fieldSkillView.ready, 'is-spent': fieldSkillView.spent, 'is-blocked': !fieldSkillView.ready && !fieldSkillView.spent }"
                  :aria-label="`${fieldSkillView.skill.name}, sort de terrain : ${fieldSkillView.ready ? 'prêt' : fieldSkillView.reason}`"
                  :aria-disabled="!fieldSkillView.ready"
                  @pointerdown="fieldPressStart"
                  @pointerup="fieldPressEnd"
                  @pointerleave="fieldPressEnd"
                  @pointercancel="fieldPressEnd"
                  @contextmenu.prevent
                  @click="onFieldSkillClick"
                >
                  <img class="rpg-ibtn__icon" :src="fieldSkillView.skill.icon" alt="" />
                  <img v-if="!fieldSkillView.ready" class="gs-skill__wait" :src="fieldSkillView.spent ? GLYPHS.hourglass : GLYPHS.lock" alt="" />
                </button>
                <button type="button" class="gs-skill__help" :aria-label="`Que fait ${fieldSkillView.skill.name} ?`" data-sfx="tick" @click="fieldSheetOpen = true">?</button>
              </div>
              <button
                v-tip="torchBrazier ? 'Prendre du feu au brasero' : 'Allumer une torche'"
                type="button"
                class="rpg-ibtn gs-torch"
                :class="{ 'is-ready': torchBrazier }"
                :aria-label="torchBrazier ? 'Prendre du feu au brasero' : 'Allumer une torche'"
                :disabled="!quickTorchItem && !torchBrazier"
                @click="handleQuickUseTorch"
              >
                <img class="rpg-ibtn__icon" src="/assets/Icons/torche-runique.png" alt="" />
              </button>
              <button
                v-tip="heroBombs ? 'Poser une bombe (G)' : 'Aucune bombe'"
                type="button"
                class="rpg-ibtn gs-torch gs-bomb"
                :aria-label="heroBombs ? `Poser une bombe (il en reste ${heroBombs})` : 'Aucune bombe'"
                :disabled="!heroBombs"
                data-sfx="none"
                @click="placeBombAction"
              >
                <img class="rpg-ibtn__icon" :src="BOMB_ICON" alt="" />
                <span v-if="heroBombs" class="gs-bomb__count" aria-hidden="true">{{ heroBombs }}</span>
              </button>
              <button
                v-tip="primaryInteraction ? `${primaryInteraction.label} (E)` : 'Rien à portée'"
                type="button"
                class="rpg-ibtn rpg-ibtn--lg gs-action"
                :class="{ 'is-ready': primaryInteraction && !primaryInteraction.done && !primaryInteraction.busy, 'is-spent': primaryInteraction?.done, 'is-busy': primaryInteraction?.busy, 'is-held': Boolean(heldBlock) }"
                :style="primaryInteraction?.busy ? { '--busy': primaryInteraction.progress } : null"
                :disabled="!primaryInteraction"
                :aria-pressed="focusedInteraction?.kind === 'block' ? Boolean(heldBlock) : undefined"
                @pointerdown="grabStart"
                @pointerup="grabEnd"
                @pointercancel="grabEnd"
                @pointerleave="grabEnd"
                @click="triggerPrimaryInteraction"
              >
                <img class="rpg-ibtn__icon" :src="trimmedIcon(primaryInteraction?.icon ?? '/assets/Icons/use_action.svg')" alt="" />
                <span v-if="primaryInteraction?.busy" class="gs-action__left" aria-hidden="true">{{ primaryInteraction.left }}</span>
              </button>
            </div>
          </div>
        </div>

        <aside class="gs-side" aria-label="Équipement et butin">
          <button type="button" class="rpg-modal__close gs-side__close" aria-label="Fermer" @click="sideSheetOpen = false"></button>

          <!-- grand écran : le groupe est ici (sur téléphone, c'est la rangée sous la carte) -->
          <section v-if="partyView.length" class="rpg-panel gs-card gs-party-card">
            <header class="rpg-panel__title">Groupe</header>
            <ul class="gs-party-list">
              <li
                v-for="member in partyView"
                :key="member.pid"
                class="gs-party__member gs-party__member--wide"
                :class="[`is-${member.state}`, { 'is-elsewhere': !member.here }]"
              >
                <img :src="member.icon" alt="" />
                <span class="gs-party__name">{{ member.name }} <small>niv. {{ member.level }}</small></span>
                <span class="gs-party__hp" :aria-label="`${member.hp} points de vie sur ${member.maxHp}`">
                  <i :style="{ width: `${Math.max(0, Math.min(100, (member.hp / Math.max(1, member.maxHp)) * 100))}%` }"></i>
                  <b>{{ member.hp }} / {{ member.maxHp }}</b>
                </span>
                <small class="gs-party__where">{{ member.here ? member.stateLabel || 'sur ta carte' : member.where + (member.stateLabel ? ', ' + member.stateLabel : '') }}</small>
              </li>
            </ul>
          </section>

          <section class="rpg-panel gs-card">
            <header class="rpg-panel__title">Équipement</header>
            <div class="gs-slots">
              <button
                v-for="slot in EQUIP_SLOTS"
                :key="slot.id"
                v-tip="hero.equipment[slot.id] ? itemDisplayName(hero.equipment[slot.id]) : `${slot.label} : vide`"
                type="button"
                class="gs-slot"
                :class="{ 'is-empty': !hero.equipment[slot.id], 'item-perfect': hero.equipment[slot.id]?.quality === 'perfect', 'is-unique': hero.equipment[slot.id]?.rarity === UNIQUE_RARITY }"
                :style="hero.equipment[slot.id] ? { '--rarity': rarityColor(hero.equipment[slot.id].rarity) } : null"
                :disabled="!hero.equipment[slot.id]"
                @click="openItemDetail(hero.equipment[slot.id])"
              >
                <i v-if="hero.equipment[slot.id]?.rarity === UNIQUE_RARITY" class="rpg-lava" aria-hidden="true"></i>
                <img :src="hero.equipment[slot.id] ? itemIcon(hero.equipment[slot.id]) : slot.icon"
                  :data-rarity="hero.equipment[slot.id]?.rarity" alt="" />
                <span v-if="hero.equipment[slot.id]" class="gs-slot__stats">
                  <b v-if="hero.equipment[slot.id].attack">⚔{{ hero.equipment[slot.id].attack }}</b>
                  <b v-if="hero.equipment[slot.id].defense">⛨{{ hero.equipment[slot.id].defense }}</b>
                </span>
              </button>
            </div>
          </section>

          <section class="rpg-panel gs-card">
            <header class="rpg-panel__title">Ceinture</header>
            <ul class="gs-mats gs-belt">
              <li v-for="tool in beltView" :key="tool.id" v-tip="tool.label" class="gs-mat" :class="{ 'is-none': !tool.tier }" tabindex="0">
                <img class="gs-belt__icon" :src="tool.icon" alt="" />
              </li>
              <li v-tip="'Bombe'" class="gs-mat" :class="{ 'is-none': !heroBombs }" tabindex="0">
                <img class="gs-belt__icon" :src="BOMB_ICON" alt="" />
                <span class="gs-mat__qty">{{ heroBombs }}</span>
              </li>
            </ul>
          </section>

          <section class="rpg-panel gs-card">
            <header class="rpg-panel__title">Matériaux</header>
            <ul class="gs-mats">
              <li v-for="(label, key) in sideMaterialLabels" :key="key" v-tip="label" class="gs-mat"
                :class="{ 'is-none': !(hero.materials[key] > 0) }" tabindex="0">
                <span class="material-icon" :style="materialIconStyle(key)"></span>
                <span class="gs-mat__qty">{{ hero.materials[key] ?? 0 }}</span>
              </li>
            </ul>
          </section>

          <section class="rpg-panel rpg-panel--scroll gs-card gs-journal">
            <ul>
              <li v-for="(entry, index) in hero.eventLog.slice(0, 6)" :key="`recent-${index}-${entry}`">{{ entry }}</li>
            </ul>
          </section>
        </aside>
      </div>

      <!-- téléphone : cinq médaillons nommés ; « Héros » déplie un volet de quatre écrans -->
      <nav class="gs-dock-mobile" aria-label="Menus">
        <button
          v-for="entry in mobileDock"
          :key="entry.id"
          type="button"
          class="gs-dock-btn"
          :class="[`gs-dock-btn--${entry.id}`, { 'is-active': entry.active, 'has-upgrade': entry.badge && entry.badgeTone === 'up' }]"
          :aria-label="entry.label"
          :aria-pressed="entry.group ? undefined : entry.active || undefined"
          :aria-haspopup="entry.group ? 'menu' : undefined"
          :aria-expanded="entry.group ? Boolean(entry.active) : undefined"
          @click="runDockEntry(entry)"
        >
          <span class="gs-dock-btn__coin">
            <img :src="trimmedIcon(entry.icon)" alt="" />
            <span v-if="entry.badge" class="rpg-badge" :class="{ 'rpg-badge--up': entry.badgeTone === 'up' }">
              <img v-if="entry.badgeTone === 'up'" :src="GLYPHS.up" alt="" />{{ entry.badge }}
            </span>
          </span>
          <span class="gs-dock-btn__label" aria-hidden="true">{{ entry.short }}</span>
        </button>
      </nav>
      <div v-if="dockGroupView" class="gs-dock-drawer" role="menu" :aria-label="dockGroupView.short" @keydown.esc.stop="closeDockGroup">
        <header class="gs-dock-drawer__head">
          <img :src="trimmedIcon(dockGroupView.icon)" alt="" />
          <strong>{{ dockGroupView.title }}</strong>
          <button type="button" class="rpg-modal__close" aria-label="Fermer" @click="closeDockGroup"></button>
        </header>
        <button
          v-for="child in dockGroupView.group"
          :key="child.id"
          type="button"
          role="menuitem"
          class="rpg-choice gs-dock-drawer__item"
          @click="runDockEntry(child)"
        >
          <img :src="trimmedIcon(child.icon)" alt="" />
          <strong>{{ child.short }}<span v-if="child.badge" class="rpg-badge gs-dock-drawer__badge">{{ child.badge }}</span></strong>
          <small>{{ child.hint }}</small>
        </button>
      </div>

      <RpgModal :open="Boolean(lootBagView)" title="Butin commun" width="560px" @close="lootBagId = null">
        <div v-if="lootBagView" class="gs-bag">
          <p class="gs-bag__hint"><strong>{{ lootBagView.name }}</strong></p>
          <div v-if="lootBagView.materials.length" class="gs-bag__mats">
            <span v-for="entry in lootBagView.materials" :key="entry.key" class="rpg-gain" v-tip="entry.label">
              <i class="material-icon" :style="entry.style"></i>×{{ entry.quantity }}
            </span>
            <RpgButton size="sm" variant="gold" icon="/assets/Icons/backpack.png" @click="takeFromBag('materials')">Prendre les matériaux</RpgButton>
          </div>
          <ItemPicker v-if="lootBagView.items.length" :items="lootBagView.items" layout="stack" label="Objets">
            <template #actions="{ item }">
              <span v-if="item.kind === 'equipment'" class="loot__action-wrap" v-tip="item.wield?.ok === false ? item.wield.text : ''">
                <RpgButton size="sm" variant="gold" :icon="item.slotIcon" :disabled="item.wield?.ok === false" @click="takeFromBag(item.id, true)">
                  Prendre et équiper
                </RpgButton>
              </span>
              <RpgButton size="sm" :variant="item.kind === 'equipment' ? 'wood' : 'gold'" icon="/assets/Icons/backpack.png" @click="takeFromBag(item.id)">Prendre</RpgButton>
            </template>
          </ItemPicker>
        </div>
      </RpgModal>

      <RpgModal :open="Boolean(tradeView)" :title="tradeView?.take ? `Sac de ${tradeView.name}` : `Donner à ${tradeView?.name ?? ''}`" width="620px" @close="tradeWithId = null">
        <div v-if="tradeView" class="gs-bag gs-trade">
          <div v-if="!tradeView.take" class="gs-trade__gold">
            <img src="/assets/Icons/gold_coin.png" alt="" />
            <input v-model.number="tradeGold" class="rpg-input" type="number" min="0" :max="tradeView.gold" inputmode="numeric" aria-label="Or à donner" />
            <RpgButton size="sm" variant="gold" :disabled="!(tradeGold > 0) || tradeGold > tradeView.gold" @click="giveAction({ gold: tradeGold })">Donner l’or</RpgButton>
            <span class="gs-trade__own">Tu as {{ tradeView.gold }} or</span>
          </div>
          <div v-if="tradeView.materials.length" class="gs-bag__mats" role="group" :aria-label="tradeView.take ? 'Matériaux à prendre' : 'Matériaux à donner'">
            <button
              v-for="entry in tradeView.materials"
              :key="entry.key"
              type="button"
              class="rpg-gain gs-trade__mat"
              :class="{ 'is-picked': tradeMaterial === entry.key }"
              v-tip="entry.label"
              :aria-pressed="tradeMaterial === entry.key"
              :aria-label="`${entry.label} (${tradeView.take ? 'il y en a' : 'tu en as'} ${entry.quantity})`"
              @click="tradeMaterial = tradeMaterial === entry.key ? null : entry.key"
            >
              <i class="material-icon" :style="entry.style"></i>×{{ entry.quantity }}
            </button>
          </div>
          <!-- le matériau choisi : combien en donner (ou en prendre) -->
          <div v-if="tradeMaterialView" class="gs-trade__give">
            <span class="gs-trade__what"><i class="material-icon" :style="tradeMaterialView.style"></i>{{ tradeMaterialView.label }}</span>
            <QuantityStepper
              :model-value="tradeMaterialView.give"
              :max="tradeMaterialView.quantity"
              :label="`Combien de ${tradeMaterialView.label} ${tradeView.take ? 'prendre' : 'donner'}`"
              @update:model-value="tradeQty[`mat:${tradeMaterialView.key}`] = $event"
            />
            <RpgButton size="sm" variant="gold" :icon="tradeView.icon" @click="giveAction({ material: tradeMaterialView.key, quantity: tradeMaterialView.give })">
              {{ tradeView.verb }} ×{{ tradeMaterialView.give }}
            </RpgButton>
          </div>
          <ItemPicker v-if="tradeView.items.length" :items="tradeView.items" layout="stack" :label="tradeView.take ? 'Son sac' : 'Ton sac'">
            <template #actions="{ item }">
              <!-- une pile (potions, rations…) : on choisit combien en donner (ou en prendre) -->
              <QuantityStepper
                v-if="item.quantity > 1"
                :model-value="tradeQtyOf(`item:${item.id}`, item.quantity)"
                :max="item.quantity"
                :label="`Combien de ${item.name} ${tradeView.take ? 'prendre' : 'donner'}`"
                @update:model-value="tradeQty[`item:${item.id}`] = $event"
              />
              <RpgButton
                size="sm"
                variant="gold"
                :icon="tradeView.icon"
                @click="giveAction(item.quantity > 1 ? { itemId: item.id, quantity: tradeQtyOf(`item:${item.id}`, item.quantity) } : { itemId: item.id })"
              >
                {{ tradeView.verb }}{{ item.quantity > 1 ? ` ×${tradeQtyOf(`item:${item.id}`, item.quantity)}` : '' }}
              </RpgButton>
            </template>
          </ItemPicker>
          <p v-else-if="!tradeView.take" class="gs-bag__hint">Ton sac est vide.</p>
        </div>
      </RpgModal>

      <!-- à terre avec un allié debout : on le regarde jouer ; seul debout nulle part, l'ancienne fenêtre -->
      <div v-if="heroFallen && spectatorView" class="spec-overlay">
        <SpectatorPanel
          :view="spectatorView"
          :map="spectatorMap"
          :can-give-up="run?.metadata?.difficulty !== 'hardcore'"
          :hint="spectatorHint"
          @prev="cycleSpectate(-1)"
          @next="cycleSpectate(1)"
          @give-up="giveUpAction"
          @menu="openSystemMenu"
        />
      </div>

      <RpgModal :open="heroFallen && !spectatorView" title="Tu es tombé" width="520px" :closable="false">
        <div class="gs-fallen">
          <p v-if="run?.metadata?.difficulty === 'hardcore'">
            Ton corps reste là où tu es tombé. Un allié peut te relever avec une pierre de résurrection, en venant jusqu’à toi.
            Si tout le groupe tombe, la campagne est perdue.
          </p>
          <p v-else>
            Ton corps reste là où tu es tombé. Un allié peut te relever avec une pierre de résurrection, en venant jusqu’à toi.
            Tu peux aussi reprendre tes esprits au départ de la carte, en perdant un cinquième de ton or.
          </p>
        </div>
        <template #actions>
          <RpgButton v-if="run?.metadata?.difficulty !== 'hardcore'" variant="slate" icon="/assets/Icons/ui/scroll.png" @click="giveUpAction">
            Revenir au départ (−20 % d’or)
          </RpgButton>
        </template>
      </RpgModal>

      <RpgModal :open="Boolean(groupTravelView) && !heroCombat" title="Départ en groupe" width="520px" :closable="false">
        <div v-if="groupTravelView" class="gs-travel">
          <template v-if="groupTravelView.mine">
            <p>Tu proposes au groupe {{ groupTravelView.where }}. Ceux qui acceptent partiront avec toi.</p>
            <ul>
              <li v-for="entry in groupTravelView.answers" :key="entry.name"><strong>{{ entry.name }}</strong> — {{ entry.state }}</li>
            </ul>
          </template>
          <p v-else-if="!groupTravelView.answered">
            <strong>{{ groupTravelView.byName }}</strong> propose au groupe {{ groupTravelView.where }}. Tu viens ?
          </p>
          <p v-else>Tu es prêt : le groupe partira dès que tout le monde aura répondu.</p>
        </div>
        <template #actions>
          <RpgButton v-if="groupTravelView?.mine" variant="slate" @click="cancelGroupTravelAction">Annuler le départ</RpgButton>
          <template v-else-if="groupTravelView && !groupTravelView.answered">
            <RpgButton variant="slate" @click="answerGroupTravelAction(false)">Rester ici</RpgButton>
            <RpgButton variant="gold" icon="/assets/Icons/coop.svg" @click="answerGroupTravelAction(true)">Je suis prêt</RpgButton>
          </template>
        </template>
      </RpgModal>

      <RpgModal :open="coop.roomOpen" title="Jouer à plusieurs" width="560px" @close="coop.roomOpen = false">
        <CoopPanel
          mode="game"
          :coop="coop"
          :can-host="!run?.metadata?.isTutorial"
          :host-name="run?.players?.[run?.playerOrder?.[0]]?.name ?? ''"
          @open-room="openRoom"
          @close-room="closeRoom"
          @leave="coop.roomOpen = false; run = null"
        />
      </RpgModal>

      <RpgModal :open="systemMenuOpen" title="Menu" width="600px" @close="closeSystemMenu">
        <div class="gs-menu">
          <section class="gs-menu__keys" aria-label="Commandes">
            <div class="gs-keys gs-keys--move">
              <kbd class="gs-key gs-key--up">Z</kbd>
              <kbd class="gs-key">Q</kbd><kbd class="gs-key">S</kbd><kbd class="gs-key">D</kbd>
            </div>
            <ul class="gs-keylist">
              <li v-for="entry in KEY_HINTS" :key="entry.key"><kbd class="gs-key">{{ entry.key }}</kbd><img :src="trimmedIcon(entry.icon)" alt="" />{{ entry.label }}</li>
            </ul>
          </section>

          <section class="gs-menu__audio" aria-label="Son">
            <RpgCheckbox v-model="audioPrefs.sfx">Bruitages</RpgCheckbox>
            <RpgCheckbox v-model="audioPrefs.music">Musique</RpgCheckbox>
          </section>

          <section class="gs-menu__touch" role="group" aria-label="Côté du joystick">
            <span class="gs-menu__touch-label">Joystick</span>
            <RpgButton
              v-for="side in PAD_SIDES"
              :key="side.id"
              size="sm"
              :variant="controlPrefs.padSide === side.id ? 'gold' : 'slate'"
              :aria-pressed="controlPrefs.padSide === side.id"
              @click="controlPrefs.padSide = side.id"
            >
              {{ side.label }}
            </RpgButton>
          </section>

          <ul class="gs-legend" aria-label="Portails">
            <li><i class="gs-portal gs-portal--exit"></i>Nouvelle zone</li>
            <li><i class="gs-portal gs-portal--secret"></i>Salle secrète</li>
            <li><i class="gs-portal gs-portal--return"></i>Salle précédente</li>
            <li><img src="/assets/Icons/levier-non-actionne.png" alt="" />Passage secret</li>
          </ul>

          <section class="gs-progress" aria-label="Progression">
            <div v-for="entry in progress.maps" :key="entry.mapId" class="gs-progress__row">
              <strong>{{ MAPS[entry.mapId].name }}</strong>
              <span v-tip="entry.bossDefeated ? 'Boss vaincu' : entry.bossesLeft > 1 ? `${entry.bossesLeft} boss en vie` : 'Boss en vie'" class="rpg-chip" :class="{ 'is-done': entry.bossDefeated }">
                <img :src="entry.bossDefeated ? '/assets/Icons/quality_perfect.svg' : '/assets/Icons/ui/skull_red.png'" alt="" />{{ !entry.bossDefeated && entry.bossesLeft > 1 ? entry.bossesLeft : '' }}
              </span>
              <span v-tip="'Ennemis restants'" class="rpg-chip"><img src="/assets/Icons/ui/skull.png" alt="" />{{ entry.remainingEnemies }}</span>
              <span v-tip="'Coffres ouverts'" class="rpg-chip"><img src="/assets/Icons/ui/key.png" alt="" />{{ entry.openedChests }}/{{ entry.totalChests }}</span>
              <span v-tip="'Énigmes résolues'" class="rpg-chip"><img src="/assets/Icons/ui/book.png" alt="" />{{ entry.solvedRiddles }}</span>
              <span v-tip="entry.secretPortalRevealed ? 'Secret révélé' : 'Secret caché'" class="rpg-chip" :class="{ 'is-done': entry.secretPortalRevealed }">
                <i class="gs-portal gs-portal--secret"></i>
              </span>
            </div>
            <p class="gs-progress__totals">
              <span v-tip="'Objets mythiques obtenus'" class="rpg-chip"><img src="/assets/Icons/quality_perfect.svg" alt="" />{{ progress.mythicCount }}</span>
              <span v-tip="'Morts'" class="rpg-chip"><img src="/assets/Icons/ui/skull_red.png" alt="" />{{ progress.totalDeaths }}</span>
            </p>
          </section>
        </div>
        <template #actions>
          <RpgButton variant="wood" size="sm" :icon="MENU_ICONS.testTools" @click="openAdminTools">Outils de test</RpgButton>
          <template v-if="coop.role !== 'guest'">
            <RpgButton v-if="!abandonArmed" variant="red" size="sm" :icon="MENU_ICONS.abandon" @click="abandonArmed = true">Abandonner</RpgButton>
            <RpgButton v-else variant="red" size="sm" :icon="MENU_ICONS.abandon" @click="closeSystemMenu(); abandonAndDeleteSave()">Confirmer l’abandon</RpgButton>
          </template>
          <RpgButton variant="slate" :icon="MENU_ICONS.title" @click="closeSystemMenu(); run = null; npcOpen = false; closeMetaModals()">
            {{ coop.role === 'guest' ? 'Quitter la partie' : 'Écran-titre' }}
          </RpgButton>
          <RpgButton variant="gold" :icon="MENU_ICONS.resume" @click="closeSystemMenu">Reprendre</RpgButton>
        </template>
      </RpgModal>

      <!-- Outils de test : réservés (identifiant et mot de passe), un bouton par fonctionnalité -->
      <WarriorWardrobe v-if="wardrobeOpen" :initial-class="hero.classId" :gallery="wardrobeGallery" @close="wardrobeOpen = false" />
      <RpgModal :open="adminOpen" title="Outils de test" width="760px" @close="adminOpen = false">
        <form v-if="!adminUnlocked" class="admin-login" @submit.prevent="submitAdminLogin">
          <p class="admin-note">Ce menu est réservé. Identifie-toi pour l’ouvrir.</p>
          <label class="admin-field">
            <span>Identifiant</span>
            <input v-model="adminLogin.id" class="rpg-input" type="text" name="identifiant" autocomplete="username" autocapitalize="none" spellcheck="false" />
          </label>
          <label class="admin-field">
            <span>Mot de passe</span>
            <input v-model="adminLogin.password" class="rpg-input" type="password" name="mot-de-passe" autocomplete="current-password" />
          </label>
          <p v-if="adminLogin.error" class="admin-error" role="alert">{{ adminLogin.error }}</p>
          <button type="submit" hidden></button>
          <RpgButton variant="gold" icon="/assets/Icons/ui/key.png" @click="submitAdminLogin">Entrer</RpgButton>
        </form>
        <div v-else class="admin-tools">
          <p v-if="coop.role === 'guest'" class="admin-note">À plusieurs, c’est l’hôte qui lance les outils : ils sont grisés chez toi.</p>
          <p v-else class="admin-note">Chaque bouton met la fonctionnalité sous tes yeux tout de suite. Un étage refait remplace celui où tu es.</p>
          <section v-for="family in adminFamilies" :key="family.title" class="admin-family">
            <h3>{{ family.title }}</h3>
            <p v-if="family.note" class="admin-note">{{ family.note }}</p>
            <div class="admin-list">
              <button
                v-for="tool in family.tools"
                :key="tool.id"
                type="button"
                class="admin-tool"
                v-tip="tool.hint"
                :disabled="coop.role === 'guest' || (tool.group && !groupCampaign)"
                :data-tool="tool.id"
                data-sfx="tick"
                @click="useTestTool(tool)"
              >
                {{ tool.label }}
              </button>
            </div>
          </section>
        </div>
        <template v-if="adminUnlocked" #actions>
          <RpgButton variant="slate" size="sm" @click="lockAdminTools">Verrouiller</RpgButton>
          <RpgButton variant="gold" icon="/assets/Icons/gear/sword.png" @click="adminOpen = false">Fermer</RpgButton>
        </template>
      </RpgModal>

      <!-- un boss change de phase : une cinématique en plusieurs plans, que chacun peut passer -->
      <Transition name="bc-fade">
        <BossCinematic v-if="bossCinematic && run" :key="bossCinematic.key" :scene="bossCinematic" @skip="skipBossCinematic" @done="endBossCinematic" />
      </Transition>

      <div v-if="activeCombatView && run" class="overlay-combat" :data-actor="combatSide">
        <div v-if="combatIntroActive && heroCombat" class="combat-intro-overlay" @click="closeCombatIntro">
          <article class="combat-intro-modal" :class="{ 'is-boss': heroCombat.enemyIsBoss }">
            <p class="combat-intro-kicker">{{ heroCombat.enemyIsBoss ? 'Un boss approche' : 'Un ennemi approche' }}</p>
            <div class="combat-intro-sprite-box">
              <img class="combat-intro-sprite-img" :src="combatSpriteMeta.enemy.src || (combatEnemyVisual?.asset ?? '')"
                alt="" :style="[battleSpriteStripStyle('enemy'), combatEnemyVisual?.spriteFilter ? { filter: combatEnemyVisual.spriteFilter } : {}]" />
            </div>
            <h2 class="combat-intro-name">{{ heroCombat.enemyName }}</h2>
          </article>
        </div>
        <CombatScreen
          v-show="!combatIntroActive"
          :actor="combatFeedHold ? 'enemy' : combatSide"
          :turn-label="combatTurnLabel"
          :outro="heroCombat ? '' : (combatOutro?.result ?? '')"
          :warning="combatWarning"
          :hint="combatHint"
          :live="Boolean(heroCombat)"
          :can-act="heroCombat?.actor === 'player' && !heroWaiting && !combatFeedHold"
          :group="combatGroupView"
          :siege="combatSiegeView"
          :player="combatPlayerView"
          :enemy="combatEnemyView"
          :attack="combatAttackView"
          :tactics="combatTactics"
          @tactic="useTactic"
          :skills="combatSkillsView"
          :flee="{ rate: fleeRate, apCost: 2 }"
          :emphasize-end="shouldEmphasizeEndTurn"
          :item-groups="combatItemGroupsView"
          :log="combatLogView"
          :highlight="tutorialHighlight ?? ''"
          :scene-style="combatSceneStyle"
          :backdrop="combatBackdrop"
          :backdrop-phase="combatBackdropPhase"
          :fx="combatFx"
          :trial="shownTrial"
          :touch="touchScreen"
          :sprite-strip="(source) => animatedSpriteStripStyle(source, 4, 1)"
          :sprite-fit="(source, flip) => avatarFitStyle(source, { flip, fill: 0.92 })"
          @attack="useNormalAttack"
          @skill="useSkillAction"
          @end-turn="endTurnAction"
          @flee="attemptFleeAction"
          @use-item="consumeItem"
          @item-seen="markInventoryItemSeen"
          @target="selectCombatTargetAction"
          @heal-target="selectHealTargetAction"
          @revive="reviveInCombat"
          @trial-answer="(value, seq) => answerReflex(seq, value)"
        >
          <template #fx>
            <div v-if="combatProjectile.active" :key="`projectile-${combatProjectile.tick}`" class="battle-projectile" :class="`from-${combatProjectile.from}`"></div>
            <div v-if="combatImpact.active" :key="`impact-${combatImpact.tick}`" class="battle-impact" :class="`on-${combatImpact.side}`"></div>
          </template>
          <template #player>
            <div class="battle-actor player" :data-state="combatPlayerState" :data-auras="combatPlayerView.auras.join(' ')">
              <div class="battle-sprite-frame" :style="[battleSpriteViewportStyle('player'), battleSpriteTransformStyle('player')]">
                <img class="battle-sprite-strip" :src="combatSpriteMeta.player.src || playerPortrait" alt="" :style="battleSpriteStripStyle('player')" />
              </div>
              <div class="battle-aura-frame" :style="battleSpriteViewportStyle('player')">
                <div class="battle-aura-box" data-fx="player" :style="battleAuraBoxStyle('player')">
                  <StatusAuras :kinds="combatPlayerView.auras" facing="right" />
                </div>
              </div>
              <div class="battle-popups">
                <span v-for="popup in combatPopups.player" :key="popup.id" class="battle-popup" :class="[popup.kind, { 'is-critical': popup.critical }]">{{ popup.label }}</span>
              </div>
              <SummonBadge v-if="heroSummonView" class="battle-pet" :summon="heroSummonView" />
            </div>
          </template>
          <template #enemy>
            <div :key="`foe-${combatEnemyEntrance}`" class="battle-actor enemy" :class="{ 'is-cerberus': combatEnemyVisual?.giant, 'is-arriving': combatEnemyEntrance > 0, 'is-charging': heroCombat?.enemyCharge }" :data-state="combatEnemyState" :data-auras="combatEnemyView.auras.join(' ')">
              <div class="battle-sprite-frame" :style="[battleSpriteViewportStyle('enemy'), battleSpriteTransformStyle('enemy')]">
                <img class="battle-sprite-strip" :src="woundedSprite(combatSpriteMeta.enemy.src || combatEnemyVisual?.asset, combatTactics?.broken)" alt=""
                  :style="[battleSpriteStripStyle('enemy'), woundMask(combatTactics?.template, combatTactics?.broken), combatEnemyVisual?.spriteFilter ? { filter: combatEnemyVisual.spriteFilter } : {}]" />
              </div>
              <div class="battle-aura-frame" :style="battleSpriteViewportStyle('enemy')">
                <div class="battle-aura-box" data-fx="enemy" :style="battleAuraBoxStyle('enemy')">
                  <StatusAuras :kinds="combatEnemyView.auras" facing="left" />
                </div>
              </div>
              <div class="battle-popups">
                <span v-for="popup in combatPopups.enemy" :key="popup.id" class="battle-popup" :class="[popup.kind, { 'is-critical': popup.critical }]">{{ popup.label }}</span>
              </div>
            </div>
          </template>
        </CombatScreen>
      </div>

      <div v-if="inventoryModalOpen && run" class="overlay-meta" @click="inventoryModalOpen = false">
        <article class="meta-modal inventory-modal" @click.stop>
          <InventoryPanel
            :groups="inventoryGroupViews"
            :active-group-id="inventoryActiveGroup?.id ?? ''"
            :equipped="inventoryEquippedView"
            :selected-id="inventorySelectedId"
            :detail="inventoryDetailView"
            :total="hero.inventory.length"
            @tab="selectInventoryTab"
            @select="selectInventoryItem"
            @seen="markInventoryItemSeen"
            @equip="equipAction"
            @unequip="unequipAction"
            @use="consumeItem"
            @recycle="recycleAction"
            @sell="sellAction"
            @sell-all="sellAllFromActiveCategory"
            @close="inventoryModalOpen = false"
            @identify="identifyWithLoupe"
          />
        </article>
      </div>

      <div v-if="characteristicsModalOpen && run" class="overlay-meta" @click="characteristicsModalOpen = false">
        <article class="meta-modal rpg-win characteristics-modal" @click.stop>
          <CharacterSheet
            :name="hero.name"
            :class-name="currentClass?.name"
            :level="hero.level"
            :xp="hero.xp"
            :next-xp="hero.nextXp"
            :stats="characterStatView"
            :equipped="inventoryEquippedView"
            :field="fieldSkillView?.skill"
            @field="fieldSheetOpen = true"
            @close="characteristicsModalOpen = false"
          >
            <template #avatar>
              <div class="animated-avatar" :style="avatarFitStyle(playerIdleSprite)">
                <img class="animated-avatar-strip" :src="playerIdleSprite" alt=""
                  :style="animatedSpriteStripStyle(playerIdleSprite, 4, 1)" />
              </div>
            </template>
          </CharacterSheet>
        </article>
      </div>

      <div v-if="lootView" class="overlay-meta" @click="closeLootModal">
        <article class="meta-modal loot-modal" @click.stop>
          <LootPanel
            :loot="lootView"
            @equip="equipLootItem"
            @recycle="recycleLootItem"
            @sell="sellLootItem"
            @close="closeLootModal"
          />
        </article>
      </div>




      <div v-if="challengeModal" class="overlay-meta" @click="closeChallengeModal">
        <article class="meta-modal rpg-win challenge-modal" @click.stop>
          <DiceDuel
            :npc-name="challengeModal.npcName"
            :line="challengeModal.npcLine"
            :player-name="hero.name"
            :rolling="challengeRolling"
            :pending="challengeModal.pending"
            :result="challengeModal.result"
            @roll="rollChallengeGame"
            @settled="settleChallengeGame"
            @claim="claimChallengeRewardAction"
            @close="closeChallengeModal"
          />
        </article>
      </div>

      <div v-if="twentyOneView" class="overlay-meta" @click="closeTwentyOne">
        <article class="meta-modal rpg-win twentyone-modal" @click.stop>
          <TwentyOne
            :npc-name="twentyOneView.npcName"
            :line="twentyOneView.line"
            :player-name="hero.name"
            :gold="hero.gold"
            :purse="twentyOneView.purse"
            :stakes="twentyOneView.elsewhere ? [] : twentyOneView.stakes"
            :all-stakes="TWENTY_ONE.stakes"
            :game="twentyOneView.game"
            :steps="twentyOneSteps"
            :busy="twentyOneBusy"
            :elsewhere="twentyOneView.elsewhere"
            @start="startTwentyOneGame"
            @play="playTwentyOneMove"
            @again="resetTwentyOne"
            @leave="closeTwentyOne"
            @close="closeTwentyOne"
          />
        </article>
      </div>

      <div v-if="spiritSocketerModal" class="overlay-meta" @click="spiritSocketerModal = null">
        <article class="meta-modal rpg-win socketer-modal" @click.stop>
          <WinFrame
            :title="spiritSocketerModal.npcName"
            icon="/assets/Icons/spirit_stone.svg"
            :sub="spiritSocketerModal.npcLine ? `« ${spiritSocketerModal.npcLine} »` : ''"
            @close="spiritSocketerModal = null"
          >
            <SocketBench
              :items="benchItemsView"
              :selected-id="forgeSelectedItemId"
              :sockets="benchSocketsView"
              :stones="benchStonesView"
              :armed-id="armedStoneId"
              @select="forgeSelectedItemId = $event"
              @arm="handleStoneTap"
              @insert="handleSocketTap"
              @remove="handleRemoveSpiritStone"
            />
          </WinFrame>
        </article>
      </div>

      <div v-if="spiritIdentifierModal" class="overlay-meta" @click="spiritIdentifierModal = null">
        <article class="meta-modal rpg-win identifier-modal" @click.stop>
          <WinFrame
            :title="spiritIdentifierModal.npcName"
            icon="/assets/Icons/spirit_stone.svg"
            :sub="spiritIdentifierModal.npcLine ? `« ${spiritIdentifierModal.npcLine} »` : ''"
            @close="spiritIdentifierModal = null"
          >
            <template #aside>
              <span class="rpg-purse rpg-purse--xp" v-tip="'Ton expérience'"><img :src="GLYPHS.up" alt="" />{{ hero.xp }}</span>
            </template>
            <ItemPicker :items="identifierStonesView" layout="side" :min-slots="8" label="Pierres non identifiées" autofocus>
              <template #actions="{ item }">
                <span class="win-fill" v-tip="item.affordable ? '' : `Il te manque ${item.xpCost - hero.xp} XP`">
                  <RpgButton variant="gold" size="sm" :icon="GLYPHS.eye" :disabled="!item.affordable" @click="handleIdentifyStone(item.id)">
                    Identifier · {{ item.xpCost }} XP
                  </RpgButton>
                </span>
              </template>
              <template #empty>Aucune pierre à identifier</template>
            </ItemPicker>
          </WinFrame>
        </article>
      </div>

      <div v-if="wanderingMerchantModal" class="overlay-meta" @click="wanderingMerchantModal = null">
        <article class="meta-modal wandering-merchant-modal" @click.stop>
          <MerchantPanel
            :name="wanderingMerchantModal.npcName"
            :tagline="wanderingMerchantModal.npcLine ? `« ${wanderingMerchantModal.npcLine} »` : ''"
            :gold="hero.gold"
            :stock="merchantStockView"
            :sellables="sellableMaterialsView.map((entry) => ({ ...entry, style: materialIconStyle(entry.material) }))"
            @buy="buyFromWanderingMerchant"
            @sell="(material) => sellMaterialAction(material, 1)"
            @close="wanderingMerchantModal = null"
          >
            <template #avatar>
              <div class="animated-avatar merchant-header-avatar">
                <img class="animated-avatar-strip" :src="merchantIdleSprite" alt=""
                  :style="animatedSpriteStripStyle(merchantIdleSprite, 4, 1)" />
              </div>
            </template>
          </MerchantPanel>
        </article>
      </div>

      <Transition name="toast-slide">
        <div v-if="merchantArrivalModal" class="merchant-toast merchant-toast-arrival">
          <div class="merchant-toast-body">
            <strong>{{ merchantArrivalModal.npcName }}</strong> est dans les environs.
            <br /><small>Il disparaîtra dans 5 minutes.</small>
          </div>
          <button class="merchant-toast-close" @click="merchantArrivalModal = null">✕</button>
        </div>
      </Transition>

      <Transition name="toast-slide">
        <div v-if="merchantDepartedModal" class="merchant-toast merchant-toast-departed">
          <div class="merchant-toast-body">
            <strong>{{ merchantDepartedModal.npcName }}</strong> est reparti dans l'ombre.
          </div>
          <button class="merchant-toast-close" @click="merchantDepartedModal = null">✕</button>
        </div>
      </Transition>

      <div v-if="portalConfirmModal" class="overlay-meta" @click="cancelPortalMove">
        <article class="meta-modal rpg-win portal-confirm-modal" @click.stop>
          <WinFrame :title="portalConfirmModal.title" :sub="portalConfirmModal.text" :style="{ '--win-title': portalConfirmModal.color }" class="win--tinted" @close="cancelPortalMove">
            <template #actions>
              <RpgButton variant="slate" @click="run?.metadata?.isTutorial ? returnToMenuFromTutorial() : cancelPortalMove()">
                {{ run?.metadata?.isTutorial ? 'Retour au menu' : 'Rester ici' }}
              </RpgButton>
              <RpgButton variant="gold" :icon="GLYPHS.boot" @click="confirmPortalMove">Prendre le portail</RpgButton>
            </template>
          </WinFrame>
        </article>
      </div>

      <div v-if="exitChoiceModal" class="overlay-meta" @click="exitChoiceModal = null">
        <article class="meta-modal rpg-win exit-choice-modal" @click.stop>
          <WinFrame
            :title="exitChoiceModal.group ? 'Partir avec le groupe' : exitChoiceModal.hell ? 'Portail des Enfers' : exitChoiceModal.portalType === 'secret' ? 'Zone secrète' : 'Zone terminée'"
            :sub="exitChoiceModal.group ? '' : exitChoiceModal.hell ? 'Ça sent le soufre. Trois gueules gardent ce qu’il y a dessous.' : exitChoiceModal.portalType === 'secret' ? 'Un passage caché s’ouvre.' : 'Le boss est vaincu.'"
            :icon="GLYPHS.star"
            @close="exitChoiceModal = null"
          >
            <!-- « Partir avec le groupe » choisi : au campement, ou directement à la suite -->
            <div v-if="exitChoiceModal.group" class="rpg-choices">
              <button type="button" class="rpg-choice rpg-choice--gold" @click="proposeGroupTravelAction('hub')">
                <img :src="trimmedIcon('/assets/Icons/firecamp.png')" alt="" />
                <strong>Tous au campement</strong>
              </button>
              <button type="button" class="rpg-choice" @click="proposeGroupTravelAction('next')">
                <img src="/assets/Icons/gear/sword.png" alt="" />
                <strong>Partir directement</strong>
                <small v-if="hubNextLevel">{{ hubNextLevel.name }}</small>
              </button>
              <button type="button" class="rpg-choice" @click="exitChoiceModal = { ...exitChoiceModal, group: false }">
                <img :src="GLYPHS.boot" alt="" />
                <strong>Retour</strong>
              </button>
            </div>
            <div v-else class="rpg-choices">
              <button type="button" class="rpg-choice rpg-choice--gold" @click="chooseExitCampement">
                <img :src="trimmedIcon('/assets/Icons/firecamp.png')" alt="" />
                <strong>Aller au campement</strong>
              </button>
              <button type="button" class="rpg-choice" @click="chooseExitNextLevel">
                <img src="/assets/Icons/gear/sword.png" alt="" />
                <strong>{{ exitChoiceModal.portalType === 'secret' ? 'Entrer directement' : 'Avancer directement' }}</strong>
                <small v-if="exitChoiceModal.portalType !== 'secret' && hubNextLevel">{{ hubNextLevel.name }}</small>
              </button>
              <button
                v-if="exitChoiceModal.portalType !== 'secret' && travelCompanions.length"
                type="button"
                class="rpg-choice"
                @click="exitChoiceModal = { ...exitChoiceModal, group: true }"
              >
                <img :src="MENU_ICONS.party" alt="" />
                <strong>Partir avec le groupe</strong>
                <small>{{ travelCompanions.map((player) => player.name).join(', ') }}</small>
              </button>
              <button type="button" class="rpg-choice" @click="exitChoiceModal = null">
                <img :src="GLYPHS.boot" alt="" />
                <strong>Rester ici</strong>
              </button>
            </div>
          </WinFrame>
        </article>
      </div>

      <div v-if="npcOpen && currentNpc" class="overlay-meta" @click="npcOpen = false">
        <article class="meta-modal rpg-win npc-modal" :class="{ 'npc-modal--wide': npcShopView || npcRecipesView }" @click.stop>
          <NpcPanel
            :name="currentNpc.name"
            :speech="npcDialogueText || npcGreeting || currentNpc.dialogue"
            :gold="hero.gold"
            :services="npcServicesView"
            :shop="npcShopView"
            :recipes="npcRecipesView"
            :quests="npcQuestsView"
            @service="npcAction"
            @buy="npcAction('buy', $event)"
            @craft="npcAction('craft', $event)"
            @quest-accept="npcAction('quest_accept', $event)"
            @quest-turn-in="npcAction('quest_turn_in', $event)"
            @close="npcOpen = false"
          >
            <template v-if="npcDialogueSceneEnabled" #player>
              <div class="animated-avatar" :style="avatarFitStyle(playerIdleSprite)">
                <img class="animated-avatar-strip" :src="playerIdleSprite" alt=""
                  :style="animatedSpriteStripStyle(playerIdleSprite, 4, 1)" />
              </div>
            </template>
            <template #avatar>
              <div class="animated-avatar" :style="avatarFitStyle(npcIdleSprite, { flip: true })">
                <img class="animated-avatar-strip" :src="npcIdleSprite" alt=""
                  :style="animatedSpriteStripStyle(npcIdleSprite, 4, 1)" />
              </div>
            </template>
          </NpcPanel>
        </article>
      </div>

      <div v-if="skillsModalOpen" class="overlay-meta" @click="skillsModalOpen = false">
        <article class="meta-modal rpg-win skills-modal" @click.stop>
          <SkillsPanel
            :class-name="currentClass?.name"
            :level="hero.level"
            :skills="skillsView"
            :field="fieldSkillView ? { skill: fieldSkillView.skill, recharge: fieldSkillView.skill.recharge ?? FIELD_RECHARGE_TEXT, state: fieldSkillView } : null"
            @close="skillsModalOpen = false"
          />
        </article>
      </div>

      <div v-if="passivesModalOpen" class="overlay-meta" @click="passivesModalOpen = false">
        <article class="meta-modal rpg-win rpg-win--fill passive-tree-modal" @click.stop>
          <PassiveTree
            :class-name="currentClass?.name"
            :points="hero.passivePoints"
            :reset-remaining="passiveResetRemaining"
            :reset-limit="PASSIVE_RESET_RULES.limit"
            :innate="currentClass?.innatePassive ? { ...currentClass.innatePassive, icon: passiveIcon(currentClass.innatePassive) } : null"
            :branches="passiveTreeView"
            @unlock="unlockPassiveAction"
            @close="passivesModalOpen = false"
          />
        </article>
      </div>

      <div v-if="riddleModal" class="overlay-meta">
        <article class="meta-modal rpg-win riddle-modal">
          <WinFrame title="Énigme" :sub="riddleModal.npcName" :icon="GLYPHS.scroll" @close="riddleModal = null">
            <div class="rpg-parchment">{{ riddleModal.question }}</div>
            <div class="rpg-choices">
              <button v-for="option in riddleModal.options" :key="option.id" type="button" class="rpg-choice" data-sfx="none" @click="answerRiddle(option.id)">
                <img :src="GLYPHS.orb" alt="" />
                <strong>{{ option.text }}</strong>
              </button>
            </div>
          </WinFrame>
        </article>
      </div>

      <div v-if="riddleFeedbackModal" class="overlay-meta">
        <article class="meta-modal rpg-win riddle-modal">
          <WinFrame
            :title="riddleFeedbackModal.title"
            :icon="riddleFeedbackModal.correct ? GLYPHS.check : GLYPHS.cross"
            :tone="riddleFeedbackModal.correct ? 'good' : 'bad'"
            :closable="false"
            center
          >
            <p>{{ riddleFeedbackModal.text }}</p>
            <div class="rpg-gains">
              <span v-if="riddleFeedbackModal.portalOpened" class="rpg-gain"><i class="gs-portal gs-portal--secret"></i>Un portail s’ouvre</span>
              <span v-else class="rpg-chip">Aucun portail ne réagit</span>
            </div>
            <template #actions>
              <RpgButton variant="gold" @click="riddleFeedbackModal = null">Continuer</RpgButton>
            </template>
          </WinFrame>
        </article>
      </div>

      <DuelArena
        v-if="duelArena && hero"
        :key="duelArena.seed"
        :seed="duelArena.seed"
        :tier="duelArena.tier"
        :hero="duelHeroView"
        :outcome="duelArena.outcome"
        @finish="finishDuelArena"
        @close="closeDuelArena"
      />

      <div v-if="levelUpView" class="overlay-meta">
        <article class="meta-modal rpg-win levelup-modal">
          <LevelUpPanel v-bind="levelUpView" @continue="closeLevelUp" />
        </article>
      </div>

      <div v-if="run.gameOver" class="overlay-end">
        <article class="meta-modal rpg-win end-modal">
          <WinFrame
            :title="run.victory ? 'Victoire' : run.hardcoreDeath ? 'Défaite hardcore' : 'Partie terminée'"
            :icon="run.victory ? GLYPHS.star : GLYPHS.skull"
            :tone="run.victory ? 'good' : 'bad'"
            :closable="false"
            center
          >
            <div class="rpg-gains">
              <span class="rpg-gain" v-tip="'Niveau atteint'"><img class="rpg-gain__icon" :src="GLYPHS.up" alt="" />Niveau <strong>{{ hero.level }}</strong></span>
              <span class="rpg-gain" v-tip="'Classe'"><img class="rpg-gain__icon" src="/assets/Icons/gear/sword.png" alt="" />{{ classDisplayName(hero.classId) }}</span>
              <span class="rpg-gain" v-tip="'Morts'"><img class="rpg-gain__icon" :src="GLYPHS.skull" alt="" /><strong>{{ hero.deaths }}</strong></span>
            </div>
            <template #actions>
              <RpgButton variant="gold" :icon="MENU_ICONS.title" @click="run = null; npcOpen = false; closeMetaModals()">Retour au menu</RpgButton>
            </template>
          </WinFrame>
        </article>
      </div>
    </section>

    <!-- Confirmation vente/recyclage : rendue hors hub/exploration pour rester visible dans les deux -->
    <div v-if="sellConfirmView" class="overlay-meta sell-confirm-overlay" @click="cancelSell">
      <article class="meta-modal rpg-win sell-confirm-modal" @click.stop>
        <WinFrame :title="sellConfirmView.title" :icon="sellConfirmView.recycle ? '/assets/Icons/recycle.png' : '/assets/Icons/gold_coin.png'" :closable="false">
          <div class="sell-confirm">
            <ItemSlot v-if="sellConfirmView.slot" as="div" class="sell-confirm__slot" :item="sellConfirmView.slot" />
            <div class="sell-confirm__text">
              <strong :style="{ color: sellConfirmView.color || undefined }">{{ sellConfirmView.label }}</strong>
              <span v-if="sellConfirmView.rarityLabel" class="rpg-chip" :style="{ color: sellConfirmView.color }">{{ sellConfirmView.rarityLabel }}</span>
              <small>{{ sellConfirmView.warning }}</small>
            </div>
          </div>
          <template #actions>
            <RpgButton class="sell-cancel" variant="slate" @click="cancelSell">Annuler</RpgButton>
            <RpgButton class="sell-ok" variant="red" @click="confirmSell">Confirmer</RpgButton>
          </template>
        </WinFrame>
      </article>
    </div>

    <!-- La discussion du groupe : sur tous les écrans du jeu, combat compris -->
    <ChatWidget
      v-if="chatAvailable"
      v-show="!atlasOpen"
      :class="{ 'chat--explore': !isInHub && !activeCombatView }"
      v-model:open="chatOpen"
      :messages="chatMessages"
      :me="heroId ?? ''"
      :order="run.playerOrder"
      :max-length="CHAT_LIMITS.length"
      @send="sendChatMessage"
    />

    <!-- Au campement : ce qu'un recyclage vient de rapporter, ou le message du moment (l'écran du campement n'a pas de ligne de message ; dans la clairière, c'est la scène qui le dit, sur le ciel) -->
    <Transition name="camp-toast">
      <div v-if="isInHub && (recycleToast || (infoMessage && campSpot))" class="camp-toast" role="status" aria-live="polite" @click="dismissRecycleToast">
        <template v-if="recycleToast">
          <p class="camp-toast__title">
            <img src="/assets/Icons/recycle.png" alt="" />
            {{ recycleToast.count > 1 ? `Recyclage : ${recycleToast.count} objets` : `Recyclage : ${recycleToast.name}` }}
          </p>
          <div v-if="recycleToast.gained.length" class="rpg-gains camp-toast__gains">
            <span v-for="entry in recycleToast.gained" :key="`${entry.material}-${entry.quantity}`" class="rpg-gain">
              <i class="rpg-mat" :style="materialIconStyle(entry.material)"></i>
              {{ MATERIAL_LABELS[entry.material] ?? entry.material }}
              <strong>+{{ entry.quantity }}</strong>
            </span>
          </div>
          <p v-else class="camp-toast__none">Rien de récupérable.</p>
        </template>
        <p v-else class="camp-toast__title">{{ infoMessage }}</p>
      </div>
    </Transition>

    <!-- Tutorial NPC welcome dialogue (typewriter) -->
    <div v-if="tutorialIntroModal" class="overlay-meta tuto-welcome-overlay">
      <article class="meta-modal rpg-win tuto-welcome-modal" @click.stop>
        <NpcPanel
          name="Guide Mystique"
          :speech="tutorialWelcomeText"
          :typing="tutorialTyping"
          :purse="false"
          :closable="false"
          @speech="handleTutorialWelcomeBtn"
        >
          <template #avatar>
            <div class="animated-avatar">
              <img class="animated-avatar-strip" :src="TUTO_GUIDE_SPRITE" alt=""
                :style="animatedSpriteStripStyle(TUTO_GUIDE_SPRITE, 4, 2)" />
            </div>
          </template>
          <footer class="tuto-welcome-footer">
            <span class="tuto-welcome-dots" aria-hidden="true">
              <i v-for="(_, i) in TUTORIAL_WELCOME_PAGES" :key="i" :class="{ active: i === tutorialWelcomePage }"></i>
            </span>
            <RpgButton variant="slate" size="sm" @click="skipAllTutorialWelcome">Passer</RpgButton>
            <RpgButton variant="gold" @click="handleTutorialWelcomeBtn">
              {{ tutorialTyping ? 'Suite' : tutorialWelcomePage < TUTORIAL_WELCOME_PAGES.length - 1 ? 'Suivant' : 'Commencer' }}
            </RpgButton>
          </footer>
        </NpcPanel>
      </article>
    </div>

    <!-- Tutorial contextual tip bubble -->
    <div v-if="tutorialCombatStep != null" ref="tutoCoachRef" class="tuto-coach" :class="`placement-${tutoCoachPos.placement}`"
      :style="{ left: `${tutoCoachPos.left}px`, top: `${tutoCoachPos.top}px`, '--arrow-x': `${tutoCoachPos.arrowX}px` }">
      <span v-if="tutoCoachPos.placement !== 'none'" class="tuto-coach-arrow"></span>
      <div class="tuto-coach-step">Étape {{ tutorialCombatStep + 1 }} / {{ TUTORIAL_AP_STEPS.length }}</div>
      <strong class="tuto-coach-title">{{ TUTORIAL_AP_STEPS[tutorialCombatStep].title }}</strong>
      <p class="tuto-coach-text">{{ TUTORIAL_AP_STEPS[tutorialCombatStep].text }}</p>
      <div class="tuto-coach-actions">
        <button type="button" class="secondary" @click="skipTutorialCombatSteps">Passer</button>
        <button type="button" class="primary" @click="nextTutorialCombatStep">
          {{ tutorialCombatStep >= TUTORIAL_AP_STEPS.length - 1 ? 'Compris' : 'Suivant' }}
        </button>
      </div>
    </div>

    <Transition name="tuto-tip-slide">
      <div v-if="tutorialTip && run?.metadata?.isTutorial && !heroCombat" class="tuto-tip-card">
        <div class="tuto-tip-card-inner">
          <div v-if="tutorialTip.icon.startsWith('/') && (tutorialTip.icon.includes('Sheet') || monsterSheet(tutorialTip.icon))" class="tuto-tip-sprite-wrap">
            <img :src="tutorialTip.icon" alt="" class="tuto-tip-sprite-img" />
          </div>
          <img v-else-if="tutorialTip.icon.startsWith('/')" class="tuto-tip-icon-img" :src="tutorialTip.icon" alt="" />
          <span v-else class="tuto-tip-icon">{{ tutorialTip.icon }}</span>
          <div>
            <strong class="tuto-tip-title">{{ tutorialTip.title }}</strong>
            <p class="tuto-tip-text">{{ tutorialTip.text }}</p>
          </div>
        </div>
        <button class="tuto-tip-close" @click="dismissTutorialTip">✕</button>
      </div>
    </Transition>

    <!-- Tutorial end modal (shows when completing the tutorial) -->
    <div v-if="tutorialEndModal" class="overlay-meta" @click.self="tutorialEndModal = false">
      <article class="meta-modal rpg-win portal-confirm-modal" @click.stop>
        <WinFrame
          title="Tutoriel terminé !"
          :icon="GLYPHS.check"
          tone="good"
          :sub="campaignSlotsFull
            ? `Bravo ! Tu maîtrises les bases. Tes ${MAX_CAMPAIGNS} emplacements de campagne sont pris : efface-en une depuis le menu pour lancer une nouvelle partie.`
            : 'Bravo ! Tu maîtrises les bases. Que veux-tu faire maintenant ?'"
          :closable="false"
          center
        >
          <template #actions>
            <RpgButton variant="slate" @click="returnToMenuFromTutorial">Menu principal</RpgButton>
            <RpgButton variant="gold" icon="/assets/Icons/gear/sword.png" :disabled="campaignSlotsFull" @click="startGameFromTutorial">Lancer la partie</RpgButton>
          </template>
        </WinFrame>
      </article>
    </div>

    <div v-if="forgeGameView" class="overlay-meta forge-overlay">
      <article class="meta-modal rpg-win forge-modal">
        <ForgeGame v-bind="forgeGameView" @strike="forgeGameStrike" @close="closeForgeGame" />
      </article>
    </div>

    <div v-if="shrineBlessingModal" class="overlay-meta" @click.self="shrineBlessingModal = null">
      <article class="meta-modal rpg-win shrine-modal" @click.stop>
        <WinFrame
          title="Bénédiction lunaire"
          icon="/assets/Icons/lunar_altar.svg"
          tone="moon"
          sub="Une lumière argentée te traverse. Tu gagnes, pour toujours :"
          :closable="false"
          center
        >
          <div class="rpg-gains">
            <span v-for="line in shrineBlessingModal.lines" :key="line" class="rpg-gain"><img class="rpg-gain__icon" :src="GLYPHS.moon" alt="" />{{ line }}</span>
          </div>
          <template #actions>
            <RpgButton variant="gold" @click="shrineBlessingModal = null">Continuer</RpgButton>
          </template>
        </WinFrame>
      </article>
    </div>

    <div v-if="itemDetailView" class="overlay-meta" @click="itemDetailModal = null">
      <article class="meta-modal rpg-win item-detail-modal" @click.stop>
        <WinFrame :title="itemDetailView.typeLabel || 'Équipement'" :icon="itemDetailView.slotIcon" @close="itemDetailModal = null">
          <ItemSheet :detail="itemDetailView" />
          <template v-if="itemDetailIsEquipped" #actions>
            <RpgButton variant="slate" @click="unequipAction(itemDetailItem.slot); itemDetailModal = null">Déséquiper</RpgButton>
          </template>
        </WinFrame>
      </article>
    </div>

    <!-- La télékinésie : que saisir, quand plusieurs choses sont à portée -->
    <RpgModal :open="telekinesisPick && telekinesisChoices.length > 1" title="Télékinésie" width="460px" @close="telekinesisPick = false">
      <div class="rpg-choices tk-choices">
        <button v-for="target in telekinesisChoices" :key="target.id" type="button" class="rpg-choice" @click="castFieldSkill(target.id)">
          <span v-if="target.iconStyle" class="tk-choices__icon" :style="target.iconStyle" aria-hidden="true" />
          <img v-else :src="target.icon" alt="" />
          <strong>{{ target.label }}</strong>
          <small>{{ target.where }}</small>
        </button>
      </div>
    </RpgModal>

    <!-- La fiche du sort de terrain : en exploration (« ? » du bouton, appui long) comme au campement (fiche de personnage) -->
    <RpgModal :open="fieldSheetOpen && Boolean(fieldSkillView)" title="Sort de terrain" width="520px" @close="fieldSheetOpen = false">
      <FieldSkillCard v-if="fieldSkillView" :skill="fieldSkillView.skill" :recharge="fieldSkillView.skill.recharge ?? FIELD_RECHARGE_TEXT" :state="fieldSkillView" />
    </RpgModal>

    <!-- Jouer à plusieurs, depuis l'écran-titre -->
    <RpgModal :open="coop.lobbyOpen && !run" title="Jouer à plusieurs" width="600px" @close="closeLobby">
      <CoopPanel
        mode="title"
        :coop="coop"
        :classes="CLASS_DEFINITIONS"
        :class-label="classDisplayName"
        :default-name="creation.name"
        :default-class-id="creation.classId"
        :campaigns="campaignCards"
        :own-characters="coop.ownCharacters"
        :slots-full="campaignSlotsFull"
        :show-same-device="isDevBuild"
        @join="joinRoom"
        @claim="claimGuestCharacter"
        @cancel-join="cancelJoin"
        @host-new="hostNewCampaign"
        @host-campaign="hostSavedCampaign"
        @same-device="coop.sameDevice = $event"
      />
    </RpgModal>
  </main>
</template>

<style scoped>
/* Fond, typographie et couleurs de base : voir src/ui/theme (tokens.css, base.css). */
.layout {
  min-height: 100vh;
  padding: 20px;
  box-sizing: border-box;
  overflow-x: hidden;
}

/* L'écran-titre d'un téléphone tient sur un écran : pas de réserve pour la barre de jeu,
   et la hauteur réellement visible (barre d'adresse comprise) plutôt que la plus grande. */
@media (max-width: 760px), (max-height: 560px) {
  .layout.layout--title {
    min-height: 100dvh;
    padding: 10px;
  }
}

.loading-screen,
.game-screen {
  max-width: 1500px;
  margin: 0 auto;
}


.card {
  border: calc(var(--px) * 5) solid transparent;
  border-image: var(--img-panel-wood) 8 fill / calc(var(--px) * 8) / 0 repeat;
  padding: 8px 10px;
  box-shadow: 0 calc(var(--px) * 2) 0 rgba(0, 0, 0, 0.4);
}


.animated-avatar {
  border: 1px solid rgba(255, 203, 115, 0.45);
  border-radius: 0;
  overflow: hidden;
  background: rgba(22, 14, 9, 0.9);
  image-rendering: pixelated;
}

.animated-avatar-strip {
  display: block;
  height: 100%;
  image-rendering: pixelated;
}


button {
  border: 2px solid var(--wood-900);
  border-radius: 2px;
  padding: 7px 10px;
  background: var(--wood-500);
  box-shadow:
    inset 0 2px 0 var(--wood-400),
    inset 0 -3px 0 var(--wood-700);
  color: var(--text);
  font-family: var(--font-ui);
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
  transition: filter 90ms steps(2);
  touch-action: manipulation;
}

button:hover:enabled {
  filter: brightness(1.18);
}

button:active:enabled {
  filter: brightness(0.92);
}

button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

button.primary,
button.secondary,
button.danger {
  border: solid transparent;
  border-width: calc(var(--px-ui) * 3) calc(var(--px-ui) * 5) calc(var(--px-ui) * 5);
  border-image: var(--btn-img) 5 fill / calc(var(--px-ui) * 5) / 0 stretch;
  border-radius: 0;
  background: none;
  box-shadow: none;
  font-weight: 700;
  text-shadow: var(--shadow-text);
}

button.primary:active:enabled,
button.secondary:active:enabled,
button.danger:active:enabled {
  border-image-source: var(--btn-img-down);
  border-width: calc(var(--px-ui) * 5) calc(var(--px-ui) * 5) calc(var(--px-ui) * 3);
}

button.primary {
  --btn-img: var(--img-btn-gold);
  --btn-img-down: var(--img-btn-gold-down);
  color: #3a1d08;
  text-shadow: 0 var(--px-ui) 0 rgba(255, 240, 184, 0.55);
}

button.secondary {
  --btn-img: var(--img-btn-slate);
  --btn-img-down: var(--img-btn-slate-down);
}


.gold-btn-icon {
  width: 14px;
  height: 14px;
  object-fit: contain;
  vertical-align: -2px;
  margin-left: 2px;
}

.no-wrap-line {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  white-space: nowrap;
}

button.danger {
  --btn-img: var(--img-btn-red);
  --btn-img-down: var(--img-btn-red-down);
}

.db-error {
  margin: 10px 0;
  padding: 9px;
  border-radius: 0;
  background: rgba(150, 28, 28, 0.35);
  border: 1px solid rgba(255, 91, 91, 0.5);
}

.inventory ul,
.meta-modal ul {
  margin: 0;
  padding-left: 0;
  list-style: none;
  display: grid;
  gap: 6px;
}

.materials ul {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.material-icon {
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  display: block;
  image-rendering: pixelated;
  border-radius: 0;
}


.quest-panel {
  position: fixed;
  top: 0;
  bottom: 0;
  left: 0;
  width: min(300px, 84vw);
  background: linear-gradient(160deg, rgba(26, 17, 11, 0.96), rgba(43, 20, 12, 0.92));
  border-right: 1px solid rgba(255, 217, 156, 0.22);
  box-shadow: 8px 0 28px rgba(0, 0, 0, 0.45);
  padding: 18px 16px;
  box-sizing: border-box;
  overflow-y: auto;
  transform: translateX(-100%);
  transition: transform 0.25s ease;
  z-index: 45;
}

.quest-panel.open {
  transform: translateX(0);
}



.damage-flash {
  position: fixed;
  inset: 0;
  z-index: 9000;
  pointer-events: none;
  background: rgba(200, 20, 20, 0.32);
  opacity: 0;
}

.damage-flash.active {
  animation: damage-flash-pulse 0.4s ease-out;
}

@keyframes damage-flash-pulse {
  0% { opacity: 0.75; }
  100% { opacity: 0; }
}


.entity-lever {
  filter: drop-shadow(0 0 3px rgba(220, 160, 40, 0.7));
  position: relative;
  z-index: 3;
  transform: scale(1.6);
}


.entity-lever.activated {
  filter: drop-shadow(0 0 5px rgba(80, 220, 80, 0.9));
}

@keyframes lever-activate {
  0%   { transform: scale(1.6); }
  25%  { transform: scale(2.16) rotate(-12deg); filter: drop-shadow(0 0 8px rgba(80, 220, 80, 1)) brightness(1.8); }
  55%  { transform: scale(1.84) rotate(6deg); }
  100% { transform: scale(1.6) rotate(0deg); }
}

@keyframes lever-reset-shake {
  0%   { transform: scale(1.6) translateX(0) rotate(0deg); }
  15%  { transform: scale(1.6) translateX(-4px) rotate(-8deg); filter: drop-shadow(0 0 6px rgba(220, 50, 50, 1)); }
  35%  { transform: scale(1.6) translateX(4px) rotate(8deg); }
  55%  { transform: scale(1.6) translateX(-3px) rotate(-4deg); }
  75%  { transform: scale(1.6) translateX(3px) rotate(4deg); }
  100% { transform: scale(1.6) translateX(0) rotate(0deg); }
}

.entity-lever.lever-just-activated {
  animation: lever-activate 0.65s ease-out;
}

.entity-lever.lever-just-reset {
  animation: lever-reset-shake 0.6s ease-out;
}


.uncommon {
  color: rgb(78, 186, 116);
}

.rare {
  color: rgb(78, 165, 255);
}

.epic {
  color: rgb(164, 104, 255);
}

.legendary {
  color: rgb(255, 179, 71);
}

.mythic {
  color: rgb(255, 93, 134);
}

/* la lave : un orange qui couve */
.unique {
  color: rgb(255, 106, 18);
  text-shadow: 0 0 6px rgba(255, 70, 0, 0.55);
}


.npc-box {
  margin-top: 10px;
  border: 1px solid rgba(251, 212, 145, 0.34);
  border-radius: 0;
  padding: 8px;
  background: rgba(27, 18, 12, 0.74);
}


.inventory li {
  display: flex;
  gap: 8px;
  border: 1px solid rgba(241, 197, 128, 0.2);
  border-radius: 0;
  padding: 6px;
  background: rgba(23, 15, 10, 0.5);
}

.shrine-gains { list-style: none; padding: 0; margin: 8px 0 14px; display: flex; flex-direction: column; gap: 4px; color: #bde7ff; font-weight: 600; }
img[data-rarity="legendary"] {
  filter: drop-shadow(0 0 4px rgba(255, 200, 70, 0.95)) drop-shadow(0 0 9px rgba(255, 176, 30, 0.55));
  animation: aura-legendary 2.4s ease-in-out infinite;
}
img[data-rarity="mythic"] {
  filter: drop-shadow(0 0 4px rgba(255, 110, 200, 0.95)) drop-shadow(0 0 9px rgba(255, 60, 170, 0.6));
  animation: aura-mythic 2.4s ease-in-out infinite;
}
img[data-rarity="unique"] {
  filter: drop-shadow(0 0 4px rgba(255, 120, 20, 0.95)) drop-shadow(0 0 10px rgba(255, 60, 0, 0.7));
  animation: aura-unique 1.7s ease-in-out infinite;
}
/* l'épreuve de réflexes s'efface en fondu : le combat reparaît dessous */
/* l'aura d'une pièce unique : comme le mythique, mais elle flambe — de presque rien à un halo blanc-or, avec un sursaut */
@keyframes aura-unique {
  0%, 100% { filter: drop-shadow(0 0 1px rgba(255, 120, 20, 0.3)) drop-shadow(0 0 3px rgba(255, 60, 0, 0.15)) brightness(1); }
  45% { filter: drop-shadow(0 0 5px rgba(255, 232, 130, 1)) drop-shadow(0 0 14px rgba(255, 90, 0, 1)) brightness(1.2); }
  70% { filter: drop-shadow(0 0 3px rgba(255, 170, 50, 0.9)) drop-shadow(0 0 8px rgba(255, 60, 0, 0.7)) brightness(1.06); }
}
@keyframes aura-legendary {
  0%, 100% { filter: drop-shadow(0 0 1px rgba(255, 200, 70, 0.12)) drop-shadow(0 0 3px rgba(255, 176, 30, 0.08)); }
  50% { filter: drop-shadow(0 0 4px rgba(255, 215, 100, 1)) drop-shadow(0 0 11px rgba(255, 176, 30, 0.95)); }
}
@keyframes aura-mythic {
  0%, 100% { filter: drop-shadow(0 0 1px rgba(255, 110, 200, 0.12)) drop-shadow(0 0 3px rgba(255, 60, 170, 0.08)); }
  50% { filter: drop-shadow(0 0 4px rgba(255, 150, 220, 1)) drop-shadow(0 0 11px rgba(255, 60, 170, 0.95)); }
}
.tuto-coach { position: fixed; z-index: 9500; width: min(360px, calc(100vw - 16px)); box-sizing: border-box; display: flex; flex-direction: column; gap: 6px; padding: 12px 14px; border-radius: 0; background: linear-gradient(165deg, #241409, #150c06); border: 1px solid rgba(224, 166, 64, 0.7); box-shadow: 0 10px 34px rgba(0, 0, 0, 0.7); color: #f3e6d6; }
.tuto-coach-arrow { position: absolute; left: var(--arrow-x); width: 16px; height: 16px; background: #241409; border: 1px solid rgba(224, 166, 64, 0.7); transform: translateX(-50%) rotate(45deg); }
.tuto-coach.placement-below .tuto-coach-arrow { top: -9px; border-right: none; border-bottom: none; }
.tuto-coach.placement-above .tuto-coach-arrow { bottom: -9px; border-left: none; border-top: none; background: #150c06; }
.tuto-coach-step { font-size: 0.8rem; letter-spacing: 0.1em; text-transform: uppercase; color: #c9a37c; }
.tuto-coach-title { font-size: 1rem; color: #ffd99c; }
.tuto-coach-text { margin: 0; font-size: 0.9rem; line-height: 1.4; }
.tuto-coach-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }
.tuto-highlight { outline: 2px solid #ffd45c !important; outline-offset: 2px; box-shadow: 0 0 0 4px rgba(255, 212, 92, 0.25), 0 0 16px rgba(255, 212, 92, 0.6) !important; animation: tuto-highlight-pulse 1.1s ease-in-out infinite; position: relative; z-index: 2; }
@keyframes tuto-highlight-pulse { 0%, 100% { outline-color: rgba(255, 212, 92, 0.55); } 50% { outline-color: #ffd45c; } }


.ap-panel { margin-top: 8px; display: flex; box-sizing: border-box; width: 100%; align-items: center; justify-content: center; gap: 8px; padding: 7px 10px; border-radius: 0; background: rgba(38, 24, 15, 0.75); border: 1px solid rgba(110, 200, 255, 0.45); }
.ap-panel.enemy { background: rgba(48, 28, 12, 0.75); border-color: rgba(255, 190, 100, 0.5); }
.ap-pips { display: flex; flex: 1; min-width: 0; flex-wrap: nowrap; justify-content: center; gap: 9px; padding: 3px 0; }
.ap-pip { width: 15px; height: 15px; border-radius: 50%; background: rgba(255, 255, 255, 0.1); border: 1px solid rgba(255, 255, 255, 0.18); transition: background 0.2s, box-shadow 0.2s; }
.ap-pip.on { background: radial-gradient(circle at 35% 30%, #d8f4ff, #4fb4ff 55%, #1f74c8); border-color: #bfeaff; box-shadow: 0 0 7px rgba(110, 200, 255, 0.9); }
.ap-panel.enemy .ap-pip.on { background: radial-gradient(circle at 35% 30%, #fff0cc, #ffb04f 55%, #d1691c); border-color: #ffe2b0; box-shadow: 0 0 7px rgba(255, 170, 80, 0.9); }
@media (max-width: 640px) {
  .ap-panel { gap: 7px; padding: 5px 9px; }
  .ap-pip { width: 12px; height: 12px; }
}
.boss-charge-warning { margin: 4px 0 0; padding: 4px 8px; border-radius: 0; background: rgba(255, 90, 60, 0.16); border: 1px solid rgba(255, 110, 80, 0.5); color: #ffb4a3; font-size: 0.86rem; animation: boss-charge-pulse 1s ease-in-out infinite; }
@keyframes boss-charge-pulse { 0%, 100% { opacity: 0.75; } 50% { opacity: 1; } }

.item-perfect { position: relative; overflow: hidden; }
.item-perfect::after { content: ''; position: absolute; top: -20%; bottom: -20%; left: 0; width: 40%; pointer-events: none; background: linear-gradient(105deg, transparent 0%, rgba(255, 236, 190, 0) 30%, rgba(255, 236, 190, 0.22) 50%, rgba(255, 236, 190, 0) 70%, transparent 100%); transform: translateX(-130%) skewX(-18deg); animation: idm-shine-sweep 3.6s ease-in-out infinite; z-index: 3; }
.forge-game { text-align: center; }
.forge-game-head h2 { margin: 0 0 4px; font-size: 1.1rem; color: #ffd99c; }
.forge-game-head p { margin: 0; font-size: 0.9rem; color: #d9c3a6; }
.forge-game-rounds { display: flex; justify-content: center; gap: 10px; }
.forge-game-round { width: 16px; height: 16px; border-radius: 50%; border: 2px solid rgba(255, 217, 156, 0.4); background: rgba(0, 0, 0, 0.3); }
.forge-game-round.current { border-color: #ffd99c; box-shadow: 0 0 8px rgba(255, 217, 156, 0.6); }
.forge-game-round.done { background: radial-gradient(circle at 35% 30%, #fff0cc, #ffb04f 55%, #d1691c); border-color: #ffe2b0; }
.forge-game-bar { position: relative; height: 34px; border-radius: 10px; background: linear-gradient(180deg, #3a2414, #1c1009); border: 1px solid rgba(214, 140, 60, 0.6); overflow: hidden; cursor: pointer; touch-action: manipulation; }
.forge-game-zone { position: absolute; top: 0; bottom: 0; background: linear-gradient(180deg, #ffe08a, #e0a640); box-shadow: 0 0 12px rgba(255, 200, 90, 0.7); }
.forge-game-cursor { position: absolute; top: 0; bottom: 0; width: 4px; margin-left: -2px; background: #fff; border-radius: 2px; box-shadow: 0 0 8px #fff; }
.forge-game-bar.hit { border-color: #6dffa0; box-shadow: 0 0 14px rgba(109, 255, 160, 0.6); }
.forge-game-bar.miss { border-color: #ff6a5a; box-shadow: 0 0 14px rgba(255, 106, 90, 0.6); }
.forge-game-feedback { margin: 0; min-height: 1.2em; font-weight: 700; }
.forge-game-feedback.hit { color: #6dffa0; }
.forge-game-feedback.miss { color: #ff8a7a; }
.forge-game-strike { padding: 12px; font-size: 1rem; font-weight: 800; border-radius: 10px; border: 2px solid #ffe2a0; background: radial-gradient(circle at 35% 28%, #ffe3a3 0%, #e0a640 55%, #a86a16 100%); color: #2a1706; }
.forge-game-strike:disabled { opacity: 0.55; }
.forge-game-hint { opacity: 0.6; font-size: 0.82rem; }
.forge-game-result { margin: 0; font-size: 1.05rem; font-weight: 800; color: #d9c3a6; }
.forge-game-result.perfect { color: #ffd45c; text-shadow: 0 0 10px rgba(255, 212, 92, 0.6); }
.forge-game-item { display: flex; gap: 12px; align-items: center; text-align: left; padding: 10px; border-radius: 10px; background: rgba(255, 190, 120, 0.07); }
.forge-game-item img { width: 44px; height: 44px; object-fit: contain; image-rendering: pixelated; }
.forge-game-item > div { display: flex; flex-direction: column; gap: 3px; }
.idm-shine { position: absolute; inset: 0; overflow: hidden; border-radius: inherit; pointer-events: none; z-index: 0; }
.idm-shine::before { content: ''; position: absolute; top: -20%; bottom: -20%; left: 0; width: 45%; background: linear-gradient(105deg, transparent 0%, rgba(255, 236, 190, 0) 30%, rgba(255, 236, 190, 0.28) 50%, rgba(255, 236, 190, 0) 70%, transparent 100%); transform: translateX(-130%) skewX(-18deg); animation: idm-shine-sweep 3.6s ease-in-out infinite; }
@keyframes idm-shine-sweep { 0% { transform: translateX(-130%) skewX(-18deg); } 55%, 100% { transform: translateX(330%) skewX(-18deg); } }
.idm > *:not(.idm-shine) { position: relative; z-index: 1; }
.idm > .idm-close { position: absolute; }
.idm-head { display: flex; gap: 14px; align-items: center; padding-right: 30px; }
.idm-icon img { width: 40px; height: 40px; object-fit: contain; image-rendering: pixelated; }
.idm-title { min-width: 0; display: flex; flex-direction: column; gap: 6px; }
.idm-title h2 { margin: 0; font-size: 1.15rem; line-height: 1.2; overflow-wrap: anywhere; }
.idm-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.idm-chip img { width: 13px; height: 13px; }
.idm-chip-equipped { color: #7fe3a1; border-color: rgba(127, 227, 161, 0.5); }
.idm-stats { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.idm-stat strong { font-size: 1.3rem; }
.idm-stat-label { font-size: 0.82rem; letter-spacing: 0.06em; text-transform: uppercase; color: #c9a37c; }
.idm-section { display: flex; flex-direction: column; gap: 6px; }
.idm-section h3 { margin: 0; font-size: 0.82rem; letter-spacing: 0.08em; text-transform: uppercase; color: #c9a37c; }
.idm-sub { margin: 0; font-size: 0.86rem; color: #aab3c6; }
.idm-empty { margin: 0; font-size: 0.9rem; color: #7d8799; }
.idm-list { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 4px; font-size: 0.9rem; color: #bde7ff; }
.idm-list-muted { color: #8fa6b8; font-size: 0.86rem; }
.idm-compare-section { padding: 12px; border-radius: 0; background: rgba(255, 170, 80, 0.1); border: 1px solid rgba(255, 170, 80, 0.4); gap: 8px; }
.idm-compare-section h3 { color: #ffcf9a; font-size: 0.86rem; }
.idm-compare { display: flex; flex-direction: column; gap: 8px; }
.idm-compare-row { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 0; background: rgba(0, 0, 0, 0.3); border-left: 5px solid #8a7a6a; }
.idm-compare-row.delta-up { border-left-color: #4fdc86; background: rgba(60, 200, 110, 0.14); }
.idm-compare-row.delta-down { border-left-color: #ff6a5a; background: rgba(255, 90, 70, 0.14); }
.idm-compare-label { font-size: 1rem; font-weight: 800; letter-spacing: 0.08em; color: #ffd9b0; }
.idm-compare-values { text-align: center; font-size: 1.15rem; color: #d8c4ac; }
.idm-compare-values b { color: #fff; font-size: 1.3rem; }
.idm-arrow { color: #a08466; margin: 0 4px; }
.idm-delta { font-size: 1.6rem; line-height: 1; }
.idm-compare-row.delta-up .idm-delta { color: #6dffa0; }
.idm-compare-row.delta-down .idm-delta { color: #ff8a7a; }
.idm-compare-row.delta-flat .idm-delta { color: #c9b49a; }
.idm-bonus-title { margin: 6px 0 0; font-size: 0.82rem; letter-spacing: 0.08em; text-transform: uppercase; color: #ffcf9a; }
.idm-bonus-compare { display: flex; flex-direction: column; gap: 4px; }
.idm-bonus-row { display: grid; grid-template-columns: 1fr auto auto; align-items: center; gap: 10px; padding: 6px 10px; border-radius: 0; background: rgba(0, 0, 0, 0.22); border-left: 3px solid #8a7a6a; font-size: 0.9rem; }
.idm-bonus-row.delta-up { border-left-color: #4fdc86; }
.idm-bonus-row.delta-down { border-left-color: #ff6a5a; }
.idm-bonus-label { color: #e6d2ba; }
.idm-bonus-values { color: #bda88f; white-space: nowrap; }
.idm-bonus-values b { color: #fff; }
.idm-bonus-delta { min-width: 42px; text-align: right; }
.idm-bonus-row.delta-up .idm-bonus-delta { color: #6dffa0; }
.idm-bonus-row.delta-down .idm-bonus-delta { color: #ff8a7a; }
.idm-bonus-row.delta-flat .idm-bonus-delta { color: #c9b49a; }
.idm-unequip { padding: 10px; border-radius: 0; border: 1px solid rgba(255, 130, 110, 0.45); background: rgba(255, 110, 90, 0.1); color: #ffb4a3; font-size: 0.95rem; font-weight: 600; cursor: pointer; }


.delta-up {
  color: #86f0af;
}

.delta-down {
  color: #ff9e93;
}

.delta-flat {
  color: #d2d8de;
}


.overlay-combat,
.overlay-meta,
.overlay-end {
  position: fixed;
  inset: 0;
  display: grid;
  place-items: center;
}

.overlay-combat {
  background: rgba(7, 5, 3, 0.78);
  z-index: 160;
  transition: background 0.6s ease;
}
.overlay-combat[data-actor="player"] {
  background: rgba(14, 9, 6, 0.92);
}
.overlay-combat[data-actor="enemy"] {
  background: rgba(30, 4, 4, 0.88);
}

.tuto-welcome-overlay {
  z-index: 200;
}

@keyframes tuto-blink {
  50% { opacity: 0; }
}

.tuto-tip-card {
  position: fixed;
  bottom: 72px;
  right: 16px;
  max-width: 270px;
  background: rgba(21, 13, 8, 0.96);
  border: 1px solid rgba(255, 220, 100, 0.38);
  border-radius: 0;
  padding: 10px 12px;
  z-index: 60;
  display: flex;
  gap: 6px;
  align-items: flex-start;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.5);
}
.tuto-tip-card-inner {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  flex: 1;
}
.tuto-tip-icon {
  font-size: 1.3rem;
  line-height: 1;
  flex-shrink: 0;
}
.tuto-tip-icon-img {
  width: 28px;
  height: 28px;
  object-fit: contain;
  flex-shrink: 0;
  image-rendering: pixelated;
}
.tuto-tip-sprite-wrap {
  width: 32px;
  height: 32px;
  overflow: hidden;
  flex-shrink: 0;
}
.tuto-tip-sprite-img {
  height: 32px;
  width: auto;
  image-rendering: pixelated;
}
.tuto-tip-title {
  display: block;
  color: #ffd166;
  font-size: 0.9rem;
  margin-bottom: 3px;
}
.tuto-tip-text {
  color: rgba(220, 207, 175, 0.8);
  font-size: 0.82rem;
  line-height: 1.4;
  margin: 0;
}
.tuto-tip-close {
  background: none;
  border: none;
  color: rgba(220, 207, 175, 0.45);
  cursor: pointer;
  padding: 0;
  font-size: 0.82rem;
  line-height: 1;
  flex-shrink: 0;
}
.tuto-tip-close:hover {
  color: rgba(220, 207, 175, 0.8);
}
.tuto-tip-slide-enter-active,
.tuto-tip-slide-leave-active {
  transition: all 0.3s ease;
}
.tuto-tip-slide-enter-from,
.tuto-tip-slide-leave-to {
  opacity: 0;
  transform: translateX(20px);
}

.combat-intro-overlay {
  position: absolute;
  inset: 0;
  z-index: 41;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  background: rgba(4, 3, 2, 0.85);
}

.combat-intro-modal {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 20px;
  padding: 28px 36px;
  border-radius: 0;
  border: 2px solid rgba(252, 208, 135, 0.5);
  background: linear-gradient(165deg, rgba(33, 21, 13, 0.97), rgba(35, 18, 12, 0.95));
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.4), 0 24px 48px rgba(0, 0, 0, 0.6);
  cursor: pointer;
  animation: combat-intro-modal-in 0.4s ease-out;
}

@keyframes combat-intro-modal-in {
  from {
    opacity: 0;
    transform: scale(0.92);
  }

  to {
    opacity: 1;
    transform: scale(1);
  }
}

.combat-intro-sprite-box {
  width: 160px;
  height: 160px;
  overflow: hidden;
  flex-shrink: 0;
  animation: combat-intro-sprite-in 0.5s ease-out 0.2s both;
}

@keyframes combat-intro-sprite-in {
  from {
    opacity: 0;
    transform: scale(0.3);
  }

  to {
    opacity: 1;
    transform: scale(1);
  }
}

.combat-intro-sprite-img {
  display: block;
  height: 100%;
  transform-origin: 0 0;
  image-rendering: pixelated;
  image-rendering: crisp-edges;
  filter: drop-shadow(0 4px 12px rgba(0, 0, 0, 0.5));
}

.battle-actor {
  position: relative;
  width: clamp(112px, 16.4vw, 220px);
  min-height: 185px;
  display: grid;
  place-items: end center;
  transform-origin: 50% 82%;
  filter: drop-shadow(0 12px 12px rgba(0, 0, 0, 0.52));
}

.battle-actor.enemy {
  width: clamp(112px, 16.4vw, 220px);
}

.battle-actor::after {
  content: '';
  position: absolute;
  inset: 28% 18% 12%;
  border-radius: 999px;
  pointer-events: none;
  opacity: 0;
}

.battle-sprite-frame {
  width: 100%;
  max-height: 190px;
  overflow: hidden;
  image-rendering: pixelated;
  transform-origin: 50% 100%;
}

.battle-sprite-strip {
  display: block;
  height: 100%;
  image-rendering: pixelated;
}

.battle-actor[data-state='idle'] {
  animation: battler-idle 2.4s ease-in-out infinite;
}

.battle-actor.player[data-state='attack'] {
  animation: battler-dash-player 340ms cubic-bezier(0.16, 0.68, 0.4, 1) 1;
}

.battle-actor.enemy[data-state='attack'] {
  animation: battler-dash-enemy 340ms cubic-bezier(0.16, 0.68, 0.4, 1) 1;
}

.battle-actor[data-state='cast'] {
  animation: battler-cast 430ms ease-out 1;
}

.battle-actor[data-state='cast']::after {
  animation: cast-aura 430ms ease-out 1;
}

.battle-actor[data-state='hit'] {
  animation: battler-hit 280ms ease-in-out 1;
}

/* Le coup fatal reste lisible pendant que le combattant s'efface. */
.battle-actor[data-state='death'] > :not(.battle-popups) {
  animation: battler-death 880ms ease forwards;
}

/* un nouvel ennemi entre dans un duel qui continue (les vagues d'un autel) */
.battle-actor.enemy.is-arriving[data-state='idle'] {
  animation: battler-arrive 420ms cubic-bezier(0.2, 0.8, 0.2, 1) 1;
}

@keyframes battler-arrive {
  from {
    opacity: 0;
    translate: 28% 0;
  }
  to {
    opacity: 1;
    translate: 0 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .battle-actor.enemy.is-arriving[data-state='idle'] {
    animation: none;
  }
}

.battle-projectile {
  position: absolute;
  top: 58%;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: radial-gradient(circle at 35% 35%, #fff6d7, #73d7ff 42%, #13799b 70%);
  box-shadow: 0 0 16px rgba(135, 225, 255, 0.65);
  z-index: 2;
}

.battle-projectile.from-player {
  left: 26%;
  animation: battle-projectile-right 360ms linear forwards;
}

.battle-projectile.from-enemy {
  left: 74%;
  animation: battle-projectile-left 360ms linear forwards;
}

.battle-impact {
  position: absolute;
  top: 58%;
  width: 92px;
  height: 92px;
  border-radius: 50%;
  pointer-events: none;
  mix-blend-mode: screen;
  background: radial-gradient(circle, rgba(255, 247, 195, 0.88), rgba(255, 150, 102, 0.24), transparent 70%);
  animation: battle-impact-burst 260ms ease-out forwards;
  z-index: 2;
}

.battle-impact.on-player {
  left: 22%;
}

.battle-impact.on-enemy {
  left: 78%;
}

/* la boîte du corps du combattant : même cadre que son sprite, pieds en bas (voir battleAuraBoxStyle) */
.battle-aura-frame {
  position: absolute;
  bottom: 0;
  left: 0;
  width: 100%;
  max-height: 190px;
  pointer-events: none;
}

.battle-aura-box {
  position: absolute;
  bottom: 0;
  left: 50%;
  translate: -50% 0;
}

/* le compagnon invoqué se tient derrière le héros, au pied de la scène */
.battle-actor.player .battle-pet { bottom: 4%; left: -14%; width: 34%; }
.battle-popups {
  position: absolute;
  top: 41%;
  left: 79%;
  z-index: 5;
  pointer-events: none;
  display: grid;
  justify-items: center;
  translate: -50% 0;
}

.battle-popup {
  margin-top: 4px;
  font-weight: 700;
  letter-spacing: 0.02em;
  text-shadow: 0 2px 4px rgba(0, 0, 0, 0.6);
  animation: popup-float 900ms ease-out forwards;
}

.battle-actor.enemy .battle-popups { left: 21%; }
.battle-popup.is-critical {
  color: #ff4436;
  scale: 1.2;
}
.battle-popup.damage:not(.is-critical) {
  color: #fff7dd;
}

.battle-popup.heal {
  color: #abf3be;
}

@keyframes battler-idle {

  0%,
  100% {
    transform: translateY(0);
  }

  50% {
    transform: translateY(-4px);
  }
}

@keyframes battler-dash-player {
  0% {
    transform: translateX(0);
  }

  40% {
    transform: translateX(38px);
  }

  100% {
    transform: translateX(0);
  }
}

@keyframes battler-dash-enemy {
  0% {
    transform: translateX(0);
  }

  40% {
    transform: translateX(-38px);
  }

  100% {
    transform: translateX(0);
  }
}

@keyframes battler-cast {
  0% {
    transform: scale(1);
    filter: saturate(1);
  }

  50% {
    transform: scale(1.05);
    filter: saturate(1.2) brightness(1.2);
  }

  100% {
    transform: scale(1);
    filter: saturate(1);
  }
}

@keyframes cast-aura {
  0% {
    opacity: 0;
    transform: scale(0.6);
    box-shadow: 0 0 0 rgba(141, 215, 255, 0.2);
  }

  40% {
    opacity: 0.8;
    transform: scale(1);
    box-shadow: 0 0 28px rgba(141, 215, 255, 0.55);
  }

  100% {
    opacity: 0;
    transform: scale(1.2);
    box-shadow: 0 0 0 rgba(141, 215, 255, 0);
  }
}

@keyframes battler-hit {
  0% {
    transform: translateX(0);
  }

  25% {
    transform: translateX(-8px);
  }

  50% {
    transform: translateX(7px);
  }

  75% {
    transform: translateX(-5px);
  }

  100% {
    transform: translateX(0);
  }
}

@keyframes battler-death {
  0% {
    opacity: 1;
    translate: 0 0;
    rotate: 0deg;
    filter: saturate(1);
  }

  65% {
    opacity: 0.45;
    translate: 0 18px;
    rotate: 4deg;
    filter: saturate(0.55);
  }

  100% {
    opacity: 0;
    translate: 0 38px;
    rotate: 8deg;
    filter: saturate(0.35);
  }
}

@keyframes battle-projectile-right {
  0% {
    transform: translate(-50%, -50%) scale(0.75);
    opacity: 0;
  }

  10% {
    opacity: 1;
  }

  100% {
    transform: translate(210%, -95%) scale(1.08);
    opacity: 0;
  }
}

@keyframes battle-projectile-left {
  0% {
    transform: translate(-50%, -50%) scale(0.75);
    opacity: 0;
  }

  10% {
    opacity: 1;
  }

  100% {
    transform: translate(-210%, -95%) scale(1.08);
    opacity: 0;
  }
}


@keyframes battle-impact-burst {
  0% {
    transform: translate(-50%, -50%) scale(0.4);
    opacity: 0;
  }

  35% {
    opacity: 0.95;
  }

  100% {
    transform: translate(-50%, -50%) scale(1.15);
    opacity: 0;
  }
}

@keyframes popup-float {
  0% {
    transform: translateY(0);
    opacity: 0;
  }

  14%, 70% {
    opacity: 1;
  }

  100% {
    transform: translateY(-34px);
    opacity: 0;
  }
}

.dialogue-line.log-buff { color: #7fffb0; }

.overlay-meta {
  display: flex;
  align-items: center;
  justify-content: center;
  background: radial-gradient(ellipse at center, rgba(40, 20, 8, 0.6), rgba(0, 0, 0, 0.88));
  z-index: 55;
  padding: 24px 16px;
  box-sizing: border-box;
}

.meta-modal {
  width: min(720px, calc(100vw - 32px));
  max-height: calc(100vh - 48px);
  overflow: auto;
  scrollbar-width: none;
  -ms-overflow-style: none;
  border: calc(var(--px) * 8) solid transparent;
  border-image: var(--img-panel-ornate) 12 fill / calc(var(--px) * 12) / 0 repeat;
  padding: 6px 8px;
}

.meta-modal::-webkit-scrollbar {
  display: none;
}

.npc-modal {
  --win-w: 40rem;
}

.npc-modal--wide {
  --win-w: 56.25rem;
}

.portal-confirm-modal,
.riddle-modal,
.shrine-modal,
.end-modal {
  --win-w: 32.5rem;
}

/* le bandeau du campement : ce qu'on vient de récupérer, en bas de l'écran, sans rien bloquer */
.camp-toast {
  position: fixed;
  bottom: calc(18px + env(safe-area-inset-bottom, 0px));
  left: 50%;
  z-index: 52;
  display: grid;
  justify-items: center;
  gap: calc(var(--px-ui) * 3);
  box-sizing: border-box;
  width: max-content;
  max-width: min(680px, calc(100vw - 20px));
  padding: calc(var(--px-ui) * 4) calc(var(--px-ui) * 7);
  background: rgba(14, 9, 5, 0.96);
  box-shadow: 0 0 0 var(--px-ui) var(--gold-lo), 0 0 0 calc(var(--px-ui) * 2) #000, 0 calc(var(--px-ui) * 5) 0 rgba(0, 0, 0, 0.45);
  color: var(--text);
  font-family: var(--font-ui);
  text-align: center;
  cursor: pointer;
  translate: -50% 0;
}

.camp-toast .camp-toast__title {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: calc(var(--px-ui) * 4);
  margin: 0;
  color: var(--gold-hi);
  font-size: 1rem;
  font-weight: 700;
  line-height: 1.3;
}

.camp-toast__title img {
  flex: none;
  width: 22px;
  height: 22px;
  image-rendering: pixelated;
}

.camp-toast .camp-toast__none {
  margin: 0;
  color: var(--text-dim);
  font-size: 0.92rem;
}

.camp-toast-enter-active,
.camp-toast-leave-active {
  transition: opacity 180ms steps(4), translate 180ms steps(4);
}

.camp-toast-enter-from,
.camp-toast-leave-to {
  opacity: 0;
  translate: -50% 12px;
}

@media (max-width: 760px) {
  .camp-toast {
    bottom: calc(10px + env(safe-area-inset-bottom, 0px));
    padding: calc(var(--px-ui) * 3) calc(var(--px-ui) * 4);
  }

  .camp-toast .rpg-gain {
    padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 4);
    font-size: 0.92rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .camp-toast-enter-active,
  .camp-toast-leave-active {
    transition: none;
  }
}

.sell-confirm-modal {
  --win-w: 27.5rem;
}

.twentyone-modal {
  --win-w: 38rem;
}

.challenge-modal,
.exit-choice-modal,
.forge-modal,
.item-detail-modal {
  --win-w: 30rem;
}

.socketer-modal {
  --win-w: 45rem;
}

.identifier-modal {
  --win-w: 53.75rem;
}

.tuto-welcome-modal {
  --win-w: 40rem;
}

.win-fill {
  display: inline-flex;
  flex: 1 1 auto;
}

.win-fill > :deep(.rpg-btn) {
  flex: 1 1 auto;
}

.sell-confirm {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 6);
}

.sell-confirm__slot {
  width: 64px;
  flex: none;
}

.sell-confirm__text {
  display: grid;
  justify-items: start;
  gap: calc(var(--px-ui) * 3);
  min-width: 0;
}

.sell-confirm__text strong {
  font-size: 1.1rem;
  overflow-wrap: anywhere;
}

.sell-confirm__text small {
  color: var(--text-dim);
  font-size: 0.95rem;
  line-height: 1.3;
}

.tuto-welcome-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: calc(var(--px-ui) * 5);
}

.tuto-welcome-dots {
  display: flex;
  flex: 1 1 auto;
  gap: calc(var(--px-ui) * 3);
}

.tuto-welcome-dots i {
  width: calc(var(--px-ui) * 5);
  height: calc(var(--px-ui) * 5);
  background: var(--wood-500);
  box-shadow: 0 0 0 var(--px-ui) var(--wood-900);
  rotate: 45deg;
}

.tuto-welcome-dots i.active {
  background: var(--gold);
}

.overlay-end > .meta-modal {
  margin: auto;
}

.passive-tree-modal {
  --win-w: 61.25rem;
}

.skills-modal {
  --win-w: 38.75rem;
}

.characteristics-modal {
  --win-w: 45rem;
}

.levelup-modal {
  --win-w: 30rem;
}

.meta-modal.inventory-modal {
  box-sizing: border-box;
  width: min(960px, calc(100vw - 16px));
  max-height: calc(100dvh - 16px);
}

.overlay-meta:has(> .inventory-modal),
.overlay-meta:has(> .loot-modal),
.overlay-meta:has(> .wandering-merchant-modal) {
  padding: 8px;
}

.inventory-modal-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.inventory-modal-head h2 {
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.inventory-modal-head img {
  width: 22px;
  height: 22px;
  image-rendering: pixelated;
}

/* ----- Butin récupéré: refonte ----- */
.meta-modal.loot-modal {
  box-sizing: border-box;
  width: min(600px, calc(100vw - 16px));
  max-height: calc(100dvh - 16px);
}

.warning {
  color: #ffb8a5;
}


/* Cliquable: brillance or qui prend de l'ampleur puis redescend (style Aethermoor) */

@keyframes passive-btn-shine {

  /* Début / fin : lueur douce, proche du bouton */
  0%,
  100% {
    box-shadow:
      0 0 8px rgba(255, 215, 120, 0.2),
      0 0 16px rgba(255, 200, 100, 0.12),
      0 2px 6px rgba(180, 140, 80, 0.15);
  }

  /* Montée : la brillance prend de l'ampleur */
  35% {
    box-shadow:
      0 0 14px rgba(255, 220, 130, 0.35),
      0 0 28px rgba(255, 205, 110, 0.22),
      0 0 42px rgba(255, 190, 90, 0.12),
      0 2px 12px rgba(200, 160, 90, 0.25);
  }

  /* Pic : dispersion max, halo doré qui s'étale */
  50% {
    box-shadow:
      0 0 20px rgba(255, 225, 140, 0.45),
      0 0 40px rgba(255, 210, 120, 0.28),
      0 0 60px rgba(255, 195, 100, 0.15),
      0 2px 16px rgba(210, 170, 100, 0.3);
  }

  /* Redescente */
  65% {
    box-shadow:
      0 0 14px rgba(255, 220, 130, 0.35),
      0 0 28px rgba(255, 205, 110, 0.22),
      0 0 42px rgba(255, 190, 90, 0.12),
      0 2px 12px rgba(200, 160, 90, 0.25);
  }
}


/* ----- Modal Compétences (refonte: couleurs jeu, cartes lisibles) ----- */




.meta-modal li {
  border: 1px solid rgba(244, 203, 138, 0.22);
  border-radius: 0;
  padding: 8px;
  background: rgba(24, 16, 11, 0.56);
}

@keyframes npc-flow {
  from {
    opacity: 0.6;
    transform: translateX(-8px);
  }

  to {
    opacity: 1;
    transform: translateX(0);
  }
}

.overlay-end {
  background: rgba(7, 5, 3, 0.72);
  z-index: 70;
}


@media (max-width: 760px) {
  .overlay-combat {
    place-items: stretch;
  }

  .battle-projectile {
    width: 12px;
    height: 12px;
  }

  .battle-impact {
    width: 52px;
    height: 52px;
  }

  /* Mobile layout restructure */
  .layout {
    padding: 10px 10px 90px;
  }


  /* Transition slide depuis le bas */
  .bar-slide-enter-active {
    transition: transform 300ms cubic-bezier(0.34, 1.3, 0.64, 1), opacity 220ms ease;
  }

  .bar-slide-leave-active {
    transition: transform 220ms cubic-bezier(0.4, 0, 1, 1), opacity 180ms ease;
  }

  .bar-slide-enter-from,
  .bar-slide-leave-to {
    transform: translateY(100%);
    opacity: 0;
  }


}


@media (max-width: 900px) {


  .meta-modal {
    width: min(calc(100vw - 32px), 700px);
  }
}


/* Challenge Modal */
.challenge-result.won { color: #7fdd9a; }
.challenge-result.lost { color: #e08070; }
@keyframes dice-spin {
  0% { transform: rotate(-8deg) scale(1); }
  50% { transform: rotate(8deg) scale(1.08); }
  100% { transform: rotate(-8deg) scale(1); }
}

/* Wandering Merchant Modal */
.meta-modal.wandering-merchant-modal {
  box-sizing: border-box;
  width: min(880px, calc(100vw - 16px));
  max-height: calc(100dvh - 16px);
}
.merchant-header-avatar {
  width: 100%;
  height: 100%;
  border: 0;
}

/* Merchant arrival / departure toasts */
.merchant-toast {
  position: fixed;
  bottom: 90px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(21, 15, 10, 0.94);
  border-radius: 0;
  padding: 12px 16px;
  display: flex;
  align-items: center;
  gap: 12px;
  z-index: 500;
  max-width: 340px;
  width: max-content;
  box-shadow: 0 4px 20px rgba(0,0,0,0.6);
  pointer-events: auto;
}
.merchant-toast-arrival {
  border: 1px solid #ffb347;
}
.merchant-toast-departed {
  border: 1px solid #6a5a80;
  color: #a09070;
}
.merchant-toast-body {
  flex: 1;
  font-size: 0.95rem;
  line-height: 1.4;
}
.merchant-toast-close {
  background: none;
  border: none;
  color: #8a7a60;
  cursor: pointer;
  font-size: 0.9rem;
  padding: 2px 4px;
  flex-shrink: 0;
}
.merchant-toast-close:hover {
  color: #e0cca0;
}
.toast-slide-enter-active,
.toast-slide-leave-active {
  transition: opacity 0.35s ease, transform 0.35s ease;
}
.toast-slide-enter-from,
.toast-slide-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(16px);
}

/* ── Modal choix sortie donjon ── */
.exit-btn-camp:hover  { border-color: rgba(100,200,120,0.5); background: rgba(40,120,60,0.12); }
.exit-btn-next:hover  { border-color: rgba(200,100,60,0.5); background: rgba(120,40,20,0.12); }
.exit-btn-stay { opacity: 0.7; }
.exit-btn-stay:hover  { border-color: rgba(255,217,156,0.3); background: rgba(255,217,156,0.05); opacity: 1; }




/* ── TAB CRAFT (CAMP) ── */

.battle-meta-stat { display: inline-flex; align-items: center; gap: 3px; }
.battle-meta-stat img { width: 14px; height: 14px; object-fit: contain; }

/* ────────────────────────────────────────────────
   TAB FORGE
   ──────────────────────────────────────────────── */

.forge-result-enter-active, .forge-result-leave-active { transition: opacity 0.3s; }
.forge-result-enter-from, .forge-result-leave-to { opacity: 0; }


/* ───────── Campement : contenu des onglets (le cadre est dans HubScreen) ───────── */
.camp-home {
  display: grid;
  gap: calc(var(--px-ui) * 6);
}

.camp-rest {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 8);
}

.camp-rest__icon {
  width: 56px;
  height: 56px;
  flex: none;
  object-fit: contain;
  image-rendering: pixelated;
}

.camp-rest__bars {
  display: grid;
  flex: 1 1 220px;
  gap: calc(var(--px-ui) * 3);
  min-width: 0;
}

.camp-rest__go {
  display: inline-flex;
  flex: none;
}

.camp-mats {
  display: flex;
  flex-wrap: wrap;
  gap: calc(var(--px-ui) * 4);
}

.camp-mat {
  font-size: 1rem;
}

.camp-empty {
  margin: 0;
  color: var(--text-faint);
}

.camp-forge {
  display: grid;
  gap: calc(var(--px-ui) * 5);
}

/* au coin du feu : le héros et ses alliés, sans cadre */
.campsite-hero {
  display: block;
  width: calc(var(--art) * 0.36);
  aspect-ratio: 1;
  pointer-events: auto;
}

.campsite-hero .animated-avatar {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
  background: none;
}

/* téléphone : l'accueil du campement tient dans son cadre (fiche, repos sur une ligne, matériaux) */
@media (max-width: 760px) {
  .camp-home {
    align-content: start;
    gap: calc(var(--px-ui) * 3);
    overflow-y: auto;
  }

  .camp-home .camp-rest {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: calc(var(--px-ui) * 3);
    padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 3);
  }

  .camp-home .camp-rest__go .rpg-btn {
    min-height: 0;
    height: 40px;
    padding-inline: calc(var(--px-ui) * 4);
    font-size: 0.9rem;
    white-space: nowrap;
  }

  .camp-home .camp-rest__icon {
    display: none;
  }

  .camp-home .camp-rest__bars {
    flex: 1 1 0;
    gap: calc(var(--px-ui) * 1);
  }

  .camp-home .camp-mats {
    gap: calc(var(--px-ui) * 2) calc(var(--px-ui) * 4);
    padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 3);
  }

  .camp-forge {
    grid-template-rows: minmax(0, 1fr);
    gap: calc(var(--px-ui) * 2);
  }

  .camp-forge > :last-child {
    min-height: 0;
    overflow-y: auto;
  }
}

@media (max-width: 760px) {
  .camp-rest {
    flex-wrap: wrap;
    gap: calc(var(--px-ui) * 4) calc(var(--px-ui) * 5);
  }

  .camp-rest__icon {
    width: 40px;
    height: 40px;
  }

  .camp-rest__go {
    flex: 1 1 100%;
  }

  .camp-rest__go .rpg-btn {
    flex: 1 1 auto;
  }
}

/* ═════════ v2 — carte d'annonce du combat (l'écran lui-même est dans CombatScreen) ═════════ */
.combat-intro-modal {
  border: calc(var(--px) * 8) solid transparent;
  border-image: var(--img-panel-ornate) 12 fill / calc(var(--px) * 12) / 0 repeat;
  background: none;
  box-shadow: none;
  gap: calc(var(--px-ui) * 5);
  padding: calc(var(--px-ui) * 5) calc(var(--px-ui) * 16) calc(var(--px-ui) * 8);
}

@media (max-width: 760px) and (orientation: portrait) {
  .battle-actor.enemy.is-cerberus { translate: -9% 0; }
}

/* acteurs et effets rendus dans CombatScreen (côté du sprite : --cb-actor) */
.battle-actor,
.battle-actor.enemy {
  width: var(--cb-actor, 200px);
  min-height: 0;
}

.battle-sprite-frame {
  max-height: none;
}

.battle-projectile,
.battle-impact {
  top: auto;
  bottom: calc(var(--cb-actor, 200px) * 0.3);
}

.battle-popup {
  font: 700 1.5rem/1 var(--font-ui);
  text-shadow: 0 2px 0 #000, 0 0 6px rgba(0, 0, 0, 0.8);
}

.combat-intro-kicker {
  margin: 0;
  color: var(--text-dim);
  font: 700 1rem/1.2 var(--font-ui);
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.combat-intro-name {
  margin: 0;
  color: var(--gold-hi);
  font: 700 2.3rem/1.15 var(--font-heading);
  text-align: center;
  text-shadow: var(--shadow-text);
}

.combat-intro-modal.is-boss .combat-intro-kicker,
.combat-intro-modal.is-boss .combat-intro-name {
  color: var(--hp-hi);
}


</style>
