<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import ItemSlot from '../components/ItemSlot.vue'
import RpgBar from '../components/RpgBar.vue'
import RpgButton from '../components/RpgButton.vue'
import StageTrial from '../components/StageTrial.vue'
import StatusAuras from '../components/StatusAuras.vue'
import TacticIcon from '../components/TacticIcon.vue'
import CombatTactics from '../components/CombatTactics.vue'
import { woundedSprite } from '../heroes/woundedSprite'
import SummonBadge from '../components/SummonBadge.vue'
import { playSfx } from '../audio/sfx'
import { ARROW_LANES } from '../fx/reflexTrial'
import { createFxPlayer } from '../fx/skillFx'
import { GLYPHS } from '../icons/glyphs'
import { trimmedIcon } from '../icons/trimIcon'

/**
 * Écran de combat : la scène (plaques de vie, sprites et impacts) et
 * la barre d'actions en médaillons. Le détail d'une action s'affiche dans le
 * bandeau du bas : au survol / focus à la souris et à la manette ; au doigt,
 * un premier appui choisit l'action, un second la lance.
 *
 *   player / enemy : { name, hp, maxHp, mana, maxMana, hasMana, ap, maxAp, boss?,
 *                      effects: [{ id, label, cls, turns }] }
 *   skills     : [{ id, index, name, description, icon, apCost, manaCost, cooldown, remaining, ready, blocked }]
 *   attack     : { ready, apCost, blocked }      flee : { rate, apCost }
 *   itemGroups : [{ id, label, icon, items: [Case + { effect, usable, reason }] }]
 *   log        : [{ text, cls }]
 *   highlight  : repère du tutoriel ('actions' | 'endturn' | 'player-ap' | 'enemy-ap')
 *
 * Sprites : slots `player`, `enemy` (acteurs animés) et `fx` (projectile, impact),
 * fournis par le parent qui tient l'animation.
 *
 * Une épreuve de réflexes (`trial`, l'attaque annoncée d'un boss qui part) se joue dans la scène
 * elle-même (voir StageTrial) : les plaques, le journal et la barre d'actions s'effacent le temps
 * qu'elle dure — la barre garde sa place et porte les touches de l'épreuve.
 */
const props = defineProps({
  actor: { type: String, default: '' },
  turnLabel: { type: String, default: '' },
  outro: { type: String, default: '' },
  warning: { type: String, default: '' },
  hint: { type: String, default: '' },
  live: { type: Boolean, default: true },
  canAct: { type: Boolean, default: false },
  player: { type: Object, required: true },
  enemy: { type: Object, required: true },
  attack: { type: Object, required: true },
  tactics: Object,
  skills: { type: Array, default: () => [] },
  flee: { type: Object, required: true },
  emphasizeEnd: { type: Boolean, default: false },
  itemGroups: { type: Array, default: () => [] },
  log: { type: Array, default: () => [] },
  highlight: { type: String, default: '' },
  sceneStyle: { type: Object, default: null },
  /** Un décor à part : 'volcano' (la Salle des Enfers). Vide : le mur de pierre habituel. */
  backdrop: { type: String, default: '' },
  /** La phase du boss (0, 1, 2) : le décor volcanique s'embrase avec lui. */
  backdropPhase: { type: Number, default: 0 },
  /**
   * Combat à plusieurs (null en duel). La scène montre alors tous les combattants :
   *   phase     : 'mine' | 'allies' | 'enemies' | 'down'      detail : une phrase sur ce qu'on attend
   *   timer     : { seconds, urgent, whose } | null            le temps qui reste au joueur qui a la main
   *   order     : [{ key, name, icon, me, foes?, state, pet }]  l'ordre de jeu du tour, les ennemis en dernier ;
   *                 pet : { icon, state: 'play' | 'wait' | 'done' } | null — son compagnon, qui joue juste après lui
   *   petTurn   : c'est le tour d'un compagnon (aucun joueur n'a la main)
   *   fighters  : [{ pid, me, name, sprite, filter, hp, maxHp, turn, summon (voir SummonBadge),
   *                 state: 'play' | 'wait' | 'done' | 'late' | 'down' | 'idle', stateLabel,
   *                 flash: '' | 'hit' | 'heal', acting, popups: [{ id, label, kind }],
   *                 auras: états dessinés autour de lui (voir StatusAuras) }]              le héros d'abord
   *   foes      : [{ id, name, rank (numéro si plusieurs ont ce nom, sinon 0), sprite, filter, hp, maxHp, boss,
   *                 selected, flash, acting, popups, auras }]
   *   canRevive : le héros peut relever un allié à terre
   *   healPick  : le héros choisit l'allié que ses soins visent (druide, barde) en le touchant ;
   *               fighters[].healTarget : celui qu'il a choisi (lui-même par défaut)
   *               fighters[].taunting   : il provoque les ennemis (guerrier) — tous le visent
   * Rien n'y dit à l'avance qui les ennemis viseront.
   */
  group: { type: Object, default: null },
  /** Un autel assiégé : { seq, text, leader }. Chaque nouvelle vague (`seq`) s'annonce en grand, un instant. */
  siege: { type: Object, default: null },
  /**
   * L'animation de compétence à jouer : { id, name, from, to: [clés] } (voir fx/skillFx.js). Une clé
   * désigne un combattant de la scène par son attribut `data-fx` : 'player' / 'enemy' en duel,
   * 'member:<pid>' / 'foe:<id>' à plusieurs. Chaque nouvel `id` lance l'animation une fois.
   */
  fx: { type: Object, default: null },
  /** L'épreuve de réflexes à jouer dans la scène (voir StageTrial), ou null. `touch` : écran tactile. */
  trial: { type: Object, default: null },
  touch: { type: Boolean, default: false },
  /** (source) => style qui anime la planche de sprites ; (source, retourné) => style qui la cadre. */
  spriteStrip: { type: Function, default: () => ({}) },
  spriteFit: { type: Function, default: () => ({}) },
})

const emit = defineEmits(['tactic', 'attack', 'skill', 'end-turn', 'flee', 'use-item', 'item-seen', 'target', 'revive', 'heal-target', 'trial-answer'])

/** Druide, barde : on touche un allié debout pour que les soins aillent à lui (voir group.healPick). */
function pickHeal(fighter) {
  if (props.group?.healPick && fighter.state !== 'down') emit('heal-target', fighter.pid)
}

// Conserver la place du golem après une élimination, jusqu'au changement de vague.
const formation = computed((previous) => {
  const foes = props.group?.foes ?? []
  const sameWave = previous?.ice && foes.some(foe => previous.ids.has(foe.id))
  return {
    ids: new Set(foes.map(foe => foe.id)),
    ice: sameWave || foes.some(foe => foe.iceGolem),
    count: Math.min(6, Math.max(foes.length, sameWave ? previous.count : 0)),
  }
})

/*
 * À plusieurs, chaque changement de main s'annonce en grand au milieu de la scène, un instant :
 * « À toi de jouer », « Tour de Ana », « Tour des ennemis ». On sait toujours qui joue.
 */
const herald = ref(null)
let heraldTimer = null
let heraldSeq = 0
watch(
  () => (props.group && !props.outro ? `${props.group.phase}|${props.turnLabel}` : ''),
  (key, previous) => {
    if (!key || key === previous || !props.turnLabel) return
    heraldSeq += 1
    herald.value = { id: heraldSeq, text: props.turnLabel, tone: props.group.phase }
    clearTimeout(heraldTimer)
    // (le tour d'un compagnon est bref : son annonce s'efface avant son coup, que le fil du combat raconte)
    heraldTimer = setTimeout(() => {
      herald.value = null
    }, props.group.petTurn ? 700 : 1500)
  },
)
onBeforeUnmount(() => clearTimeout(heraldTimer))

/* Un autel assiégé : la vague qui surgit s'annonce de la même façon (et passe devant le changement de main). */
const waveCall = ref(null)
let waveTimer = null
watch(
  () => (props.live ? (props.siege?.seq ?? 0) : 0),
  (seq, previous) => {
    if (!seq || seq === previous) return
    waveCall.value = { id: seq, text: props.siege.text, leader: Boolean(props.siege.leader) }
    clearTimeout(waveTimer)
    waveTimer = setTimeout(() => {
      waveCall.value = null
    }, 1900)
  },
  { immediate: true },
)
onBeforeUnmount(() => clearTimeout(waveTimer))

/*
 * Les animations de compétences se dessinent sur un canevas posé sur toute la scène : il ne prend
 * aucune place et ne déplace rien. On retient la dernière boîte connue de chaque combattant, pour
 * qu'un coup fatal s'anime encore sur l'ennemi qui vient de quitter la scène.
 */
const fxCanvas = ref(null)
const lastBoxes = new Map()
let fxPlayer = null
const stillMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

function fxBox(key) {
  const canvas = fxCanvas.value
  const el = [...(root.value?.querySelectorAll('[data-fx]') ?? [])].find((node) => node.dataset.fx === key)
  if (el && canvas) {
    const rect = el.getBoundingClientRect()
    const stage = canvas.getBoundingClientRect()
    if (rect.width > 4 && rect.height > 4) {
      const box = { x: rect.left - stage.left, y: rect.top - stage.top, w: rect.width, h: rect.height }
      lastBoxes.set(key, box)
      return box
    }
  }
  return lastBoxes.get(key) ?? null
}

/** Avant que la scène change (un ennemi vaincu la quitte) : on note où chacun se tenait. */
function rememberBoxes() {
  for (const node of root.value?.querySelectorAll('[data-fx]') ?? []) fxBox(node.dataset.fx)
}

watch(
  () => (props.group ? [...props.group.fighters.map((fighter) => fighter.pid), ...props.group.foes.map((foe) => foe.id)].join('|') : ''),
  rememberBoxes,
  { flush: 'pre' },
)

function fallenPosition(target) {
  const box = lastBoxes.get(target)
  if (!box) return { display: 'none' }
  return { left: `${box.x + box.w / 2}px`, top: `${box.y + box.h * .3}px` }
}

watch(
  () => props.fx?.id ?? 0,
  (id) => {
    const fx = props.fx
    if (!id || !fx || stillMotion) return
    nextTick(() => {
      if (!fxCanvas.value) return
      const from = fxBox(fx.from)
      const to = (fx.to ?? []).map(fxBox).filter(Boolean)
      if (!from) return
      fxPlayer ??= createFxPlayer(fxCanvas.value)
      fxPlayer.play(fx.name, { from, to: to.length ? to : [from], dir: fx.from === 'enemy' || String(fx.from).startsWith('foe:') ? -1 : 1 })
    })
  },
)

onBeforeUnmount(() => fxPlayer?.clear())

const coarse = typeof matchMedia === 'function' && matchMedia('(hover: none)').matches
const root = ref(null)
const focusKey = ref('attack')
const bagOpen = ref(false)
const logOpen = ref(false)
/** L'épreuve en cours dans la scène : ses touches (à la place de la barre d'actions) lui parlent par là. */
const trialStage = ref(null)
const tacticPanel = ref(null)
const PAD_ROTATION = { up: 0, right: 90, down: 180, left: 270 }
const PAD_LABEL = { up: 'Haut', left: 'Gauche', right: 'Droite', down: 'Bas' }
watch(
  () => props.trial?.seq ?? null,
  (seq) => {
    // rien ne chevauche l'épreuve : le sac et le journal se referment
    if (seq === null) return
    bagOpen.value = false
    logOpen.value = false
  },
)

const actions = computed(() => [
  {
    key: 'attack',
    name: 'Attaque',
    description: 'Frappe avec ton arme.',
    icon: '/assets/Icons/sword.png',
    apCost: props.attack.apCost ?? 2,
    manaCost: 0,
    cooldown: 0,
    remaining: 0,
    ready: props.attack.ready,
    blocked: props.attack.blocked ?? '',
    hotkey: 'A',
  },
  ...props.skills.map((skill) => ({ ...skill, key: `skill:${skill.id}`, hotkey: String(skill.index) })),
  {
    key: 'flee',
    name: 'Fuir',
    description: `Tente de quitter le combat : ${props.flee.rate} % de chances.`,
    icon: GLYPHS.boot,
    apCost: props.flee.apCost ?? 2,
    manaCost: 0,
    cooldown: 0,
    remaining: 0,
    ready: props.canAct,
    blocked: '',
    hotkey: '',
    kind: 'flee',
  },
])

const mainActions = computed(() => actions.value.filter((action) => action.kind !== 'flee'))
const fleeAction = computed(() => actions.value.find((action) => action.kind === 'flee'))
const focused = computed(() => actions.value.find((action) => action.key === focusKey.value) ?? actions.value[0])

const filledGroups = computed(() => props.itemGroups.filter((group) => group.items.length))
const itemCount = computed(() => props.itemGroups.reduce((sum, group) => sum + group.items.reduce((n, item) => n + (item.quantity ?? 1), 0), 0))

function fire(action) {
  if (!action.ready) {
    playSfx('deny')
    return
  }
  if (action.key === 'attack') emit('attack')
  else if (action.key === 'flee') emit('flee')
  else emit('skill', action.id)
}

/** Souris / clavier / manette : lance. Doigt : choisit d'abord, lance au second appui. */
function press(action) {
  bagOpen.value = false
  if (coarse && focusKey.value !== action.key) {
    focusKey.value = action.key
    return
  }
  focusKey.value = action.key
  fire(action)
}

function look(action) {
  if (!coarse) focusKey.value = action.key
}

function toggleBag() {
  bagOpen.value = !bagOpen.value
  if (!bagOpen.value) return
  for (const group of props.itemGroups) for (const item of group.items) emit('item-seen', item.id)
  nextTick(() => root.value?.querySelector('.cb__use:not(:disabled)')?.focus({ preventScroll: true }))
}

function closeBag() {
  bagOpen.value = false
  nextTick(() => root.value?.querySelector('.cb__act--bag')?.focus({ preventScroll: true }))
}

function useItem(item) {
  if (!item?.usable) return
  emit('use-item', item.id)
  // le sac reste ouvert : on peut enchaîner plusieurs objets, c'est au joueur de le fermer.
  // Si la carte utilisée disparaît (dernier exemplaire), le focus passe au bouton suivant.
  nextTick(() => {
    if (bagOpen.value && !root.value?.querySelector('.cb__bag')?.contains(document.activeElement)) {
      root.value?.querySelector('.cb__use:not(:disabled), .cb__bag .rpg-modal__close')?.focus({ preventScroll: true })
    }
  })
}

/*
 * À la victoire ou à la défaite, la barre d'actions laisse place à une phrase : elle garde la hauteur
 * qu'elle avait, pour que la scène ne s'agrandisse pas d'un coup sous les yeux du joueur.
 */
const outroBarHeight = ref(0)
watch(
  () => props.live,
  (live) => {
    // ce guetteur passe avant le nouveau rendu : la barre d'actions est encore à l'écran
    if (!live) outroBarHeight.value = root.value?.querySelector('.cb__bar')?.getBoundingClientRect().height ?? 0
  },
)

// hors de son tour, on referme le sac
watch(
  () => props.canAct,
  (canAct) => {
    if (!canAct) bagOpen.value = false
  },
)

// sac vidé : plus rien à montrer
watch(itemCount, (count) => {
  if (count === 0) bagOpen.value = false
})
</script>

<template>
  <article ref="root" class="cb" :class="{ 'is-outro': Boolean(outro), 'is-waiting': !canAct, 'is-group': Boolean(group), 'is-trial': Boolean(trial) }" :data-actor="actor || 'player'">
    <section class="cb__stage" :class="[{ 'cb__stage--volcano': backdrop === 'volcano', 'is-trial': Boolean(trial) }, trial ? `is-trial-${trial.kind === 'arrows' ? 'arrows' : 'timing'}` : '']" :style="backdrop === 'volcano' ? null : sceneStyle">
      <!-- la Salle des Enfers : un ciel de cendres, des volcans, un sol de basalte fendu de lave -->
      <div v-if="backdrop === 'volcano'" class="cb__volcano" :data-phase="backdropPhase" aria-hidden="true">
        <i class="cb__volcano-plume"></i>
        <i class="cb__volcano-ridge"></i>
        <i class="cb__volcano-flows"></i>
        <i class="cb__volcano-burst"></i>
        <i class="cb__volcano-lava"></i>
        <i v-for="n in 8 + backdropPhase * 5" :key="n" class="cb__ember" :style="{ left: `${(n * 37) % 100}%`, animationDelay: `${(n * 0.43) % 4}s`, animationDuration: `${3.2 + ((n * 7) % 5) * 0.5}s` }"></i>
      </div>
      <div class="cb__plate cb__plate--player" :class="{ 'is-active': actor === 'player' }">
        <strong class="cb__name">
          {{ player.name }}
          <em v-if="group" class="cb__me">toi</em>
        </strong>
        <div class="cb__bars">
          <RpgBar kind="hp" :value="player.hp" :max="player.maxHp" show-value label="Points de vie" />
          <RpgBar kind="mana" :value="player.mana" :max="player.maxMana" show-value label="Mana" />
        </div>
        <div class="cb__status">
          <div
            class="cb__aps"
            data-tuto="player-ap"
            :class="{ 'is-tuto': highlight === 'player-ap', 'is-many': player.maxAp > 7 }"
            :style="{ '--ap-cols': Math.ceil(player.maxAp / 2) }"
            v-tip="`Points d’action : ${player.ap} / ${player.maxAp}`"
          >
            <i v-for="n in player.maxAp" :key="n" class="cb__ap" :class="{ 'is-on': n <= player.ap }"></i>
          </div>
          <div v-if="player.effects.length" class="cb__effects">
            <span v-for="pill in player.effects" :key="pill.id" class="cb__effect" :class="pill.cls">{{ pill.label }}<small v-if="pill.turns > 0">{{ pill.turns }}</small></span>
          </div>
        </div>
      </div>

      <div class="cb__turn">
        <span
          class="cb__turn-pill"
          :class="{ 'is-enemy': actor === 'enemy' || group?.phase === 'down', 'is-win': outro === 'victory', 'is-loss': outro === 'defeat', 'is-waiting': group?.phase === 'allies' }"
        >{{ turnLabel }}</span>
        <p v-if="warning" class="cb__warning"><img :src="GLYPHS.skull" alt="" />{{ warning }}</p>
        <p v-if="hint" class="cb__hint">{{ hint }}</p>
        <p v-if="group && !outro" class="cb__phase" :class="`is-${group.phase}`" role="status">
          <span v-if="group.detail">{{ group.detail }}</span>
          <b v-if="group.timer" class="cb__clock" :class="{ 'is-urgent': group.timer.urgent }" v-tip="group.timer.whose">
            <img :src="GLYPHS.hourglass" :alt="group.timer.whose" />{{ group.timer.seconds }} s
          </b>
        </p>
        <!-- l'ordre de jeu : un joueur à la fois, du plus rapide au plus lent, puis les ennemis -->
        <ol v-if="group?.order?.length > 1 && !outro" class="cb__order" aria-label="Ordre de jeu de ce tour">
          <li
            v-for="(entry, index) in group.order"
            :key="entry.key"
            class="cb__order-item"
            :class="[`is-${entry.state}`, { 'is-me': entry.me, 'is-foes': entry.foes }]"
            :aria-current="entry.state === 'play' ? 'step' : undefined"
          >
            <i v-if="index > 0" class="cb__order-sep" aria-hidden="true"></i>
            <span class="cb__order-coin"><img :src="trimmedIcon(entry.icon)" alt="" /></span>
            <!-- son compagnon joue juste après lui : une pastille accrochée à son médaillon -->
            <span v-if="entry.pet" class="cb__order-pet" :class="`is-${entry.pet.state}`"><img :src="entry.pet.icon" alt="" /></span>
            <span class="cb__order-name">{{ entry.name }}</span>
          </li>
        </ol>
      </div>

      <div class="cb__plate cb__plate--enemy" :class="{ 'is-active': actor === 'enemy', 'is-boss': enemy.boss }">
        <strong class="cb__name">
          <img v-if="enemy.boss" :src="GLYPHS.skull" alt="Boss" v-tip="'Boss'" />{{ enemy.name }}
          <em v-if="group" class="cb__me cb__me--foe">ta cible</em>
        </strong>
        <div class="cb__bars">
          <RpgBar kind="hp" :value="enemy.hp" :max="enemy.maxHp" show-value label="Points de vie ennemis" />
          <RpgBar v-if="enemy.hasMana" kind="mana" :value="enemy.mana" :max="enemy.maxMana" show-value label="Mana ennemi" />
        </div>
        <div class="cb__status">
          <div class="cb__aps" data-tuto="enemy-ap" :class="{ 'is-tuto': highlight === 'enemy-ap' }" v-tip="`Points d’action : ${enemy.ap} / ${enemy.maxAp}`">
            <i v-for="n in enemy.maxAp" :key="n" class="cb__ap cb__ap--enemy" :class="{ 'is-on': n <= enemy.ap }"></i>
          </div>
          <div v-if="enemy.effects.length" class="cb__effects">
            <span v-for="pill in enemy.effects" :key="pill.id" class="cb__effect" :class="pill.cls">{{ pill.label }}<small v-if="pill.turns > 0">{{ pill.turns }}</small></span>
          </div>
        </div>
      </div>

      <i class="cb__torch cb__torch--left" aria-hidden="true"></i>
      <i class="cb__torch cb__torch--right" aria-hidden="true"></i>

      <!-- duel : deux acteurs animés par le parent -->
      <div v-if="!group" class="cb__actors">
        <slot name="fx" />
        <button v-if="tactics?.decor && !trial && !bagOpen && !logOpen" type="button" class="cb__prop"
          :aria-label="tactics.decor.name" @click="tacticPanel?.open()">
          <TacticIcon :kind="tactics.decor.id" />
        </button>
        <div class="cb__side cb__side--player"><slot name="player" /></div>
        <div class="cb__side cb__side--enemy" :class="{ 'is-staggered': tactics?.open }"><slot name="enemy" /></div>
      </div>

      <!-- à plusieurs : tout le monde est dans la scène, le groupe à gauche, les ennemis à droite -->
      <div v-else class="ps" :data-ice="formation.ice ? formation.count : null" :class="`is-${group.phase}`">
        <div class="ps__side ps__side--allies" :data-count="Math.min(6, group.fighters.length)" role="group" aria-label="Ton groupe">
          <div
            v-for="fighter in group.fighters"
            :key="fighter.pid"
            class="ps__actor"
            :class="[
              `is-${fighter.state}`,
              { 'is-me': fighter.me, 'is-turn': fighter.turn, 'is-acting': fighter.acting, 'is-hit': fighter.flash === 'hit', 'is-healed': fighter.flash === 'heal', 'is-heal-target': fighter.healTarget, 'is-taunting': fighter.taunting, 'is-pickable': group.healPick && fighter.state !== 'down' },
            ]"
            :role="group.healPick && fighter.state !== 'down' ? 'button' : undefined"
            :tabindex="group.healPick && fighter.state !== 'down' ? 0 : undefined"
            :aria-pressed="group.healPick && fighter.state !== 'down' ? Boolean(fighter.healTarget) : undefined"
            :aria-label="group.healPick && fighter.state !== 'down' ? (fighter.healTarget ? `${fighter.name} : tes soins vont à ${fighter.me ? 'toi' : 'lui'}` : `Soigner ${fighter.me ? 'toi-même' : fighter.name}`) : undefined"
            v-tip="group.healPick && fighter.state !== 'down' ? (fighter.healTarget ? 'Tes soins vont ici' : 'Soigner cet allié') : ''"
            @click="pickHeal(fighter)"
            @keydown.enter.self.prevent="pickHeal(fighter)"
            @keydown.space.self.prevent="pickHeal(fighter)"
          >
            <img v-if="fighter.healTarget" class="ps__heal-mark" :src="GLYPHS.plus" alt="" />
            <span v-if="fighter.turn" class="ps__mark" aria-hidden="true"></span>
            <em v-if="fighter.me" class="ps__you">toi</em>
            <span class="ps__pops" aria-hidden="true">
              <b v-for="popup in fighter.popups" :key="popup.id" :class="[popup.kind, { 'is-critical': popup.critical }]">{{ popup.label }}</b>
            </span>
            <span class="ps__sprite-box" :data-fx="`member:${fighter.pid}`" :data-auras="(fighter.auras ?? []).join(' ')">
              <span class="ps__sprite" :style="spriteFit(fighter.sprite, false)">
                <img v-if="fighter.action" :key="'pose-' + fighter.poseKey" :src="fighter.action" class="ps__hero-action" alt="" />
                <img v-else :src="fighter.sprite" alt="" :style="spriteStrip(fighter.sprite)" />
              </span>
              <StatusAuras :kinds="fighter.auras ?? []" facing="right" />
              <SummonBadge v-if="fighter.summon && fighter.state !== 'down'" class="ps__pet" :summon="fighter.summon" />
            </span>
            <span class="ps__plate">
              <span class="ps__name"><img v-if="fighter.taunting" class="ps__taunt" :src="GLYPHS.taunt" alt="Provoque les ennemis" v-tip="'Provocation : les ennemis ne visent que lui'" /><b>{{ fighter.name }}</b></span>
              <span class="ps__hp" :aria-label="`${fighter.hp} points de vie sur ${fighter.maxHp}`">
                <i :style="{ width: `${Math.max(0, Math.min(100, (fighter.hp / Math.max(1, fighter.maxHp)) * 100))}%` }"></i>
                <b>{{ fighter.hp }}<span class="ps__hp-max"> / {{ fighter.maxHp }}</span></b>
              </span>
              <small v-if="fighter.stateLabel" class="ps__state">{{ fighter.stateLabel }}</small>
            </span>
            <button
              v-if="fighter.state === 'down' && !fighter.me && group.canRevive"
              type="button"
              class="ps__revive"
              :disabled="!canAct"
              v-tip="'Utiliser une pierre de résurrection (3 PA)'"
              @click.stop="emit('revive', fighter.pid)"
            >
              Relever
            </button>
          </div>
        </div>

        <div class="ps__side ps__side--foes" :data-count="formation.count" role="radiogroup" aria-label="Choisir l’ennemi à viser">
          <button
            v-for="foe in group.foes"
            :key="foe.id"
            type="button"
            role="radio"
            class="ps__actor ps__actor--foe"
            :class="{ 'is-staggered': foe.staggered, 'is-selected': foe.selected, 'is-boss': foe.boss, 'is-giant': foe.giant, 'is-charging': foe.charging, 'is-golem': foe.iceGolem, 'is-striking': foe.striking, 'is-large': foe.largeBoss, 'is-acting': foe.acting, 'is-hit': foe.flash === 'hit', 'is-healed': foe.flash === 'heal' }"
            :aria-checked="foe.selected"
            :aria-label="foe.selected ? `${foe.name}${foe.rank ? ` ${foe.rank}` : ''}, ta cible` : `Viser ${foe.name}${foe.rank ? ` ${foe.rank}` : ''}`"
            v-tip="foe.selected ? 'Ta cible' : 'Viser cet ennemi'"
            @click="emit('target', foe.id)"
          >
            <img v-if="foe.selected" class="ps__reticle" :src="GLYPHS.target" alt="" />
            <span class="ps__pops" aria-hidden="true">
              <b v-for="popup in foe.popups" :key="popup.id" :class="[popup.kind, { 'is-critical': popup.critical }]">{{ popup.label }}</b>
            </span>
            <span class="ps__sprite-box" :data-fx="`foe:${foe.id}`" :data-auras="(foe.auras ?? []).join(' ')">
              <span class="ps__sprite" :style="spriteFit(foe.framing || foe.sprite, true)">
                <img v-if="foe.action" :key="'pose-' + foe.poseKey" :style="foe.woundStyle" :src="woundedSprite(foe.action, foe.wounds)" alt="" class="ps__pose" :class="{ 'ps__pose--hit': foe.flash === 'hit' && !foe.acting }" />
                <img v-else :src="woundedSprite(foe.sprite, foe.wounds)" alt="" :style="[spriteStrip(foe.sprite), foe.woundStyle, foe.filter ? { filter: foe.filter } : null]" />
              </span>
              <StatusAuras :kinds="foe.auras ?? []" facing="left" />
            </span>
            <span class="ps__plate">
              <span class="ps__name">
                <img v-if="foe.boss" class="ps__boss" :src="GLYPHS.skull" alt="Boss" />
                <b v-if="foe.rank" class="ps__rank">{{ foe.rank }}</b>
                <b>{{ foe.name }}</b>
              </span>
              <span class="ps__hp">
                <i :style="{ width: `${Math.max(0, Math.min(100, (foe.hp / Math.max(1, foe.maxHp)) * 100))}%` }"></i>
                <b>{{ foe.hp }}<span class="ps__hp-max"> / {{ foe.maxHp }}</span></b>
              </span>
              <small v-if="foe.selected" class="ps__state">ta cible</small>
            </span>
          </button>
        </div>

        <!-- le changement de main, annoncé en grand un instant -->
        <Transition name="cb-herald">
          <p v-if="herald && !waveCall" :key="herald.id" class="cb__herald" :class="`is-${herald.tone}`" aria-hidden="true">{{ herald.text }}</p>
        </Transition>
      </div>

      <!-- un autel assiégé : la vague qui surgit, annoncée en grand un instant -->
      <Transition name="cb-herald">
        <p v-if="waveCall" :key="waveCall.id" class="cb__herald cb__herald--wave is-enemies" :class="{ 'is-leader': waveCall.leader }" role="status">{{ waveCall.text }}</p>
      </Transition>

      <!-- les animations de compétences, par-dessus toute la scène -->
      <canvas ref="fxCanvas" class="cb__fx" aria-hidden="true"></canvas>

      <!-- l'attaque annoncée d'un boss part : l'épreuve de réflexes se joue ici, dans la scène -->
      <StageTrial v-if="trial" ref="trialStage" :key="`trial-${trial.seq}`" :trial="trial" @answer="(value, seq) => emit('trial-answer', value, seq)" />

      <span v-for="popup in group?.fallen" :key="popup.id" class="ps__pops ps__pops--fallen" :style="fallenPosition(popup.target)" aria-hidden="true">
        <b :class="[popup.kind, { 'is-critical': popup.critical }]">{{ popup.label }}</b>
      </span>

      <CombatTactics ref="tacticPanel" v-if="tactics && !trial && !bagOpen && !logOpen" :model="tactics" :warning="!!warning"
        :ready="canAct && attack.ready" :can-act="canAct" :cost="attack.apCost" @choose="(id, choice) => emit('tactic', id, choice)" />
      <p v-if="warning" class="cb__signal" role="status">{{ warning }}</p>

      <button
        type="button"
        class="cb__log-btn"
        :class="{ 'is-active': logOpen }"
        :aria-pressed="logOpen"
        aria-label="Journal du combat"
        v-tip="'Journal du combat'"
        @click="logOpen = !logOpen"
      >
        <img :src="GLYPHS.scroll" alt="" />
      </button>
      <div v-if="logOpen" class="cb__log" @click="logOpen = false">
        <div class="cb__log-lines rpg-scroll">
          <p v-for="(entry, index) in log" :key="index" :class="entry.cls">{{ entry.text }}</p>
        </div>
      </div>
    </section>

    <section v-if="live" class="cb__bar" :class="{ 'is-trial': Boolean(trial) }">
      <!-- pendant une épreuve, la barre garde sa place : elle porte les touches de l'épreuve, sous le pouce -->
      <div v-if="trial" class="cb__pads" :class="`is-${trial.kind === 'arrows' ? 'arrows' : 'timing'}`" @contextmenu.prevent>
        <template v-if="trial.kind === 'arrows'">
          <button
            v-for="lane in ARROW_LANES"
            :key="lane"
            type="button"
            class="cb__pad"
            :class="{ 'is-pressed': trialStage?.down?.[lane] }"
            :aria-label="PAD_LABEL[lane]"
            data-sfx="none"
            tabindex="-1"
            @pointerdown.prevent="trialStage?.press(lane)"
          >
            <i class="cb__pad-arrow" :style="{ rotate: `${PAD_ROTATION[lane]}deg` }"></i>
          </button>
        </template>
        <button v-else type="button" class="cb__pad cb__pad--wide" aria-label="Esquiver" data-sfx="none" tabindex="-1" @pointerdown.prevent="trialStage?.strike()">
          <img :src="GLYPHS.boot" alt="" />
          <kbd v-if="!touch">Espace</kbd>
        </button>
      </div>
      <div class="cb__acts" data-tuto="actions" :class="{ 'is-tuto': highlight === 'actions' }" role="group" aria-label="Actions">
        <button
          v-for="action in mainActions"
          :key="action.key"
          type="button"
          class="cb__act"
          :class="{ 'is-ready': action.ready, 'is-focus': action.key === focusKey && !bagOpen }"
          :aria-disabled="!action.ready"
          :aria-label="`${action.name} — ${action.apCost} PA${action.manaCost ? `, ${action.manaCost} mana` : ''}`"
          data-sfx="none"
          @click="press(action)"
          @pointerenter="look(action)"
          @focus="look(action)"
        >
          <span class="rpg-node" :class="{ 'is-on': action.ready }">
            <img :src="trimmedIcon(action.icon)" alt="" />
            <b v-if="action.remaining > 0" class="cb__cd" v-tip="'Tours avant de pouvoir relancer'">{{ action.remaining }}</b>
          </span>
          <kbd v-if="action.hotkey" class="cb__key">{{ action.hotkey }}</kbd>
          <span class="cb__costs">
            <i class="cb__cost"><img :src="GLYPHS.ap" alt="" />{{ action.apCost }}</i>
            <i v-if="action.manaCost" class="cb__cost"><img :src="GLYPHS.mana" alt="" />{{ action.manaCost }}</i>
          </span>
        </button>
      </div>

      <div class="cb__tools">
        <button
          type="button"
          class="cb__act cb__act--tool cb__act--bag"
          :class="{ 'is-ready': canAct && itemCount > 0, 'is-focus': bagOpen }"
          :aria-disabled="!canAct || itemCount === 0"
          :aria-pressed="bagOpen"
          aria-label="Objets"
          v-tip="'Objets'"
          @click="canAct && itemCount > 0 ? toggleBag() : playSfx('deny')"
        >
          <span class="rpg-node" :class="{ 'is-on': canAct && itemCount > 0 }"><img :src="trimmedIcon('/assets/Icons/backpack.png')" alt="" /></span>
          <span class="cb__costs"><i class="cb__cost">×{{ itemCount }}</i></span>
        </button>
        <button
          type="button"
          class="cb__act cb__act--tool cb__act--flee"
          :class="{ 'is-ready': fleeAction.ready, 'is-focus': focusKey === 'flee' && !bagOpen }"
          :aria-disabled="!fleeAction.ready"
          :aria-label="`Fuir — ${flee.rate} % de chances`"
          data-sfx="none"
          @click="press(fleeAction)"
          @pointerenter="look(fleeAction)"
          @focus="look(fleeAction)"
        >
          <span class="rpg-node" :class="{ 'is-on': fleeAction.ready }"><img :src="GLYPHS.boot" alt="" /></span>
          <span class="cb__costs"><i class="cb__cost">{{ flee.rate }} %</i></span>
        </button>
        <span class="cb__end" data-tuto="endturn" :class="{ 'is-tuto': highlight === 'endturn', 'is-urgent': emphasizeEnd }">
          <RpgButton :variant="emphasizeEnd ? 'gold' : 'wood'" :icon="GLYPHS.hourglass" :disabled="!canAct" @click="emit('end-turn')">Fin du tour</RpgButton>
        </span>
      </div>

      <!-- sac : volet au-dessus de la barre, une carte par objet -->
      <div v-if="bagOpen" class="cb__bag" role="dialog" aria-label="Objets" @keydown.esc.stop="closeBag">
        <header class="cb__bag-head">
          <h3><img :src="trimmedIcon('/assets/Icons/backpack.png')" alt="" />Objets</h3>
          <span class="rpg-chip" v-tip="'Chaque objet coûte 2 points d’action'"><img :src="GLYPHS.ap" alt="" />2 par objet</span>
          <button type="button" class="rpg-modal__close" aria-label="Fermer le sac" @click="closeBag"></button>
        </header>
        <div class="cb__bag-list">
          <template v-for="group in filledGroups" :key="group.id">
            <h4 class="cb__bag-group"><img :src="trimmedIcon(group.icon)" alt="" />{{ group.label }}</h4>
            <article v-for="item in group.items" :key="item.id" class="cb__item" :class="{ 'is-off': !item.usable }">
              <ItemSlot as="div" :item="item" />
              <div class="cb__item-text">
                <strong :style="{ color: item.color }">{{ item.name }}</strong>
                <small>{{ item.effect }}</small>
                <small v-if="!item.usable && item.reason" class="cb__item-why">{{ item.reason }}</small>
              </div>
              <RpgButton class="cb__use" variant="gold" size="sm" :disabled="!item.usable" :aria-label="`Utiliser ${item.name}`" @click="useItem(item)">Utiliser</RpgButton>
            </article>
          </template>
        </div>
      </div>

      <div class="cb__info" aria-live="polite">
        <div class="cb__info-text">
          <strong>{{ focused.name }}</strong>
          <small>{{ focused.description }}</small>
        </div>
        <div class="cb__info-chips">
          <span class="rpg-chip" v-tip="'Points d’action'"><img :src="GLYPHS.ap" alt="" />{{ focused.apCost }}</span>
          <span v-if="focused.manaCost" class="rpg-chip" v-tip="'Mana'"><img :src="GLYPHS.mana" alt="" />{{ focused.manaCost }}</span>
          <span v-if="focused.cooldown" class="rpg-chip" v-tip="'Temps de recharge (tours)'"><img :src="GLYPHS.cooldown" alt="" />{{ focused.cooldown }}</span>
        </div>
        <span v-if="!focused.ready && focused.blocked" class="rpg-chip cb__blocked">{{ focused.blocked }}</span>
        <RpgButton v-if="coarse" class="cb__go" variant="gold" size="sm" :disabled="!focused.ready" @click="fire(focused)">Lancer</RpgButton>
      </div>
    </section>

    <section v-else class="cb__bar cb__bar--outro" :style="outroBarHeight ? { minHeight: `${outroBarHeight}px` } : null">
      <p>{{ outro === 'victory' ? 'Victoire ! Le butin arrive…' : 'Défaite… repli en cours.' }}</p>
    </section>
  </article>
</template>

<style>
/* ══════════ combat à plusieurs ══════════ */

/* « toi », « ta cible » : à côté des noms */
.cb__me {
  flex: none;
  padding: 0 6px;
  background: var(--gold);
  color: #3a1d08;
  font-size: 0.8rem;
  font-style: normal;
  font-weight: 800;
  line-height: 1.35;
  text-shadow: none;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.cb__me--foe {
  background: var(--danger);
  color: #fff;
}

/* la phase : ce qu'on attend, et le temps qu'il reste à celui qui joue */
.cb.cb .cb__phase {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 4px 10px;
  margin: 0;
  padding: 3px 10px;
  background: rgba(8, 5, 3, 0.78);
  box-shadow: 0 0 0 var(--px-ui) var(--wood-900);
  color: var(--text);
  font-size: 0.92rem;
  font-weight: 600;
  line-height: 1.25;
  text-align: center;
}

.cb.cb .cb__phase.is-mine {
  color: var(--gold-hi);
}

.cb.cb .cb__phase.is-enemies,
.cb.cb .cb__phase.is-down {
  color: #ffb9aa;
}

.cb__clock {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0 6px;
  background: var(--wood-800);
  color: var(--text);
  font-weight: 800;
  white-space: nowrap;
}

.cb__clock img {
  width: 14px;
  height: 14px;
  image-rendering: pixelated;
}

.cb__clock.is-urgent {
  background: var(--danger);
  color: #fff;
  animation: cb-warn 0.9s steps(2) infinite;
}

.cb.is-group .cb__turn {
  max-width: 440px;
}

.cb__turn-pill.is-waiting {
  background: var(--wood-700, #6b4526);
  box-shadow: 0 0 0 var(--px-ui) var(--wood-900), inset var(--px-ui) var(--px-ui) 0 #8a6138;
  color: var(--text);
}

/* ── le ruban de l'ordre de jeu : un médaillon par joueur, les ennemis en dernier ── */
.cb__order {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: center;
  gap: 2px 0;
  margin: 0;
  padding: 0;
  list-style: none;
}

.cb__order-item {
  --coin: 34px;
  /* la ligne garde la hauteur du médaillon de celui qui joue : le ruban ne bouge pas quand la main passe */
  --coin-max: 46px;
  position: relative;
  display: grid;
  grid-template-rows: var(--coin-max) auto;
  grid-template-columns: auto auto;
  grid-template-areas:
    'sep coin'
    '.   name';
  align-items: center;
  justify-items: center;
  color: var(--text-dim);
}

.cb__order-item:first-child {
  grid-template-columns: auto;
  grid-template-areas:
    'coin'
    'name';
}

.cb__order-coin {
  grid-area: coin;
  display: grid;
  place-items: center;
  width: var(--coin);
  height: var(--coin);
  background: var(--img-medallion) center / 100% 100% no-repeat;
  image-rendering: pixelated;
  transition: width 160ms steps(3), height 160ms steps(3);
}

.cb__order-coin img {
  width: 56%;
  height: 56%;
  object-fit: contain;
  image-rendering: pixelated;
}

.cb__order-name {
  grid-area: name;
  max-width: 76px;
  overflow: hidden;
  font-size: 0.8rem;
  font-weight: 700;
  line-height: 1.2;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cb__order-item.is-me .cb__order-name {
  color: var(--gold-hi);
}

/* celui qui a la main : médaillon d'or, plus grand, qui bat */
.cb__order-item.is-play {
  --coin: 46px;
  color: var(--text);
}

.cb__order-item.is-play .cb__order-coin {
  background-image: var(--img-medallion-gold);
  filter: drop-shadow(0 0 6px rgba(255, 200, 80, 0.85));
  animation: cb-coin 1.2s steps(4) infinite;
}

.cb__order-item.is-foes.is-play .cb__order-coin {
  filter: drop-shadow(0 0 6px rgba(240, 80, 60, 0.9)) hue-rotate(-28deg) saturate(1.5);
}

.cb__order-item.is-foes.is-play .cb__order-name {
  color: #ffb1a1;
}

/* ceux qui ont joué : médaillon de pierre, coché */
.cb__order-item.is-done .cb__order-coin,
.cb__order-item.is-down .cb__order-coin {
  background-image: var(--img-medallion-stone);
}

.cb__order-item.is-done .cb__order-coin img,
.cb__order-item.is-down .cb__order-coin img {
  filter: grayscale(1) brightness(0.6);
}

.cb__order-item.is-done .cb__order-coin::after {
  content: '';
  position: absolute;
  width: 14px;
  height: 14px;
  margin: 18px 0 0 22px;
  background: url('../theme/gen/gl-check.png') center / contain no-repeat;
  image-rendering: pixelated;
}

.cb__order-item.is-down .cb__order-name {
  text-decoration: line-through;
}

/*
 * Le compagnon d'un joueur joue son propre tour juste après lui : une pastille accrochée au coin de son
 * médaillon (elle ne prend aucune place dans le ruban). Elle s'allume et bat pendant ce tour.
 */
.cb__order-pet {
  grid-area: coin;
  /* (en haut à droite : la coche de « a joué » est en bas) */
  align-self: start;
  justify-self: end;
  z-index: 1;
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  margin: 0 -7px 0 0;
  border: 1px solid #1a0d07;
  border-radius: 50%;
  background: #3a2716;
  box-shadow: 0 1px 0 rgba(0, 0, 0, 0.6);
}

.cb__order-pet img {
  width: 82%;
  height: 82%;
  object-fit: contain;
  image-rendering: pixelated;
}

.cb__order-pet.is-play {
  border-color: var(--gold-hi);
  background: #6b4310;
  box-shadow: 0 0 0 1px #1a0d07, 0 0 8px 2px rgba(255, 200, 80, 0.9);
  animation: cb-coin 1.2s steps(4) infinite;
}

.cb__order-pet.is-done img {
  filter: grayscale(1) brightness(0.6);
}

@media (max-width: 760px), (max-height: 520px) {
  .cb__order-pet {
    width: 18px;
    height: 18px;
    margin: -2px -8px 0 0;
  }
}

/* une flèche dessinée entre deux médaillons */
.cb__order-sep {
  grid-area: sep;
  width: 12px;
  height: 8px;
  margin: 0 4px;
  background: var(--text-dim);
  clip-path: polygon(0 35%, 55% 35%, 55% 0, 100% 50%, 55% 100%, 55% 65%, 0 65%);
}

/* ── la scène : le groupe à gauche, les ennemis à droite ── */
.ps {
  grid-area: actors;
  position: relative;
  display: flex;
  align-items: stretch;
  gap: calc(var(--px-ui) * 8);
  min-width: 0;
  min-height: 0;
}

.ps__side {
  /*
   * Côté d'un combattant : ce que laissent la largeur de son camp (`--ps-cols` de front) et la hauteur
   * de la scène (`--ps-rows` rangs, chacun avec sa plaque de `--ps-plate`). Personne ne dépasse.
   */
  --ps-cols: 2;
  --ps-rows: 1;
  --ps-plate: 76px;
  --ps-max: 168px;
  /* chaque camp prend la largeur que demande son rang de front, et sert de repère à ses combattants */
  flex: var(--ps-cols) 1 0;
  container-type: size;
  display: flex;
  /* les rangs s'empilent du bas vers le haut : le premier rang a les pieds au sol, les autres derrière */
  flex-wrap: wrap-reverse;
  align-content: flex-start;
  align-items: flex-start;
  justify-content: center;
  gap: 2px 6px;
  min-width: 0;
  min-height: 0;
}

.ps__side[data-count='1'] {
  --ps-cols: 1;
  --ps-max: 190px;
}

.ps__side[data-count='3'] {
  --ps-cols: 3;
}

.ps__side[data-count='4'] {
  --ps-cols: 4;
}

.ps__side[data-count='5'] {
  --ps-cols: 5;
}

.ps__side[data-count='6'] {
  --ps-cols: 6;
}

/* le héros de l'écran est le plus proche du centre de la scène */
.ps__side--allies {
  flex-direction: row-reverse;
}

.ps .ps__actor {
  /* calculé ici, chez le combattant : une règle peut changer la hauteur de sa plaque selon la place */
  --ps-col: min(calc((100cqw - (var(--ps-cols) - 1) * 6px) / var(--ps-cols)), var(--ps-max));
  --ps-actor: max(32px, min(calc((100cqh - var(--ps-rows) * var(--ps-plate)) / var(--ps-rows)), var(--ps-col)));
  position: relative;
  display: grid;
  justify-items: center;
  width: var(--ps-col);
  min-width: 0;
  min-height: 0;
  margin: 0;
  border: 0;
  border-radius: 0;
  padding: 0;
  background: none;
  box-shadow: none;
  color: var(--text);
  font: 600 0.82rem/1.15 var(--font-ui);
  text-align: center;
}

.ps button.ps__actor {
  cursor: pointer;
}

.ps button.ps__actor:hover {
  background: none;
  filter: none;
}

.ps .ps__actor:focus-visible {
  outline: 2px solid var(--gold-hi);
  outline-offset: 2px;
}

.ps__sprite-box {
  position: relative;
  display: block;
  width: var(--ps-actor);
  max-width: 100%;
  aspect-ratio: 1;
  transition: transform 200ms steps(4);
}

/* un géant (Cerbère) dépasse tout le monde : il grandit par le haut, les pieds au même endroit */
.ps__actor--foe.is-giant .ps__sprite-box {
  scale: var(--ps-giant, 1.16);
  transform-origin: 50% 100%;
}

/* La plaque reste lisible même pendant le bond de Cerbère. */
.cb.is-group .cb__plate--enemy {
  position: relative;
  z-index: 1;
}

/* l'ombre au sol ; elle devient un halo sous celui dont c'est le tour */
.ps__sprite-box::before {
  content: '';
  position: absolute;
  right: 12%;
  bottom: 1%;
  left: 12%;
  height: 13%;
  border-radius: 50%;
  background: radial-gradient(ellipse at center, rgba(0, 0, 0, 0.62), transparent 70%);
}

.ps__sprite {
  position: relative;
  display: block;
  width: 100%;
  height: 100%;
  overflow: hidden;
  image-rendering: pixelated;
  filter: drop-shadow(0 6px 6px rgba(0, 0, 0, 0.5));
}

.ps__sprite img {
  display: block;
  max-width: none;
  height: 100%;
  image-rendering: pixelated;
}

/* la plaque sous chaque combattant : nom, vie, état */
.ps__plate {
  display: grid;
  gap: 1px;
  width: 100%;
  box-sizing: border-box;
  padding: 2px 4px 3px;
  background: rgba(10, 6, 3, 0.8);
  box-shadow: inset 0 0 0 1px rgba(240, 198, 123, 0.28);
}

/* le nom : deux lignes au plus sur grand écran, une seule (coupée) quand la place manque */
.ps__name {
  display: block;
  min-width: 0;
  max-height: 2.35em;
  overflow: hidden;
  line-height: 1.15;
  text-wrap: balance;
}

.ps__name > b {
  font-weight: 700;
}

.ps__boss {
  width: 12px;
  height: 12px;
  margin-right: 3px;
  vertical-align: -1px;
  image-rendering: pixelated;
}

/* le numéro d'un ennemi quand plusieurs portent le même nom */
.ps__name > .ps__rank {
  display: inline-block;
  min-width: 1.2em;
  margin-right: 4px;
  padding: 0 3px;
  background: var(--wood-900);
  box-shadow: 0 0 0 1px currentColor;
  font-size: 0.8rem;
  line-height: 1.2;
}

.ps__hp {
  position: relative;
  display: block;
  height: 15px;
  background: #2a0f0c;
  box-shadow: 0 0 0 1px #000;
}

.ps__hp i {
  position: absolute;
  inset: 0 auto 0 0;
  background: linear-gradient(#ff6e5a, #c42a1e);
  transition: width 220ms steps(4);
}

.ps__hp b {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  color: #fff;
  white-space: nowrap;
  font-size: 0.8rem;
  font-weight: 700;
  line-height: 1;
  text-shadow: 0 1px 0 #000, 0 0 3px #000;
}

.ps__hp-max {
  white-space: pre;
}

.ps__state {
  color: var(--text-dim);
  font-size: 0.8rem;
  font-weight: 700;
  line-height: 1.2;
}

/* le mien */
.ps__actor.is-me .ps__plate {
  box-shadow: inset 0 0 0 2px var(--gold);
}

.ps__actor.is-me .ps__name > b {
  color: var(--gold-hi);
}

/* celui dont c'est le tour : un pas en avant, un halo d'or sous les pieds, une flèche au-dessus */
.ps__actor.is-turn .ps__sprite-box {
  transform: translateX(10%) scale(1.08);
}

.ps__actor.is-turn .ps__sprite-box::before {
  right: 4%;
  left: 4%;
  height: 18%;
  background: radial-gradient(ellipse at center, rgba(255, 205, 90, 0.85), rgba(255, 170, 60, 0.3) 55%, transparent 72%);
  animation: ps-halo 1.1s steps(4) infinite;
}

.ps__actor.is-turn .ps__plate {
  background: rgba(60, 38, 8, 0.9);
  box-shadow: inset 0 0 0 2px var(--gold-hi), 0 0 10px rgba(255, 200, 80, 0.55);
}

.ps__actor.is-turn .ps__state {
  color: var(--gold-hi);
}

/*
 * C'est à moi de jouer : un cadre vert autour de mon personnage dans la scène, et autour de ma plaque
 * en haut à gauche. Il part dès que la main passe.
 */
.ps__actor.is-me.is-turn {
  outline: 2px solid var(--turn-green);
  outline-offset: 2px;
  box-shadow: 0 0 12px 2px rgba(98, 214, 106, 0.45);
}

.ps__actor.is-me.is-turn .ps__plate {
  background: rgba(14, 48, 18, 0.92);
  box-shadow: inset 0 0 0 2px var(--turn-green);
}

.ps__actor.is-me.is-turn .ps__state {
  color: var(--turn-green);
}

.cb:not(.is-waiting):not(.is-outro) .cb__plate--player,
.cb[data-actor='player']:not(.is-waiting):not(.is-outro) .cb__plate--player.is-active {
  box-shadow: 0 0 0 var(--px-ui) var(--turn-green), 0 0 16px rgba(98, 214, 106, 0.5);
}

/* « toi » : une étiquette d'or au-dessus de son propre personnage */
.ps__you {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 2;
  padding: 0 5px;
  background: var(--gold);
  box-shadow: 0 0 0 1px var(--wood-900);
  color: #3a1d08;
  font-size: 0.8rem;
  font-style: normal;
  font-weight: 800;
  line-height: 1.25;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.ps__mark {
  position: absolute;
  top: -6px;
  left: 50%;
  z-index: 2;
  width: 16px;
  height: 12px;
  margin-left: -8px;
  background: var(--gold-hi);
  clip-path: polygon(0 0, 100% 0, 50% 100%);
  filter: drop-shadow(0 2px 0 #000);
  animation: ps-mark 0.8s steps(4) infinite;
}

.ps__actor.is-done .ps__state {
  color: #a6e3a1;
}

.ps__actor.is-done .ps__state::before {
  content: '✓ ';
}

.ps__actor.is-late .ps__state {
  color: #9fd0ff;
}

/* à terre : couché, éteint */
.ps__actor.is-down .ps__sprite-box {
  transform: rotate(-82deg) translate(-18%, 8%) scale(0.86);
}

.ps__actor.is-down .ps__sprite {
  filter: grayscale(1) brightness(0.55);
}

.ps__actor.is-down .ps__plate {
  box-shadow: inset 0 0 0 1px var(--danger);
}

.ps__actor.is-down .ps__state {
  color: #ff9d8a;
}

/* « Relever » se pose sur le corps de l'allié à terre : il ne prend pas de hauteur à la scène */
.ps .ps__revive {
  position: absolute;
  top: calc(var(--ps-actor) - 36px);
  right: 0;
  left: 0;
  z-index: 3;
  width: 100%;
  min-height: 34px;
  border: 0;
  border-radius: 0;
  padding: 0 4px;
  background: var(--gold);
  box-shadow: none;
  color: #2f1b0e;
  font: 700 0.85rem/1 var(--font-ui);
  cursor: pointer;
}

.ps .ps__revive:disabled {
  opacity: 0.5;
  cursor: default;
}

/* un ennemi : nom rouge ; celui que je vise porte une cible et un cadre d'or */
.ps__actor--foe .ps__name > b {
  color: #ffc2b4;
}

.ps__actor--foe.is-selected .ps__plate {
  background: rgba(60, 38, 8, 0.9);
  box-shadow: inset 0 0 0 2px var(--gold-hi);
}

.ps__actor--foe.is-selected .ps__state {
  color: var(--gold-hi);
}

.ps__actor--foe.is-selected .ps__sprite-box::before {
  background: radial-gradient(ellipse at center, rgba(255, 205, 90, 0.5), transparent 70%);
}

/* druide, barde : l'allié que leurs soins visent — une croix verte, un liseré fin autour de sa plaque */
.ps__actor.is-pickable {
  cursor: pointer;
}

.ps__heal-mark {
  position: absolute;
  top: 2%;
  right: 4%;
  z-index: 2;
  width: 22%;
  max-width: 28px;
  aspect-ratio: 1;
  image-rendering: pixelated;
  filter: drop-shadow(0 0 3px #000);
  animation: ps-mark 1s steps(4) infinite;
}

.ps__actor.is-heal-target .ps__plate {
  box-shadow: inset 0 0 0 2px var(--turn-green);
}

/* le guerrier qui provoque : un bouclier rouge devant son nom, un liseré rouge autour de sa plaque */
.ps__taunt {
  width: 16px;
  height: 16px;
  margin-right: 3px;
  vertical-align: -3px;
  image-rendering: pixelated;
}

.ps__actor.is-taunting .ps__plate {
  outline: 2px solid #e0492f;
  outline-offset: -2px;
}

.ps__reticle {
  position: absolute;
  top: 2%;
  right: 4%;
  z-index: 2;
  width: 24%;
  max-width: 30px;
  aspect-ratio: 1;
  image-rendering: pixelated;
  filter: drop-shadow(0 0 3px #000);
  animation: ps-mark 1s steps(4) infinite;
}

/* celui qui agit s'élance ; celui qui encaisse tremble et rougit ; celui qui récupère verdit */
.ps__actor.is-acting .ps__sprite-box {
  animation: ps-lunge 520ms cubic-bezier(0.16, 0.68, 0.4, 1) 1;
}

.ps__actor--foe.is-acting .ps__sprite-box {
  animation-name: ps-lunge-foe;
}

.ps__actor--foe.is-acting .ps__sprite-box::before {
  background: radial-gradient(ellipse at center, rgba(240, 80, 60, 0.85), transparent 70%);
}

.ps__actor.is-hit .ps__sprite-box {
  animation: ps-hit 420ms steps(6) 1;
}

.ps__actor.is-hit .ps__sprite {
  filter: drop-shadow(0 0 0 #000) brightness(1.5) sepia(1) saturate(6) hue-rotate(-38deg);
}

.ps__actor.is-healed .ps__sprite {
  filter: brightness(1.35) drop-shadow(0 0 8px #7dff9a);
}

/* les chiffres sautent au-dessus du bon combattant */
.ps__pops {
  position: absolute;
  top: 29%;
  right: 0;
  left: 0;
  z-index: 3;
  display: grid;
  justify-items: center;
  pointer-events: none;
}

.ps__pops--fallen { right: auto; translate: -50% 0; z-index: 6; }
.ps__side--allies .ps__pops { translate: 29% 0; }
.ps__side--foes .ps__pops { translate: -29% 0; }

.ps__pops b {
  font-size: 1.5rem;
  font-weight: 800;
  line-height: 1;
  text-shadow: 0 2px 0 #000, 0 0 6px #000;
  animation: ps-pop 1050ms ease-out forwards;
}

.ps__pops .damage { color: #fff7dd; }
.ps__pops .is-critical {
  color: #ff4436;
  scale: 1.2;
}

.ps__pops .heal {
  color: #9bf0b0;
}

/* ── l'annonce du changement de main, en grand, un instant ── */
.cb.cb .cb__herald {
  position: absolute;
  /* au-dessus des têtes : l'annonce ne cache pas ceux qui se battent */
  top: 18%;
  left: 50%;
  z-index: 4;
  margin: 0;
  border: solid transparent;
  border-width: calc(var(--px-ui) * 5) calc(var(--px-ui) * 12);
  border-image: var(--img-btn-wood) 5 fill / calc(var(--px-ui) * 5) / 0 stretch;
  padding: 0 calc(var(--px-ui) * 4) calc(var(--px-ui) * 2);
  color: var(--text);
  font: 700 1.9rem/1.15 var(--font-heading);
  text-shadow: var(--shadow-text);
  white-space: nowrap;
  /* (un nom très long ne sort pas de la scène) */
  max-width: 96%;
  overflow: hidden;
  text-overflow: ellipsis;
  transform: translate(-50%, -50%);
  filter: drop-shadow(0 8px 0 rgba(0, 0, 0, 0.45));
  pointer-events: none;
}

.cb.cb .cb__herald.is-mine {
  border-image-source: var(--img-btn-gold, var(--img-btn-wood));
  color: #3a1d08;
  text-shadow: none;
}

.cb.cb .cb__herald.is-enemies,
.cb.cb .cb__herald.is-down {
  color: #ffb1a1;
}

.cb.cb .cb__herald--wave {
  z-index: 5;
}

.cb.cb .cb__herald--wave.is-leader {
  color: #ffd27a;
}

.cb-herald-enter-active {
  animation: cb-herald-in 260ms steps(5) 1;
}

.cb-herald-leave-active {
  animation: cb-herald-in 220ms steps(4) 1 reverse;
}

@keyframes cb-coin {
  50% { transform: translateY(-2px); }
}

@keyframes ps-halo {
  50% { opacity: 0.65; }
}

@keyframes ps-mark {
  50% { transform: translateY(-4px); }
}

@keyframes ps-lunge {
  0%, 100% { transform: translateX(0); }
  45% { transform: translateX(38%) scale(1.08); }
}

@keyframes ps-lunge-foe {
  0%, 100% { transform: translateX(0); }
  45% { transform: translateX(-38%) scale(1.08); }
}

@keyframes ps-hit {
  0%, 100% { transform: translateX(0); }
  20% { transform: translateX(-7%); }
  40% { transform: translateX(7%); }
  60% { transform: translateX(-5%); }
  80% { transform: translateX(4%); }
}

@keyframes ps-pop {
  0% { opacity: 0; transform: translateY(8px) scale(0.8); }
  15% { opacity: 1; transform: translateY(0) scale(1.2); }
  70% { opacity: 1; transform: translateY(-14px) scale(1); }
  100% { opacity: 0; transform: translateY(-24px) scale(1); }
}

@keyframes cb-herald-in {
  from { opacity: 0; transform: translate(-50%, -50%) scale(0.7); }
  to { opacity: 1; transform: translate(-50%, -50%) scale(1); }
}

/* téléphone en portrait : la plaque de l'ennemi visé reste courte, la scène garde la place */
@media (max-width: 760px) {
  .cb.is-group .cb__plate--enemy .cb__aps,
  .cb.is-group .cb__plate--enemy .rpg-bar--mana,
  .cb.is-group .cb__me--foe {
    display: none;
  }

  .cb.cb .cb__phase {
    font-size: 0.86rem;
  }

  .cb.cb .cb__herald {
    font-size: 1.5rem;
  }

  .cb__order-item {
    --coin: 30px;
    --coin-max: 40px;
  }

  .cb__order-item.is-play {
    --coin: 40px;
  }

  .cb__order-name {
    max-width: 58px;
  }

  .ps {
    gap: calc(var(--px-ui) * 3);
  }

  /* deux de front ; à trois et plus, un second rang derrière */
  .ps__side {
    --ps-plate: 56px;
    --ps-max: 120px;
    gap: 2px 4px;
  }

  .ps__side[data-count='1'] {
    --ps-max: 150px;
  }

  .ps__side[data-count='3'],
  .ps__side[data-count='4'] {
    --ps-cols: 2;
    --ps-rows: 2;
  }

  .ps__side[data-count='5'],
  .ps__side[data-count='6'] {
    --ps-cols: 3;
    --ps-rows: 2;
  }

  /* à trois et plus les plaques sont étroites : la vie s'écrit sans son maximum (la barre le montre) */
  .ps__side[data-count='3'] .ps__hp-max,
  .ps__side[data-count='4'] .ps__hp-max,
  .ps__side[data-count='5'] .ps__hp-max,
  .ps__side[data-count='6'] .ps__hp-max {
    display: none;
  }

  .ps .ps__actor {
    font-size: 0.8rem;
  }

  /* un ou deux par camp : le nom garde ses deux lignes ; au-delà il tient sur une seule, coupée */
  .ps__side[data-count='1'],
  .ps__side[data-count='2'] {
    --ps-plate: 72px;
  }

  .ps__side[data-count='3'] .ps__name,
  .ps__side[data-count='4'] .ps__name,
  .ps__side[data-count='5'] .ps__name,
  .ps__side[data-count='6'] .ps__name {
    max-height: none;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ps__pops b {
    font-size: 1.25rem;
  }
}

/* téléphone en paysage : la scène n'a qu'une demi-largeur et peu de hauteur — tout se resserre */
@media (max-height: 520px) and (min-width: 600px) {
  .cb.is-group .cb__plate--enemy .cb__aps,
  .cb.is-group .cb__plate--enemy .rpg-bar--mana,
  .cb.is-group .cb__me--foe,
  .cb.is-group .cb__phase > span,
  .cb.is-group .cb__order-name {
    display: none;
  }

  /* la pastille du tour, le minuteur et le ruban sur la même ligne */
  .cb.is-group .cb__turn {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 2px 8px;
  }

  .cb.cb.is-group .cb__phase {
    padding: 0;
    background: none;
    box-shadow: none;
  }

  .cb.is-group .cb__order-item {
    --coin: 24px;
    --coin-max: 30px;
  }

  .cb.is-group .cb__order-item.is-play {
    --coin: 30px;
  }

  .cb.cb.is-group .cb__herald {
    font-size: 1.3rem;
  }

  /* un seul rang : la hauteur manque, pas la largeur */
  .ps__side {
    --ps-plate: 36px;
    --ps-max: 92px;
    gap: 2px 3px;
  }

  .ps .ps__actor {
    font-size: 0.8rem;
  }

  .ps__side[data-count='3'] .ps__hp-max,
  .ps__side[data-count='4'] .ps__hp-max,
  .ps__side[data-count='5'] .ps__hp-max,
  .ps__side[data-count='6'] .ps__hp-max {
    display: none;
  }

  .ps__name {
    max-height: none;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ps__state {
    display: none;
  }

  .ps__hp {
    height: 14px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .cb__clock.is-urgent,
  .cb__order-item.is-play .cb__order-coin,
  .ps__mark,
  .ps__reticle,
  .ps__actor.is-turn .ps__sprite-box::before,
  .ps__actor.is-acting .ps__sprite-box,
  .ps__actor.is-hit .ps__sprite-box,
  .cb-herald-enter-active,
  .cb-herald-leave-active {
    animation: none;
  }
}

.cb {
  --cb-node: 64px;
  /* le vert de « c'est à toi » */
  --turn-green: #62d66a;
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  gap: calc(var(--px-ui) * 4);
  box-sizing: border-box;
  width: min(1180px, calc(100vw - 16px));
  height: min(780px, calc(100dvh - 16px));
  border: calc(var(--px) * 8) solid transparent;
  border-image: var(--img-panel-ornate) 12 fill / calc(var(--px) * 12) / 0 repeat;
  padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 3);
  color: var(--text);
  font-family: var(--font-ui);
  text-align: left;
}

/* ── scène ── */
.cb__stage {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr) auto;
  grid-template-areas:
    'player turn enemy'
    'actors actors actors'
    'say say say';
  gap: calc(var(--px-ui) * 4);
  min-height: 0;
  overflow: hidden;
  padding: calc(var(--px-ui) * 5);
  background-color: #0a0d10;
  background-position: center;
  background-size: cover;
  box-shadow: inset 0 0 0 var(--px-ui) var(--wood-900), inset 0 0 60px rgba(0, 0, 0, 0.7);
  isolation: isolate;
  --cb-floor: 60%;
}

/* ── décor volcanique (Salle des Enfers) : il s'embrase avec les phases du boss ── */
.cb__stage--volcano {
  background-color: #120505;
}

.cb__stage--volcano::before {
  display: none;
}

.cb__stage--volcano .cb__torch {
  display: none;
}

.cb__volcano {
  /* phase 1 : le volcan dort. `--heat` règle les lueurs, `--river` le lac de lave au pied des volcans. */
  --heat: 0.45;
  --river: 0;
  position: absolute;
  inset: 0;
  z-index: -2;
  overflow: hidden;
  pointer-events: none;
  /* le ciel de cendres, puis le sol de basalte sous la ligne d'horizon */
  background:
    linear-gradient(180deg, transparent 0 var(--cb-floor), #24100b var(--cb-floor), #150806 calc(var(--cb-floor) + 22%), #0b0403 100%),
    linear-gradient(180deg, #070203 0%, #1a0606 34%, #40110a 50%, #7c2d0f var(--cb-floor));
}

/* phases 2 et 3 : un ciel et un sol plus ardents viennent recouvrir les précédents, en fondu */
.cb__volcano::before,
.cb__volcano::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 0;
  opacity: 0;
  transition: opacity 1.4s ease;
}

.cb__volcano::before {
  background:
    linear-gradient(180deg, transparent 0 var(--cb-floor), #4a1a0c var(--cb-floor), #29100a calc(var(--cb-floor) + 22%), #130605 100%),
    linear-gradient(180deg, #190405 0%, #650f09 30%, #b9300e 48%, #ec701c var(--cb-floor));
}

.cb__volcano::after {
  background:
    linear-gradient(180deg, transparent 0 var(--cb-floor), #7c2b0c var(--cb-floor), #3f1608 calc(var(--cb-floor) + 22%), #1c0905 100%),
    linear-gradient(180deg, #450906 0%, #ad250a 26%, #ee6614 44%, #ffc64a var(--cb-floor));
}

.cb__volcano[data-phase='1'] {
  --heat: 0.8;
  --river: 0.3;
}

.cb__volcano[data-phase='2'] {
  --heat: 1.15;
  --river: 1;
}

.cb__volcano[data-phase='1']::before,
.cb__volcano[data-phase='2']::before,
.cb__volcano[data-phase='2']::after {
  opacity: 1;
}

/* la lueur du cratère, et son panache */
.cb__volcano-plume {
  position: absolute;
  left: 50%;
  top: 0;
  z-index: 1;
  width: 70%;
  height: var(--cb-floor);
  transform: translateX(-50%);
  background:
    radial-gradient(ellipse 34% 60% at 50% 100%, rgba(255, 170, 60, calc(0.7 * var(--heat))), transparent 70%),
    radial-gradient(ellipse 60% 90% at 50% 100%, rgba(210, 56, 16, calc(0.5 * var(--heat))), transparent 72%);
  animation: cb-volcano-breathe 3.4s ease-in-out infinite;
}

/* les volcans : une crête noire en gros pixels, posée sur l'horizon */
.cb__volcano-ridge {
  position: absolute;
  left: 0;
  right: 0;
  top: calc(var(--cb-floor) - 34%);
  z-index: 2;
  height: 34%;
  background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 160 40' preserveAspectRatio='none' shape-rendering='crispEdges'%3E%3Cpath fill='%23160706' d='M0 40V30h6v-4h6v-4h6v-4h4v-4h6v4h4v4h6v4h6v4h8v-6h6v-6h6v-6h6v-6h4V6h4V2h4v4h2v-4h4v4h4v6h4v6h6v6h6v6h6v6h8v-6h6v-4h6v-4h4v-4h6v4h4v4h6v4h6v4h10v6z'/%3E%3Cpath fill='%23ff8a2e' d='M70 6h4v4h-4zM76 4h2v6h-2z'/%3E%3Cpath fill='%23d9482a' d='M72 10h4v6h-2v6h-2zM20 14h2v4h-2zM128 18h2v4h-2z'/%3E%3C/svg%3E") center bottom / 100% 100% no-repeat;
  image-rendering: pixelated;
}

/* phase 2 : la lave déborde du cratère et dévale le grand volcan */
.cb__volcano-flows {
  position: absolute;
  left: 0;
  right: 0;
  top: calc(var(--cb-floor) - 34%);
  z-index: 3;
  height: 34%;
  background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 160 40' preserveAspectRatio='none' shape-rendering='crispEdges'%3E%3Cpath fill='%23e2501e' d='M74 6h4v6h-4zM70 12h4v6h-4zM66 18h4v6h-4zM62 24h4v6h-4zM58 30h4v10h-4zM86 6h4v6h-4zM90 12h4v6h-4zM94 18h4v6h-4zM98 24h4v6h-4zM102 30h4v10h-4zM80 8h4v10h-4zM82 18h4v8h-4zM80 26h4v14h-4z'/%3E%3Cpath fill='%23ffc24a' d='M75 6h2v6h-2zM71 12h2v6h-2zM67 18h2v6h-2zM63 24h2v6h-2zM59 30h2v10h-2zM87 6h2v6h-2zM91 12h2v6h-2zM95 18h2v6h-2zM99 24h2v6h-2zM103 30h2v10h-2zM81 8h2v10h-2zM83 18h2v8h-2zM81 26h2v14h-2z'/%3E%3C/svg%3E") center bottom / 100% 100% no-repeat;
  image-rendering: pixelated;
  opacity: 0;
  transition: opacity 1.4s ease;
}

/* phase 3 : l'éruption — une gerbe au-dessus du cratère, et les deux petits volcans qui s'y mettent */
.cb__volcano-burst {
  position: absolute;
  left: 0;
  right: 0;
  top: calc(var(--cb-floor) - 56.1%);
  z-index: 3;
  height: 56.1%;
  background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 160 66' preserveAspectRatio='none' shape-rendering='crispEdges'%3E%3Cpath fill='%23d9482a' d='M78 12h10v16h-10zM74 14h2v4h-2zM68 20h2v4h-2zM92 12h2v4h-2zM98 18h2v4h-2zM64 28h2v2h-2zM102 26h2v2h-2zM24 40h2v6h-2zM22 46h2v6h-2zM20 52h2v8h-2zM140 44h2v6h-2zM142 50h2v6h-2zM144 56h2v8h-2z'/%3E%3Cpath fill='%23ff8a2e' d='M80 8h6v20h-6zM76 6h2v4h-2zM88 4h2v4h-2zM70 12h2v2h-2zM96 10h2v2h-2z'/%3E%3Cpath fill='%23ffd257' d='M82 4h2v24h-2zM79 1h2v2h-2zM86 0h2v2h-2zM66 16h2v2h-2zM100 14h2v2h-2z'/%3E%3C/svg%3E") center bottom / 100% 100% no-repeat;
  image-rendering: pixelated;
  opacity: 0;
  transition: opacity 1.4s ease;
}

.cb__volcano[data-phase='1'] .cb__volcano-flows,
.cb__volcano[data-phase='2'] .cb__volcano-flows {
  opacity: 1;
}

.cb__volcano[data-phase='2'] .cb__volcano-burst {
  opacity: 1;
  animation: cb-volcano-burst 0.9s steps(1) infinite;
}

/* les coulées de lave qui fendent le sol */
.cb__volcano-lava {
  position: absolute;
  left: 0;
  right: 0;
  top: var(--cb-floor);
  bottom: 0;
  z-index: 1;
  background:
    /* le lac de lave au pied des volcans : absent tant que le boss dort */
    linear-gradient(180deg, rgba(255, 214, 110, calc(0.95 * var(--river))) 0, rgba(255, 140, 34, calc(0.9 * var(--river))) 7%, rgba(214, 62, 16, calc(0.6 * var(--river))) 15%, transparent 24%),
    radial-gradient(ellipse 30% 26% at 22% 38%, rgba(255, 140, 40, calc(0.55 * var(--heat))), transparent 70%),
    radial-gradient(ellipse 26% 22% at 78% 64%, rgba(255, 120, 30, calc(0.5 * var(--heat))), transparent 70%),
    repeating-linear-gradient(100deg, transparent 0 46px, rgba(255, 110, 30, calc(0.34 * var(--heat))) 46px 49px, transparent 49px 120px),
    repeating-linear-gradient(8deg, transparent 0 30px, rgba(60, 14, 6, 0.6) 30px 33px, transparent 33px 76px);
  animation: cb-volcano-breathe 2.6s ease-in-out infinite;
}

.cb__ember {
  position: absolute;
  bottom: 4%;
  z-index: 4;
  width: calc(var(--px-ui) * 2);
  height: calc(var(--px-ui) * 2);
  background: #ffc24a;
  box-shadow: 0 0 6px #ff8a2e;
  opacity: 0;
  animation: cb-ember-rise 4s linear infinite;
}

@keyframes cb-volcano-breathe {
  0%, 100% { opacity: 0.82; }
  50% { opacity: 1; }
}

@keyframes cb-volcano-burst {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(calc(var(--px-ui) * -1)); }
}

@keyframes cb-ember-rise {
  0% { transform: translate(0, 0); opacity: 0; }
  12% { opacity: 0.95; }
  100% { transform: translate(calc(var(--px-ui) * 14), -78vh); opacity: 0; }
}

@media (prefers-reduced-motion: reduce) {
  .cb__volcano-plume,
  .cb__volcano-lava,
  .cb__volcano[data-phase='2'] .cb__volcano-burst {
    animation: none;
  }

  .cb__volcano::before,
  .cb__volcano::after,
  .cb__volcano-flows,
  .cb__volcano-burst {
    transition: none;
  }

  .cb__ember {
    display: none;
  }
}

/* décor : mur de pierre, sol de terre battue, lueur des torches */
.cb__stage::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -2;
  background:
    linear-gradient(180deg, transparent 0 var(--cb-floor), #5a3d22 var(--cb-floor), #3a2616 calc(var(--cb-floor) + 4px), #1c1109 82%, #0d0704),
    linear-gradient(180deg, rgba(6, 8, 12, 0.5), rgba(6, 8, 12, 0.86) var(--cb-floor)),
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='32' shape-rendering='crispEdges'%3E%3Crect width='64' height='32' fill='%23272c35'/%3E%3Cpath d='M0 0h64v2H0zM0 16h64v2H0zM0 2h2v14H0zM32 18h2v14h-2z' fill='%2314171c'/%3E%3Cpath d='M2 2h62v1H2zM0 18h32v1H0zM34 18h30v1H34z' fill='%23343b47'/%3E%3C/svg%3E") 0 0 / 128px 64px;
  image-rendering: pixelated;
  pointer-events: none;
}

.cb__stage::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  background:
    radial-gradient(circle at 9% 40%, rgba(255, 160, 70, 0.3), transparent 22%),
    radial-gradient(circle at 91% 40%, rgba(255, 160, 70, 0.3), transparent 22%),
    radial-gradient(ellipse at 50% 100%, rgba(255, 190, 110, 0.22), transparent 58%);
  pointer-events: none;
  animation: cb-flicker 1.6s steps(4) infinite;
}

.cb__torch {
  position: absolute;
  top: 36%;
  z-index: -1;
  width: calc(var(--px-ui) * 16);
  height: calc(var(--px-ui) * 16);
  background: url('../theme/gen/gl-flame.png') center / contain no-repeat;
  image-rendering: pixelated;
  animation: cb-flame 0.5s step-end infinite;
}

.cb__torch::after {
  content: '';
  position: absolute;
  top: 88%;
  left: 38%;
  width: 24%;
  height: 70%;
  background: linear-gradient(90deg, #6b4526, #3a2412);
  box-shadow: 0 0 0 var(--px-ui) #120a05;
}

.cb__torch--left {
  left: calc(9% - var(--px-ui) * 8);
}

.cb__torch--right {
  right: calc(9% - var(--px-ui) * 8);
  animation-delay: -0.25s;
}

.cb__plate {
  display: grid;
  align-content: start;
  gap: calc(var(--px-ui) * 2);
  width: min(100%, 300px);
  box-sizing: border-box;
  border: solid transparent;
  border-width: calc(var(--px-ui) * 4);
  border-image: var(--img-panel-inset) 4 fill / calc(var(--px-ui) * 4) / 0 repeat;
  padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 4) calc(var(--px-ui) * 3);
  transition: filter 160ms steps(3);
}

.cb__bars,
.cb__status {
  display: grid;
  gap: calc(var(--px-ui) * 2);
  min-width: 0;
}

.cb__plate--player {
  grid-area: player;
}

.cb__plate--enemy {
  grid-area: enemy;
  justify-self: end;
}

.cb__plate.is-active {
  box-shadow: 0 0 0 var(--px-ui) var(--gold), 0 0 16px rgba(255, 190, 80, 0.45);
}

.cb[data-actor='enemy'] .cb__plate.is-active {
  box-shadow: 0 0 0 var(--px-ui) var(--danger), 0 0 16px rgba(230, 90, 60, 0.45);
}

.cb__name {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 3);
  color: var(--gold-hi);
  font-size: 1.05rem;
  line-height: 1.2;
  text-shadow: var(--shadow-text);
  /* un nom long passe sur deux lignes plutôt que d'être coupé */
  overflow-wrap: anywhere;
  text-wrap: balance;
}

.cb__plate--enemy .cb__name {
  color: var(--hp-hi);
}

.cb__name img {
  width: calc(var(--px-ui) * 9);
  height: calc(var(--px-ui) * 9);
  flex: none;
  image-rendering: pixelated;
}

.cb__aps {
  display: flex;
  flex-wrap: wrap;
  gap: calc(var(--px-ui) * 2);
  padding-top: calc(var(--px-ui) * 1);
}

.cb__ap {
  width: calc(var(--px-ui) * 8);
  height: calc(var(--px-ui) * 8);
  background: url('../theme/gen/gl-orb.png') center / contain no-repeat;
  image-rendering: pixelated;
  filter: grayscale(1) brightness(0.35);
  transition: filter 120ms steps(2);
}

.cb__ap.is-on {
  filter: none;
}

.cb__ap--enemy.is-on {
  filter: hue-rotate(150deg) saturate(1.6);
}

.cb__effects {
  display: flex;
  flex-wrap: wrap;
  gap: calc(var(--px-ui) * 2);
}

.cb__effect {
  padding: 0 calc(var(--px-ui) * 3);
  background: var(--wood-800);
  box-shadow: 0 0 0 var(--px-ui) currentColor;
  font-size: 0.82rem;
  font-weight: 700;
  line-height: 1.5;
}

.cb__effect small {
  margin-left: calc(var(--px-ui) * 2);
  font-weight: 600;
  opacity: 0.8;
}

.cb .eff-buff { color: #8fe7ae; }
.cb .eff-debuff { color: #ff9a90; }
.cb .eff-status { color: #d8a0ff; }
.cb .eff-guard { color: #90d0ff; }
.cb .eff-dot { color: #ffbb70; }

/* ── tour en cours ── */
.cb__turn {
  grid-area: turn;
  display: grid;
  justify-items: center;
  align-content: start;
  gap: calc(var(--px-ui) * 3);
  max-width: 320px;
  text-align: center;
}

.cb__turn-pill {
  padding: calc(var(--px-ui) * 1) calc(var(--px-ui) * 8);
  background: var(--gold);
  box-shadow: 0 0 0 var(--px-ui) var(--wood-900), inset var(--px-ui) var(--px-ui) 0 var(--gold-glint);
  color: #3a1d08;
  font: 700 1rem/1.4 var(--font-ui);
  white-space: nowrap;
}

.cb__turn-pill.is-enemy,
.cb__turn-pill.is-loss {
  background: var(--danger);
  box-shadow: 0 0 0 var(--px-ui) #2a0705, inset var(--px-ui) var(--px-ui) 0 #f39a78;
  color: #fff;
}

.cb__turn-pill.is-win {
  background: var(--xp);
  box-shadow: 0 0 0 var(--px-ui) var(--wood-900), inset var(--px-ui) var(--px-ui) 0 var(--xp-hi);
}

.cb.cb .cb__warning,
.cb.cb .cb__hint {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 3);
  margin: 0;
  padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 4);
  background: rgba(60, 10, 8, 0.85);
  box-shadow: 0 0 0 var(--px-ui) var(--danger);
  color: #ffd0c4;
  font-size: 0.9rem;
  font-weight: 700;
  line-height: 1.25;
  text-align: left;
  animation: cb-warn 0.9s steps(2) infinite;
}

.cb.cb .cb__hint {
  background: rgba(10, 30, 60, 0.85);
  box-shadow: 0 0 0 var(--px-ui) var(--mana);
  color: #cfe8ff;
  animation: none;
}

.cb__warning img {
  width: calc(var(--px-ui) * 9);
  height: calc(var(--px-ui) * 9);
  flex: none;
  image-rendering: pixelated;
}

/* ── animations de compétences : un canevas par-dessus la scène, qui ne prend aucune place ── */
.cb__fx {
  position: absolute;
  inset: 0;
  z-index: 4;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

/* ── ce qu'un état fait au corps du combattant (le dessin de l'état lui-même : voir StatusAuras) ── */
.ps__sprite-box[data-auras~='fear'] .ps__sprite,
[data-auras~='fear'] > .battle-sprite-frame {
  animation: cb-tremble 0.16s steps(2) infinite;
}

.ps__sprite-box[data-auras~='stun'] .ps__sprite,
[data-auras~='stun'] > .battle-sprite-frame {
  animation: cb-daze 1.5s ease-in-out infinite;
}

.ps__sprite-box[data-auras~='sleep'] .ps__sprite img,
[data-auras~='sleep'] > .battle-sprite-frame > img {
  filter: brightness(0.72) saturate(0.7);
}

@keyframes cb-tremble {
  0% { translate: -1.6% 0; }
  100% { translate: 1.6% 0; }
}

@keyframes cb-daze {
  0%, 100% { translate: -1.5% 0; }
  50% { translate: 1.5% 0; }
}

@media (prefers-reduced-motion: reduce) {
  .ps__sprite-box[data-auras] .ps__sprite,
  [data-auras] > .battle-sprite-frame {
    animation: none;
  }
}

/* ── acteurs ── */
.cb__actors {
  grid-area: actors;
  position: relative;
  display: grid;
  grid-template-columns: 1fr 1fr;
  align-items: end;
  min-height: 0;
  container-type: size;
  /* côté d'un sprite : lu par les acteurs et les effets fournis par le parent */
  --cb-actor: min(74cqh, 42cqw, 300px);
}

.cb__side {
  position: relative;
  display: grid;
  justify-items: center;
  align-items: end;
  min-height: 0;
  background: radial-gradient(ellipse calc(var(--cb-actor) * 0.34) calc(var(--cb-actor) * 0.07) at 50% calc(100% - var(--cb-actor) * 0.06), rgba(0, 0, 0, 0.6), transparent);
}

/* ── journal à la demande ── */

.cb .log-received { color: var(--hp-hi); }
.cb .log-heal { color: var(--xp-hi); }
.cb .log-crit { color: var(--gold-hi); }
.cb .log-status { color: #d8a0ff; }
.cb .log-buff { color: #90d0ff; }

.cb .cb__prop {
  position:absolute;
  bottom:3%;
  left:50%;
  translate:-50% 0;
  display:grid;
  place-items:center;
  z-index:2;
  width:clamp(36px, 13cqw, 74px);
  aspect-ratio:1;
  background:radial-gradient(ellipse 52% 12% at 50% 88%,#0d0710 20%,transparent);
  box-shadow:none;
  padding:0;
  border:none;
  filter:drop-shadow(0 0 5px #ffae4744);
}
.cb .cb__prop svg {width:100%;height:auto}
.cb .cb__prop:hover {filter:brightness(1.25) drop-shadow(0 0 4px #ffad52)}
.cb__side.is-staggered .battle-sprite-frame, .ps__actor.is-staggered .ps__sprite {
  scale: 1 .78;
  rotate: -9deg;
  transform-origin: 50% 93%;
  filter: sepia(.5) drop-shadow(0 0 5px #ff9a37);
}
.cb .cb__log-btn {
  grid-area: say;
  place-self: center end;
  position: relative;
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  min-width: 0;
  min-height: 0;
  margin: 0;
  border: 0;
  border-radius: 50%;
  padding: 0;
  background: var(--img-medallion) center / 100% 100% no-repeat;
  box-shadow: none;
  image-rendering: pixelated;
  transform: none;
}

.cb .cb__log-btn.is-active {
  background-image: var(--img-medallion-gold);
}

.cb__log-btn img {
  width: 54%;
  height: 54%;
  image-rendering: pixelated;
}

.cb__log {
  position: absolute;
  inset: calc(var(--px-ui) * 5);
  z-index: 3;
  display: grid;
  border: solid transparent;
  border-width: calc(var(--px-ui) * 6);
  border-image: var(--img-panel-parchment) 12 fill / calc(var(--px-ui) * 12) / 0 repeat;
  padding: calc(var(--px-ui) * 5) calc(var(--px-ui) * 8);
  cursor: pointer;
}

.cb__log-lines {
  display: flex;
  flex-direction: column-reverse;
  gap: calc(var(--px-ui) * 3);
  min-height: 0;
  overflow-y: auto;
}

.cb.cb .cb__log p {
  margin: 0;
  color: var(--ink);
  font-size: 0.95rem;
  font-weight: 600;
  line-height: 1.3;
}

.cb.cb .cb__log .log-received { color: var(--ink-accent); }
.cb.cb .cb__log .log-heal { color: #2f6a1c; }
.cb.cb .cb__log .log-crit { color: #8a4a00; }
.cb.cb .cb__log .log-status { color: #6a2a8a; }
.cb.cb .cb__log .log-buff { color: #1f4f86; }

/* ── barre d'actions ── */
.cb__bar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-areas: 'acts tools' 'info info';
  align-items: center;
  gap: calc(var(--px-ui) * 4) calc(var(--px-ui) * 8);
  padding: 0 calc(var(--px-ui) * 2) calc(var(--px-ui) * 1);
}

.cb.is-waiting .cb__acts,
.cb.is-waiting .cb__tools .cb__act {
  filter: saturate(0.4) brightness(0.8);
}

.cb__acts {
  grid-area: acts;
  display: flex;
  flex-wrap: wrap;
  gap: calc(var(--px-ui) * 3) calc(var(--px-ui) * 5);
}

.cb__tools {
  grid-area: tools;
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 5);
}

.cb .cb__act {
  position: relative;
  display: grid;
  justify-items: center;
  gap: calc(var(--px-ui) * 1);
  min-width: 0;
  min-height: 0;
  margin: 0;
  border: 0;
  border-radius: 0;
  padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 2) calc(var(--px-ui) * 1);
  background: none;
  box-shadow: none;
  color: var(--text);
  cursor: pointer;
  transform: none;
}

.cb .cb__act:hover {
  background: none;
  transform: none;
}

.cb .cb__act[aria-disabled='true'] {
  cursor: default;
}

.cb .cb__act.is-focus {
  background: rgba(255, 210, 110, 0.12);
  box-shadow: inset 0 0 0 var(--px-ui) var(--gold-lo);
}

.cb .cb__act:focus-visible {
  outline: var(--px-ui) solid var(--gold-glint);
  outline-offset: 0;
}

.cb__act .rpg-node {
  --node: var(--cb-node);
}

.cb__act.is-ready:hover .rpg-node,
.cb__act.is-ready.is-focus .rpg-node {
  filter: brightness(1.2) drop-shadow(0 0 6px rgba(255, 210, 110, 0.8));
}

.cb__act:active.is-ready .rpg-node {
  scale: 0.92;
}

.cb__cd {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: rgba(8, 5, 3, 0.62);
  color: #fff;
  font: 700 1.3rem/1 var(--font-ui);
  text-shadow: 0 2px 0 #000;
}

.cb__key {
  position: absolute;
  top: 0;
  left: 0;
  min-width: 1.2em;
  padding: 0 calc(var(--px-ui) * 1.5);
  background: var(--wood-900);
  box-shadow: 0 0 0 var(--px-ui) var(--wood-500);
  color: var(--text-dim);
  font: 700 0.82rem/1.4 var(--font-ui);
  text-align: center;
}

.cb__costs {
  display: flex;
  gap: calc(var(--px-ui) * 3);
  min-height: 1.1rem;
}

.cb__cost {
  display: inline-flex;
  align-items: center;
  gap: calc(var(--px-ui) * 1);
  color: var(--text-dim);
  font: 700 0.86rem/1.1 var(--font-ui);
  font-style: normal;
}

.cb__cost img {
  width: calc(var(--px-ui) * 6);
  height: calc(var(--px-ui) * 6);
  image-rendering: pixelated;
}

.cb__act--flee .rpg-node.is-on {
  background-image: var(--img-medallion);
}

.cb__end {
  display: inline-flex;
}

.cb__end.is-urgent .rpg-btn {
  animation: cb-urgent 1.1s steps(4) infinite;
}

.cb .is-tuto {
  outline: var(--px-ui) solid var(--gold-glint);
  outline-offset: calc(var(--px-ui) * 2);
  box-shadow: 0 0 0 calc(var(--px-ui) * 4) rgba(255, 212, 92, 0.25), 0 0 18px rgba(255, 212, 92, 0.7);
  animation: cb-tuto 1.1s steps(4) infinite;
}

/* ── bandeau d'information / sac ── */
.cb__info {
  grid-area: info;
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 6);
  min-height: 3.4rem;
  box-sizing: border-box;
  padding: calc(var(--px-ui) * 3) calc(var(--px-ui) * 5);
  background: rgba(10, 6, 3, 0.5);
  box-shadow: inset 0 0 0 var(--px-ui) var(--wood-900);
}

.cb__info-text {
  display: grid;
  flex: 1 1 auto;
  min-width: 0;
  line-height: 1.25;
}

.cb__info-text strong {
  color: var(--gold-hi);
  font-size: 1.02rem;
}

.cb__info-text small {
  color: var(--text-dim);
  font-size: 0.95rem;
}

.cb__info-chips {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: calc(var(--px-ui) * 3);
}

.cb__blocked.rpg-chip {
  color: var(--hp-hi);
}

/* ── sac : volet posé au-dessus de la barre d'actions ── */
.cb__bar {
  position: relative;
}

.cb__bag {
  position: absolute;
  right: 0;
  bottom: calc(100% + var(--px-ui) * 3);
  left: 0;
  z-index: 6;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  gap: calc(var(--px-ui) * 4);
  max-height: min(62dvh, 460px);
  box-sizing: border-box;
  border: calc(var(--px-ui) * 6) solid transparent;
  border-image: var(--img-panel-wood) 8 fill / calc(var(--px-ui) * 8) / 0 repeat;
  padding: calc(var(--px-ui) * 3) calc(var(--px-ui) * 4) calc(var(--px-ui) * 4);
  filter: drop-shadow(0 calc(var(--px-ui) * -3) 0 rgba(0, 0, 0, 0.45));
  animation: cb-bag-in 0.14s steps(4) 1;
}

.cb__bag-head {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 6);
}

.cb.cb .cb__bag-head h3 {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  gap: calc(var(--px-ui) * 4);
  margin: 0;
  color: var(--gold-hi);
  font: 700 1.5rem/1.15 var(--font-heading);
  letter-spacing: 0.02em;
  text-shadow: var(--shadow-text);
}

.cb__bag-head h3 img {
  width: calc(var(--px-ui) * 14);
  height: calc(var(--px-ui) * 14);
  object-fit: contain;
}

.cb__bag-head .rpg-modal__close.rpg-modal__close {
  position: static;
  flex: none;
}

.cb__bag-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(19rem, 100%), 1fr));
  align-content: start;
  gap: calc(var(--px-ui) * 4);
  min-height: 0;
  overflow-y: auto;
  padding: var(--px-ui);
}

.cb.cb .cb__bag-group {
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 3);
  margin: calc(var(--px-ui) * 2) 0 0;
  color: var(--text-dim);
  font: 700 0.9rem/1.2 var(--font-ui);
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.cb.cb .cb__bag-group:first-child {
  margin-top: 0;
}

.cb__bag-group img {
  width: calc(var(--px-ui) * 10);
  height: calc(var(--px-ui) * 10);
  object-fit: contain;
}

.cb__bag-group::after {
  content: '';
  flex: 1 1 auto;
  height: var(--px-ui);
  background: var(--wood-600, rgba(255, 203, 115, 0.25));
  opacity: 0.6;
}

/* une carte par objet : grande icône, nom, effet, bouton */
.cb__item {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: calc(var(--px-ui) * 5);
  padding: calc(var(--px-ui) * 3) calc(var(--px-ui) * 4);
  background: rgba(10, 6, 3, 0.55);
  box-shadow: inset 0 0 0 var(--px-ui) var(--wood-900), inset 0 0 0 calc(var(--px-ui) * 2) rgba(255, 203, 115, 0.12);
}

.cb__item .rpg-slot {
  width: 72px;
}

.cb__item-text {
  display: grid;
  gap: calc(var(--px-ui) * 1);
  min-width: 0;
  line-height: 1.2;
}

.cb__item-text strong {
  font-size: 1.05rem;
  text-shadow: var(--shadow-text);
}

.cb__item-text small {
  color: var(--text-dim);
  font-size: 0.95rem;
}

.cb__item-text .cb__item-why {
  color: var(--hp-hi);
}

.cb__item.is-off .rpg-slot,
.cb__item.is-off .cb__item-text strong {
  filter: grayscale(0.7);
  opacity: 0.7;
}

@media (max-width: 760px), (max-height: 520px) {
  /* petit écran : le sac devient un volet ancré en bas, par-dessus la barre */
  .cb__bag {
    position: fixed;
    right: calc(var(--px-ui) * 3 + env(safe-area-inset-right, 0px));
    bottom: calc(var(--px-ui) * 3 + env(safe-area-inset-bottom, 0px));
    left: calc(var(--px-ui) * 3 + env(safe-area-inset-left, 0px));
    max-height: calc(100dvh - var(--px-ui) * 6);
    border-width: calc(var(--px-ui) * 5);
    padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 2) calc(var(--px-ui) * 3);
  }

  .cb.cb .cb__bag-head h3 {
    font-size: 1.3rem;
  }

  .cb__item {
    gap: calc(var(--px-ui) * 4);
    padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 3);
  }

  .cb__item .rpg-slot {
    width: 54px;
  }
}

@keyframes cb-bag-in {
  0% { translate: 0 calc(var(--px-ui) * 6); opacity: 0; }
  100% { translate: 0 0; opacity: 1; }
}

.cb__bar--outro {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-areas: none;
  place-content: center;
  box-sizing: border-box;
  padding: calc(var(--px-ui) * 6);
  text-align: center;
}

.cb.cb .cb__bar--outro p {
  margin: 0;
  color: var(--gold-hi);
  font: 700 1.6rem/1.2 var(--font-heading);
}

@keyframes cb-flicker {
  50% { opacity: 0.82; }
}

@keyframes cb-flame {
  0% { transform: none; }
  50% { transform: scaleX(-1) translateY(calc(var(--px-ui) * -1)); }
  100% { transform: none; }
}

@keyframes cb-warn {
  50% { filter: brightness(1.35); }
}

@keyframes cb-urgent {
  50% { filter: brightness(1.25) drop-shadow(0 0 8px rgba(255, 210, 110, 0.9)); }
}

@keyframes cb-tuto {
  50% { outline-color: rgba(255, 212, 92, 0.45); }
}

/* ── téléphone ── */
@media (max-width: 760px) {
  .cb {
    --cb-node: 52px;
    width: 100vw;
    height: 100dvh;
    border-width: calc(var(--px) * 5);
    gap: calc(var(--px-ui) * 3);
    padding: calc(var(--px-ui) * 1);
  }

  .cb__stage {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    grid-template-rows: auto auto minmax(0, 1fr) auto;
    grid-template-areas:
      'player enemy'
      'turn turn'
      'actors actors'
      'say say';
    gap: calc(var(--px-ui) * 3);
    padding: calc(var(--px-ui) * 3);
  }

  .cb__plate {
    width: 100%;
    padding: calc(var(--px-ui) * 1) calc(var(--px-ui) * 3) calc(var(--px-ui) * 2);
  }

  .cb__name {
    font-size: 0.95rem;
  }

  .cb__ap {
    width: calc(var(--px-ui) * 6);
    height: calc(var(--px-ui) * 6);
  }

  .cb__turn {
    max-width: none;
  }

  .cb__bar {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: 'info' 'acts' 'tools';
    gap: calc(var(--px-ui) * 3);
  }

  .cb__acts {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(calc(var(--cb-node) + 12px), 1fr));
    justify-items: center;
  }

  .cb__tools {
    justify-content: space-between;
  }

  .cb__end {
    flex: 1 1 auto;
    justify-content: flex-end;
  }

  .cb__key {
    display: none;
  }

  .cb__info {
    flex-wrap: wrap;
    gap: calc(var(--px-ui) * 3) calc(var(--px-ui) * 5);
    min-height: 4.6rem;
  }

  .cb__info-text {
    flex-basis: 100%;
  }

  .cb__info-chips {
    flex: 1 1 auto;
    justify-content: flex-start;
  }
}

/* ── téléphone en paysage : scène à gauche, actions à droite ── */
@media (max-height: 520px) and (min-width: 600px) {
  .cb {
    --cb-node: 44px;
    grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    width: 100vw;
    height: 100dvh;
    border-width: calc(var(--px) * 5);
    padding: calc(var(--px-ui) * 1);
  }

  .cb__stage {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    grid-template-rows: auto auto minmax(0, 1fr) auto;
    grid-template-areas:
      'player enemy'
      'turn turn'
      'actors actors'
      'say say';
    gap: calc(var(--px-ui) * 2);
    padding: calc(var(--px-ui) * 3);
  }

  .cb__plate {
    width: 100%;
    padding-block: 0 calc(var(--px-ui) * 1);
  }

  .cb__turn {
    max-width: none;
  }

  .cb__bar {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr) auto;
    grid-template-areas: 'info' 'acts' 'tools';
    align-content: stretch;
    gap: calc(var(--px-ui) * 3);
    min-height: 0;
    overflow-y: auto;
  }

  .cb__acts {
    align-content: start;
  }

  .cb__tools {
    justify-content: space-between;
  }

  .cb__key {
    display: none;
  }

  .cb__info {
    flex-wrap: wrap;
    gap: calc(var(--px-ui) * 2) calc(var(--px-ui) * 4);
  }

  .cb__info-text {
    flex-basis: 100%;
  }
}

/* ══════════ téléphone, droit ou couché : les deux plaques du haut tiennent en peu de lignes ══════════ */
@media (max-width: 760px), (max-height: 520px) and (min-width: 600px) {
  /* ── les plaques du haut : cadre fin, vie et mana côte à côte, points d'action et états sur la même ligne ── */
  .cb__plate {
    gap: 3px;
    border-width: calc(var(--px-ui) * 2);
    border-image-width: calc(var(--px-ui) * 2);
    padding: 2px calc(var(--px-ui) * 4) 4px;
  }

  .cb__name {
    font-size: 0.92rem;
    line-height: 1.15;
  }

  .cb__bars {
    display: flex;
    gap: 4px;
  }

  .cb__bars > .rpg-bar {
    flex: 4 1 0;
    min-width: 0;
  }

  .cb__bars > .rpg-bar--mana {
    flex: 3 1 0;
  }

  /* chiffres serrés : « 120 / 138 » tient dans une demi-plaque */
  .cb__bars .rpg-bar__label {
    font-size: 0.8rem;
    word-spacing: -0.2em;
  }

  /*
   * Rien ne bouge quand un état arrive ou s'en va : les états ont leur ligne, de hauteur fixe, toujours
   * réservée ; ils s'y suivent sans passer à la ligne (on la fait glisser du doigt s'il y en a trop).
   * Ma plaque : nom et points d'action, vie et mana, états. Celle de l'ennemi : nom, vie et mana,
   * points d'action et états.
   */
  .cb__plate {
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-rows: auto auto 20px;
    grid-template-areas:
      'name aps'
      'bars bars'
      'fx fx';
    column-gap: 6px;
  }

  .cb__plate--enemy {
    grid-template-columns: auto minmax(0, 1fr);
    grid-template-areas:
      'name name'
      'bars bars'
      'aps fx';
  }

  .cb__name {
    grid-area: name;
  }

  .cb__bars {
    grid-area: bars;
  }

  .cb__status {
    display: contents;
  }

  .cb__aps {
    grid-area: aps;
    align-self: center;
    flex-wrap: nowrap;
    gap: 2px;
    padding-top: 0;
  }

  /* les points d'action rapetissent un peu sur les écrans étroits : mon nom garde sa place à côté */
  .cb__ap {
    width: clamp(9px, 2.9vw, 12px);
    height: clamp(9px, 2.9vw, 12px);
  }

  /*
   * Plus de sept points d'action (des pièces « +1 PA ») : sur une seule rangée, ils ne laisseraient à mon nom
   * que la place d'une lettre. Ils se rangent sur deux, dans la hauteur de la ligne du nom : la plaque ne
   * grandit pas.
   */
  .cb__plate--player .cb__aps.is-many {
    display: grid;
    grid-template-columns: repeat(var(--ap-cols, 5), auto);
    justify-content: end;
    gap: 2px;
  }

  /* (deux rangées de 8 px et 2 px entre elles : 18 px, la hauteur de la ligne du nom dans sa plus petite taille) */
  .cb__plate--player .cb__aps.is-many .cb__ap {
    width: 8px;
    height: 8px;
  }

  /* mon nom tient sur une ligne ; trop long, il est coupé plutôt que cassé au milieu d'un mot */
  .cb__plate--player .cb__name {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .cb__effects {
    grid-area: fx;
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    gap: 5px;
    box-sizing: border-box;
    min-width: 0;
    height: 100%;
    overflow: auto hidden;
    padding: 0 2px;
    scrollbar-width: none;
  }

  .cb__effects::-webkit-scrollbar {
    display: none;
  }

  .cb__effect {
    flex: none;
    font-size: 0.8rem;
    line-height: 1.15;
    white-space: nowrap;
  }

  /* la plaque de gauche, c'est moi : pas besoin de l'écrire à côté de mes points d'action */
  .cb__plate--player .cb__me {
    display: none;
  }

  /* à plusieurs, le nom de la cible change quand on vise un autre ennemi : toujours une seule ligne */
  .cb.is-group .cb__plate--enemy .cb__name {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* ── l'alerte « attaque puissante » se pose sur le haut de la scène au lieu de la pousser ── */
  .cb__turn {
    position: relative;
  }

  .cb.cb .cb__warning {
    position: absolute;
    top: calc(100% + 4px);
    right: 0;
    left: 0;
    z-index: 4;
    justify-content: center;
  }

  /* le rappel du tutoriel change de phrase : deux lignes toujours réservées */
  .cb.cb .cb__hint {
    align-items: center;
    box-sizing: border-box;
    min-height: calc(0.9rem * 1.25 * 2 + 8px);
  }
}

/*
 * ══════════ téléphone tenu droit : tout se resserre, la place va à la scène ══════════
 * (toute fenêtre étroite qui n'est pas un téléphone couché, traité plus haut et plus bas)
 */
@media (max-width: 760px) and (min-height: 521px), (max-width: 599px) {
  .cb {
    gap: 4px;
  }

  .cb__stage {
    gap: 4px;
  }

  /* ── le tour : pastille et minuteur sur une ligne, le ruban dessous ── */
  .cb__turn {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 3px 8px;
  }

  .cb__turn-pill {
    padding-inline: calc(var(--px-ui) * 6);
    font-size: 0.95rem;
    line-height: 1.35;
  }

  .cb.cb .cb__hint {
    flex: 1 1 100%;
    justify-content: center;
  }

  .cb.cb.is-group .cb__phase {
    padding: 0;
    background: none;
    box-shadow: none;
  }

  /* la phrase d'attente : le ruban montre déjà l'ordre ; elle reste lue par les lecteurs d'écran */
  .cb.is-group .cb__phase:not(.is-down) > span {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  /* à terre : la phrase qui dit comment être relevé se pose sur le haut de la scène, sans la pousser */
  .cb.is-group .cb__phase.is-down > span {
    position: absolute;
    top: calc(100% + 4px);
    right: 0;
    left: 0;
    z-index: 4;
    padding: 3px 8px;
    background: rgba(8, 5, 3, 0.9);
    box-shadow: 0 0 0 var(--px-ui) var(--wood-900);
  }

  .cb__clock {
    padding: 1px 8px;
    font-size: 0.9rem;
  }

  .cb__order {
    flex: 1 1 100%;
    flex-wrap: nowrap;
    min-width: 0;
  }

  .cb__order-item {
    --coin: 28px;
    --coin-max: 36px;
    flex: 0 1 auto;
    grid-template-columns: auto minmax(0, 1fr);
    min-width: 0;
  }

  .cb__order-item:first-child {
    grid-template-columns: minmax(0, 1fr);
  }

  .cb__order-item.is-play {
    --coin: 36px;
  }

  .cb__order-name {
    max-width: min(100%, 66px);
    min-width: 0;
  }

  .cb__order-sep {
    width: 8px;
    margin: 0 2px;
  }

  .cb__order-item.is-done .cb__order-coin::after {
    width: 12px;
    height: 12px;
    margin: 14px 0 0 18px;
  }

  /*
   * ── à plusieurs : les ennemis en haut, le groupe en bas ──
   * Les ennemis sont de petites cartes couchées (le sprite, puis le nom entier et la vie à côté), deux
   * par rang : ils prennent peu de hauteur. Le groupe prend tout le reste, debout sur un rang : ses
   * personnages sont les plus grands de la scène, le pseudo et la vie dessous.
   */
  .cb.is-group .cb__stage {
    --cb-floor: 34%;
  }

  /* les torches se retrouveraient derrière les ennemis : leur lueur reste */
  .cb.is-group .cb__torch {
    display: none;
  }

  .ps {
    flex-direction: column-reverse;
    gap: 6px;
    padding-top: 12px;
  }

  /* ── les ennemis ── */
  .ps__side--foes {
    --foe: 52px;
    flex: none;
    container-type: normal;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-content: start;
    gap: 4px;
  }

  .ps__side--foes[data-count='1'] {
    --foe: 64px;
    grid-template-columns: minmax(0, 64%);
    justify-content: center;
  }

  .ps__side--foes[data-count='2'] {
    --foe: 56px;
  }

  /* un géant seul en face du groupe (Cerbère) : dessiné en grand, sa plaque à côté de lui */
  .ps__side--foes[data-count='1']:has(.is-giant) {
    --foe: var(--foe-giant, 164px);
    grid-template-columns: minmax(0, 1fr);
  }

  /* (ici c'est sa case qui est grande : pas besoin de l'agrandir en plus) */
  .ps .ps__side--foes .ps__actor.is-giant .ps__sprite-box {
    scale: none;
  }

  .ps .ps__side--foes .ps__actor {
    --ps-actor: var(--foe);
    grid-template-columns: var(--foe) minmax(0, 1fr);
    align-items: center;
    justify-items: stretch;
    column-gap: 4px;
    width: auto;
  }

  .ps .ps__side--foes .ps__plate {
    padding: 2px 5px 3px;
    text-align: left;
  }

  /* le nom en entier, sur deux lignes s'il le faut */
  .ps .ps__side--foes .ps__name {
    display: -webkit-box;
    max-height: none;
    line-height: 1.1;
    text-wrap: wrap;
    white-space: normal;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }

  .ps .ps__side--foes .ps__hp-max {
    display: inline;
  }

  /* « ta cible » : le viseur et le cadre d'or suffisent */
  .ps .ps__side--foes .ps__state {
    display: none;
  }

  .ps .ps__side--foes .ps__reticle {
    top: 0;
    right: auto;
    left: calc(var(--foe) - 16px);
    width: 18px;
  }

  .ps .ps__side--foes .ps__pops {
    top: 8%;
    translate: 0;
    right: auto;
    width: var(--foe);
  }

  /* ── le groupe ── */
  .ps__side--allies {
    flex: 1 1 0;
    container-type: size;
  }

  /* debout, côte à côte, aussi grands que la place le permet */
  .ps__side--allies,
  .ps__side--allies[data-count] {
    --ps-rows: 1;
    --ps-plate: 58px;
    --ps-max: 156px;
    flex-flow: row nowrap;
    align-items: flex-end;
    justify-content: center;
    gap: 0 6px;
  }

  .ps__side--allies[data-count='1'] {
    --ps-cols: 1;
  }

  .ps__side--allies[data-count='2'] {
    --ps-cols: 2;
  }

  .ps__side--allies[data-count='3'] {
    --ps-cols: 3;
  }

  .ps__side--allies[data-count='4'],
  .ps__side--allies[data-count='5'],
  .ps__side--allies[data-count='6'] {
    --ps-cols: 4;
  }

  .ps .ps__side--allies .ps__name {
    max-height: none;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ps .ps__side--allies .ps__hp-max {
    display: inline;
  }

  /* le camp a de la hauteur à revendre : le pseudo peut prendre deux lignes */
  @container (min-height: 190px) {
    .ps .ps__side--allies .ps__actor {
      --ps-plate: 74px;
    }

    .ps .ps__side--allies .ps__name {
      display: -webkit-box;
      white-space: normal;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
    }
  }

  /* Le plumet dépasse le casque. La plaque reste dorée même sans étiquette. */
  .ps__side--allies .ps__you {
    top: -1.25rem;
  }

  /* le camp du groupe manque de hauteur : la plaque perd sa ligne d'état, le sprite la récupère */
  @container (max-height: 128px) {
    .ps .ps__side--allies .ps__actor {
      --ps-plate: 40px;
    }

    .ps .ps__side--allies .ps__state {
      display: none;
    }

    /* « a fini » se lit encore : une coche devant le nom */
    .ps .ps__side--allies .ps__actor.is-done .ps__name > b::before {
      content: '✓ ';
      color: #a6e3a1;
    }
  }

  /* camp minuscule (très petit téléphone) : l'étiquette « toi » cacherait le personnage ;
     sa plaque dorée le désigne déjà */
  @container (max-height: 84px) {
    .ps .ps__side--allies .ps__you {
      display: none;
    }
  }

  /* celui qui a la main avance d'un pas vers l'autre camp ; celui qui agit s'élance en travers */
  .ps__actor.is-turn .ps__sprite-box {
    transform: translateY(-6%) scale(1.08);
  }

  .ps__actor.is-acting .ps__sprite-box {
    animation-name: ps-lunge-up;
  }

  .ps__actor.is-acting .ps__sprite-box:has(.ps__hero-action) {
    animation-name: ps-hero-lunge;
  }

  .ps__actor--foe.is-acting .ps__sprite-box {
    animation-name: ps-lunge-down;
  }

  /* l'annonce du changement de main passe entre les deux camps */
  .cb.cb .cb__herald {
    top: 50%;
    font-size: 1.4rem;
  }

  .cb.is-group .cb__log-btn { width: 36px; height: 36px; }

  /* ── la barre d'actions ── */
  .cb__bar {
    gap: 4px;
  }

  /* les actions sur un seul rang, même à six */
  .cb__acts {
    grid-template-columns: none;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, calc(var(--cb-node) + 10px));
    justify-content: start;
    gap: 0 2px;
  }

  .cb .cb__act {
    padding: 2px 0 0;
  }

  .cb .cb__act .rpg-node.rpg-node {
    width: min(var(--cb-node), 100%);
    height: auto;
    aspect-ratio: 1;
  }

  /* sac et fuite : le médaillon et son chiffre côte à côte, « Fin du tour » prend le reste */
  .cb__tools {
    gap: 6px;
  }

  .cb .cb__act--tool {
    grid-auto-flow: column;
    align-items: center;
    gap: 3px;
    padding: 0 4px 0 0;
  }

  .cb .cb__act--tool .rpg-node.rpg-node {
    width: 42px;
  }

  .cb__act--tool .cb__costs {
    min-height: 0;
  }

  .cb__act--tool .cb__cost {
    font-size: 0.9rem;
  }

  .cb__end {
    flex: 1 1 0;
    min-width: 0;
  }

  .cb__end .rpg-btn {
    width: 100%;
    min-width: 0;
    padding-inline: 4px;
    font-size: 1rem;
    white-space: nowrap;
  }
}

/*
 * ══════════ téléphone : le détail de l'action choisie garde toujours la même taille ══════════
 * Nom et coûts sur une ligne, deux lignes dessous (l'explication ; ou la raison d'un blocage, puis
 * l'explication), « Lancer » à droite. Les lignes ont une hauteur fixe : rien ne bouge quand on change
 * d'action, quand une action se bloque ou quand la main passe.
 */
@media (max-width: 760px), (max-height: 520px) and (min-width: 600px) {
  .cb__info {
    --info-line: calc(0.88rem * 1.25);
    display: grid;
    /* les coûts ne sont jamais coupés : c'est le nom qui cède la place s'il est long ; l'explication
       prend toute la largeur à gauche du bouton */
    grid-template-columns: fit-content(100%) max-content minmax(0, 1fr) auto;
    grid-template-rows: 1.3rem var(--info-line) var(--info-line);
    align-items: center;
    gap: 0 8px;
    box-sizing: border-box;
    height: calc(1.3rem + var(--info-line) * 2 + 6px);
    min-height: 0;
    overflow: hidden;
    padding: 3px 8px;
  }

  .cb__info-text {
    display: contents;
  }

  .cb__info-text strong {
    grid-area: 1 / 1 / 2 / 2;
    min-width: 0;
    overflow: hidden;
    font-size: 1rem;
    line-height: 1.3;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .cb__info-chips {
    grid-area: 1 / 2 / 2 / 3;
    flex-wrap: nowrap;
    justify-content: flex-start;
    gap: 4px;
  }

  .cb__info-chips .rpg-chip {
    padding-inline: calc(var(--px-ui) * 3);
  }

  .cb__go {
    grid-area: 1 / 4 / -1 / 5;
    justify-self: end;
  }

  .cb__info-text small {
    grid-area: 2 / 1 / 4 / 4;
    align-self: start;
    display: -webkit-box;
    /* ne pèse pas sur la largeur des colonnes, mais remplit ses lignes */
    width: 0;
    min-width: 100%;
    overflow: hidden;
    font-size: 0.88rem;
    line-height: 1.25;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }

  /* pourquoi l'action est bloquée : la première des deux lignes, l'explication garde la seconde */
  .cb__info > .cb__blocked.rpg-chip {
    display: none;
  }

  @supports selector(:has(a)) {
    .cb__info > .cb__blocked.rpg-chip {
      grid-area: 2 / 1 / 3 / 4;
      display: block;
      width: 0;
      min-width: 100%;
      overflow: hidden;
      padding: 0;
      background: none;
      box-shadow: none;
      font-size: 0.88rem;
      font-weight: 700;
      line-height: 1.25;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .cb__info:has(> .cb__blocked) .cb__info-text small {
      grid-row: 3 / 4;
      -webkit-line-clamp: 1;
    }
  }
}

@media (max-width: 340px) {
  .cb__end .rpg-btn {
    font-size: 0.9rem;
  }
}

/* écran pas très haut : les ennemis prennent moins de place, le groupe y gagne */
@media (max-width: 760px) and (min-height: 521px) and (max-height: 760px), (max-width: 599px) and (max-height: 760px) {
  /* les ennemis : rang plus bas, nom sur une ligne (celui de la cible est en entier dans sa plaque, en haut) */
  .ps__side--foes {
    --foe: 40px;
  }

  .ps__side--foes[data-count='1'] {
    --foe: 56px;
  }

  .ps__side--foes[data-count='2'] {
    --foe: 50px;
  }

  .ps__side--foes {
    --foe-giant: 124px;
  }

  .ps .ps__side--foes:not([data-count='1']):not([data-count='2']) .ps__name {
    -webkit-line-clamp: 1;
  }
}

/* écran court (navigateur de téléphone avec ses barres, téléphone couché) : les plaques sur deux lignes */
@media (max-width: 760px) and (min-height: 521px) and (max-height: 700px), (max-width: 599px) and (max-height: 700px), (max-height: 520px) and (min-width: 600px) {
  /* à plusieurs, les plaques du haut tiennent en deux lignes : mon nom est déjà sous mon personnage */
  .cb.is-group .cb__plate--player .cb__name {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .cb.is-group .cb__plate {
    align-content: center;
    padding-top: 3px;
  }

  /* moi : vie et mana, puis points d'action et états ; la cible : nom et états, puis sa vie */
  .cb.is-group .cb__plate--player {
    grid-template-columns: auto minmax(0, 1fr);
    grid-template-rows: auto 20px;
    grid-template-areas:
      'bars bars'
      'aps fx';
  }

  .cb.is-group .cb__plate--enemy {
    grid-template-columns: minmax(34%, 1fr) fit-content(66%);
    grid-template-rows: 20px auto;
    grid-template-areas:
      'name fx'
      'bars bars';
  }

  .cb.is-group .cb__plate--enemy .cb__name {
    align-self: center;
    font-size: 0.86rem;
  }
}

/* écran court, tenu droit : encore un cran */
@media (max-width: 760px) and (min-height: 521px) and (max-height: 700px), (max-width: 599px) and (max-height: 700px) {
  /* le ruban sans les noms : « toi » reste écrit sous son propre médaillon */
  .cb.is-group .cb__order-item:not(.is-me) .cb__order-name {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .cb.is-group .cb__order-item.is-me .cb__order-name {
    margin-top: -5px;
    padding: 0 4px;
    background: var(--gold);
    color: #3a1d08;
    line-height: 1.15;
  }

  .ps {
    padding-top: 26px;
  }

  /* l'explication sur une ligne ; la raison d'un blocage la remplace */
  .cb__info {
    grid-template-rows: 1.3rem var(--info-line);
    height: calc(1.3rem + var(--info-line) + 6px);
  }

  .cb__info-text small {
    grid-area: 2 / 1 / 3 / 4;
    -webkit-line-clamp: 1;
  }

  .cb__info:has(> .cb__blocked) .cb__info-text small {
    display: none;
  }
}

@media (max-width: 760px) and (min-height: 521px) and (max-height: 620px), (max-width: 599px) and (max-height: 620px) {
  .cb {
    --cb-node: 46px;
  }

  .cb .cb__act--tool .rpg-node.rpg-node {
    width: 38px;
  }

  .ps {
    padding-top: 20px;
  }

  .ps__side--foes,
  .ps__side--foes[data-count='2'] {
    --foe: 34px;
    --foe-giant: 84px;
  }

  .ps .ps__side--foes .ps__name {
    -webkit-line-clamp: 1;
  }

  .ps .ps__side--allies .ps__actor {
    --ps-plate: 36px;
  }
}

/* téléphone couché : à trois et plus par camp, deux rangs — les plaques gardent une largeur lisible */
@media (max-height: 520px) and (min-width: 600px) {
  /* le géant est contre le bord droit de la scène : il grandit vers la gauche et vers le haut */
  .ps__actor--foe.is-giant .ps__sprite-box {
    --ps-giant: 1.26;
    transform-origin: 100% 100%;
  }

  .ps__side {
    --ps-max: 108px;
  }

  .ps__side[data-count='3'],
  .ps__side[data-count='4'] {
    --ps-cols: 2;
    --ps-rows: 2;
  }

  .ps__side[data-count='5'],
  .ps__side[data-count='6'] {
    --ps-cols: 3;
    --ps-rows: 2;
  }

  /* les torches se retrouveraient derrière le second rang */
  .cb.is-group .cb__torch {
    display: none;
  }

}

@media (max-height: 520px) and (min-width: 600px) {
  .ps__side--allies:is([data-count='3'], [data-count='4']) .ps__you { display: none; }
}

@keyframes ps-hero-lunge {
  0%, 100% { transform: none; }
  45% { transform: translate(-4%, -8%); }
}

@keyframes ps-lunge-up {
  0%, 100% { transform: none; }
  45% { transform: translate(12%, -34%) scale(1.08); }
}

@keyframes ps-lunge-down {
  0%, 100% { transform: none; }
  45% { transform: translate(-12%, 34%) scale(1.08); }
}

@media (prefers-reduced-motion: reduce) {
  .cb__stage::after,
  .cb__torch,
  .cb.cb .cb__warning,
  .cb__end.is-urgent .rpg-btn,
  .cb .is-tuto {
    animation: none;
  }
}
/* le compagnon invoqué d'un combattant : derrière lui, au pied de la scène */
.ps__sprite-box .ps__pet {
  bottom: 0;
  left: -34%;
  width: 48%;
}

/* sur téléphone la scène est étroite : il se tient aux pieds de son maître, sans sortir du cadre */
@media (max-width: 760px) {
  .ps__sprite-box .ps__pet {
    left: -4%;
    width: 40%;
  }
}

.ps__hero-action { width: 800%; animation: ps-hero 504ms steps(7) forwards; }
@keyframes ps-hero {
  to { transform: translateX(-87.5%); }
}
.ps__pose { width: 1000%; animation: ps-pose 800ms steps(10); }
.ps__pose--hit { width: 500%; animation: ps-pose 260ms steps(5); }
@keyframes ps-ice-strike {
  0%, 35%, 100% { transform: none; }
  50%, 70% { transform: translate(22%, 12%); }
}
@keyframes ps-pose { to { transform: translateX(-100%); } }
.ps__actor--foe:is(.is-golem, .is-large) .ps__sprite-box {
  scale: 1.34;
  transform-origin: 50% 95%;
}
@media (max-width: 760px) and (orientation: portrait) {
  .ps .ps__side--foes[data-count='1']:has(.is-golem, .is-large) {
    --foe: clamp(96px, calc(38svh - 150px), 180px);
    grid-template-columns: minmax(0, 1fr);
  }
  .ps .ps__side--foes[data-count='1'] :is(.is-golem, .is-large) .ps__sprite-box { scale: 1.08; }
  .ps[data-ice='1'] .ps__side--allies .ps__actor { --ps-max: clamp(68px, calc(26svh - 100px), 128px); }
  .ps[data-ice='2'] { --ice-body: clamp(74px, 12svh, 102px); }
  .ps:is([data-ice='3'], [data-ice='4']) { --ice-body: clamp(56px, calc(16svh - 44px), 92px); }
  .ps:is([data-ice='5'], [data-ice='6']) { --ice-body: clamp(36px, calc(16svh - 65px), 70px); }
  .ps[data-ice]:not([data-ice='1']) .ps__side--foes .is-golem {
    --foe: var(--ice-body);
  }
  .ps[data-ice]:not([data-ice='1']) .ps__side--allies .ps__actor {
    --ps-actor: min(var(--ps-col), calc(var(--ice-body) * 0.88), max(32px, 100cqh - var(--ps-plate)));
  }
  .ps[data-ice] .ps__side--allies .ps__you { top: -12px; }
  /* Le poing sort sur la gauche pendant la frappe. Garder la main dans le cadre. */
  @media (prefers-reduced-motion: no-preference) {
    .ps .ps__actor--foe.is-golem.is-striking .ps__sprite-box {
      animation: ps-ice-strike 800ms steps(8);
    }
  }
  .ps[data-ice] .ps__side--foes .is-golem .ps__name { -webkit-line-clamp: 2; }
  .ps .ps__side--foes:not([data-count='1']) .is-golem .ps__sprite-box { scale: 1.14; }
}
@media (orientation: landscape) and (max-height: 520px) {
  .ps__actor--foe:is(.is-golem, .is-large) .ps__sprite-box { scale: 1.14; }
  .ps__side--foes:not([data-count='1']) .ps__actor--foe.is-golem .ps__sprite-box { scale: 1.28; }
}

.cb .is-charging :is(.ps__sprite, .battle-sprite-frame) {
  filter: drop-shadow(0 0 5px #ffae42) drop-shadow(0 0 9px #ce4c31);
}
@media (prefers-reduced-motion: no-preference) {
  .cb .is-charging :is(.ps__sprite, .battle-sprite-frame) {
    animation: cb-charge 850ms steps(5) infinite alternate;
  }
}
@keyframes cb-charge {
  to { filter: drop-shadow(0 0 3px #ffd470) brightness(1.26); }
}
.cb.cb .cb__warning { overflow-wrap: anywhere; max-width: 100%; }
.cb .cb__signal { display: none; }

/* Place fixe pour le bouton du journal et les annonces de boss sur petit écran. */
@media (max-width: 760px), (max-height: 520px) {
  .cb.cb .cb__warning { display: none; }
  .cb .cb__log-btn { width: 36px; height: 36px; }
  .cb.cb .cb__signal {
    grid-area: say;
    position: relative;
    inset: auto;
    align-self: stretch;
    justify-self: stretch;
    contain: size;
    margin: 0 46px 0 0;
    max-width: none;
    max-height: none;
    padding: 2px 6px;
    font-size: .83rem;
    font-weight: 700;
    line-height: 1.22;
    overflow-wrap: anywhere;
    overflow-y: auto;
    pointer-events: auto;
    gap: 1px 5px;
    align-content: safe center;
    box-shadow: none;
    z-index: 2;
  }
  .cb.cb .cb__signal {
    display: block;
    background: #441512;
    color: #ffddbf;
    border-left: 3px solid #ee7045;
  }
}

/* ── une épreuve de réflexes dans la scène (voir StageTrial) ── */

/* rien ne chevauche l'épreuve : plaques, tour, journal, annonces et bulles s'effacent, sans bouger */
.cb__stage > .cb__plate,
.cb__stage > .cb__turn,
.cb__stage > .cb__signal,
.cb .cb__log-btn,
.ps__plate,
.ps__side--allies .ps__actor {
  transition: opacity 200ms ease;
}

.cb__stage.is-trial > .cb__plate,
.cb__stage.is-trial > .cb__turn,
.cb__stage.is-trial > .cb__signal,
.cb__stage.is-trial > .cb__herald,
.cb__stage.is-trial > .cb__log,
.cb__stage.is-trial .cb__log-btn,
.cb__stage.is-trial .cb__herald,
.cb__stage.is-trial .ps__plate,
.cb__stage.is-trial .ps__mark,
.cb__stage.is-trial .ps__you,
.cb__stage.is-trial .ps__reticle,
.cb__stage.is-trial .ps__heal-mark,
.cb__stage.is-trial .ps__pops,
.cb__stage.is-trial .ps__pet,
.cb__stage.is-trial .ps__revive,
.cb__stage.is-trial .battle-popups,
.cb__stage.is-trial .battle-pet,
.cb__stage.is-trial .ps__side--allies .ps__actor:not(.is-me) {
  opacity: 0;
  pointer-events: none;
}

.cb__stage.is-trial .ps__actor {
  outline: none;
  box-shadow: none;
}

/* le héros bondit d'un couloir à l'autre ; le boss recule sur l'horizon pendant la pluie */
.cb__side--player,
.ps__actor.is-me {
  transition: translate var(--st-dash, 90ms) cubic-bezier(0.2, 0.8, 0.3, 1);
}

.cb__stage.is-trial .cb__side--player,
.cb__stage.is-trial .ps__actor.is-me {
  translate: var(--st-hero-x, 0px) 0;
  z-index: 3;
}

.cb__side--enemy,
.ps__side--foes {
  transition: translate var(--st-foe-ms, 420ms) var(--st-foe-ease, ease), scale var(--st-foe-ms, 420ms) var(--st-foe-ease, ease);
}

.cb__stage.is-trial-away .cb__side--enemy,
.cb__stage.is-trial-away .ps__side--foes {
  translate: var(--st-foe-x, 0px) var(--st-foe-y, 0px);
  scale: var(--st-foe-s, 1);
  transform-origin: var(--st-foe-ox, 50%) var(--st-foe-oy, 100%);
}

.cb__stage.is-trial .cb__side {
  background: none;
}

/* (le temps d'une mesure : chacun à sa place de repos, sans glisser) */
.cb__stage.is-trial-measuring .cb__side,
.cb__stage.is-trial-measuring .ps__actor,
.cb__stage.is-trial-measuring .ps__side {
  translate: none !important;
  scale: none !important;
  transition: none !important;
}

/* la barre d'actions garde sa place et porte les touches de l'épreuve */
.cb__bar.is-trial > :not(.cb__pads) {
  visibility: hidden;
}

.cb__pads {
  position: absolute;
  inset: 0;
  z-index: 7;
  display: grid;
  gap: calc(var(--px-ui) * 4);
  padding: calc(var(--px-ui) * 2);
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  animation: cb-pads-in 200ms ease-out both;
}

.cb__pads.is-arrows {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.cb .cb__pad {
  display: grid;
  place-items: center;
  gap: 0.4rem;
  min-width: 0;
  min-height: 0;
  margin: 0;
  border: calc(var(--px-ui) * 2) solid #b9742f;
  border-radius: calc(var(--px-ui) * 4);
  padding: 0;
  background: linear-gradient(180deg, #5a2a14, #2c1208);
  box-shadow: inset 0 calc(var(--px-ui) * 2) 0 rgba(255, 200, 130, 0.18), 0 calc(var(--px-ui) * 3) 0 #140703;
  color: #fff1dc;
  cursor: pointer;
  transform: none;
  -webkit-tap-highlight-color: transparent;
}

.cb .cb__pad.is-pressed,
.cb .cb__pad:active {
  translate: 0 calc(var(--px-ui) * 2);
  border-color: #ffd24a;
  background: linear-gradient(180deg, #8a4a1a, #4a200c);
  box-shadow: inset 0 calc(var(--px-ui) * 2) 0 rgba(255, 220, 150, 0.3), 0 var(--px-ui) 0 #140703;
}

.cb__pad-arrow {
  display: block;
  width: min(58%, 4.6rem);
  aspect-ratio: 15 / 13;
  background: url('/assets/sprites/trials/arrow.svg') center / contain no-repeat;
  image-rendering: pixelated;
}

.cb .cb__pad--wide {
  grid-auto-flow: column;
  justify-content: center;
  gap: 0.9rem;
}

.cb__pad--wide img {
  width: 3.4rem;
  height: 3.4rem;
  image-rendering: pixelated;
}

.cb__pad--wide kbd {
  border: 2px solid rgba(255, 226, 170, 0.8);
  border-radius: 0.3rem;
  padding: 0.2rem 0.8rem;
  background: rgba(20, 6, 2, 0.85);
  font: 700 1rem / 1.2 var(--font-ui, sans-serif);
}

@keyframes cb-pads-in {
  from { opacity: 0; }
  to { opacity: 1; }
}
</style>
