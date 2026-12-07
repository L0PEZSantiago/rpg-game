<script setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import RpgButton from '../components/RpgButton.vue'
import WinFrame from '../components/WinFrame.vue'
import { playSfx } from '../audio/sfx'
import { GLYPHS } from '../icons/glyphs'

/**
 * Le jeu du 21 contre un joueur de dés.
 *
 * On pose une mise, puis on lance chacun son tour : un dé ou deux, qui s'ajoutent au total, ou on
 * s'arrête. Dépasser 21 fait perdre ; sinon le plus près de 21 gagne. Les règles sont dans le moteur
 * (startTwentyOne, playTwentyOne) : ce composant pose la mise, envoie les coups et rejoue un par un
 * les lancers que le moteur lui rend (`steps`), le joueur puis le PNJ.
 *
 *   game  : null (pas de partie) | { stake, turn: 'player' | 'npc' | 'over', outcome, payout,
 *                                    player: { total, rolls, stood, bust }, npc: { … } }
 *   steps : les coups du dernier tour, à rejouer : [{ who, move, dice, total, bust, stood }]
 *   stakes / allStakes : les mises que le joueur peut poser, parmi toutes celles du jeu
 */
const props = defineProps({
  npcName: { type: String, default: '' },
  playerName: { type: String, default: 'Toi' },
  gold: { type: Number, default: 0 },
  purse: { type: Number, default: 0 },
  stakes: { type: Array, default: () => [] },
  allStakes: { type: Array, default: () => [] },
  game: { type: Object, default: null },
  steps: { type: Array, default: () => [] },
  /** Un coup est parti chez l'hôte : on attend sa réponse. */
  busy: { type: Boolean, default: false },
  /** Le nom d'un autre joueur de dés avec qui une partie est encore en cours (on ne mise pas ici). */
  elsewhere: { type: String, default: '' },
})

const emit = defineEmits(['start', 'play', 'again', 'leave', 'close'])

const TARGET = 21
/** Points affichés pour chaque face, sur une grille 3 × 3. */
const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }
/** Durées de la mise en scène, en millisecondes. */
const TUMBLE_MS = 620
const AFTER_ROLL_MS = 620
const AFTER_STAND_MS = 520

const SIDES = ['player', 'npc']
const blank = () => ({ total: 0, dice: [], count: 0, stood: false, bust: false, history: [] })
/** Ce que l'écran montre de chaque camp : il suit la mise en scène, pas tout de suite le moteur. */
const shown = reactive({ player: blank(), npc: blank() })
const tumbling = reactive({ player: false, npc: false })
/** Change à chaque dé posé : relance l'animation de chute et celle du total. */
const landings = reactive({ player: 0, npc: 0 })
const active = ref(null)
const animating = ref(false)
const stake = ref(0)

let timers = []
let tumbleTimer = null

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

function stopTimers() {
  timers.forEach((id) => window.clearTimeout(id))
  timers = []
  window.clearInterval(tumbleTimer)
  tumbleTimer = null
  tumbling.player = false
  tumbling.npc = false
}

const wait = (ms) => new Promise((resolve) => timers.push(window.setTimeout(resolve, ms)))

/** Aligne l'écran sur la partie telle que le moteur la connaît (ouverture, reprise, fin d'animation). */
function sync() {
  for (const side of SIDES) {
    const hand = props.game?.[side]
    const rolls = hand?.rolls ?? []
    const last = rolls.at(-1) ?? []
    Object.assign(shown[side], {
      total: hand?.total ?? 0,
      dice: [...last],
      count: last.length,
      stood: Boolean(hand?.stood),
      bust: Boolean(hand?.bust),
      history: rolls.map((dice) => dice.reduce((sum, value) => sum + value, 0)),
    })
  }
}

/** Rejoue un coup : les dés culbutent, se posent, le total monte. */
async function playStep(step) {
  const side = step.who === 'npc' ? 'npc' : 'player'
  const view = shown[side]
  active.value = side
  if (step.move === 'stand') {
    view.stood = true
    playSfx('tick')
    await wait(reducedMotion() ? 120 : AFTER_STAND_MS)
    return
  }
  const quick = reducedMotion()
  view.count = step.dice.length
  view.dice = step.dice.map(() => 1 + Math.floor(Math.random() * 6))
  tumbling[side] = true
  let tick = 0
  tumbleTimer = window.setInterval(() => {
    view.dice = view.dice.map((face) => {
      let next = face
      while (next === face) next = 1 + Math.floor(Math.random() * 6)
      return next
    })
    if (tick % 2 === 0) playSfx('dice')
    tick += 1
  }, 75)
  await wait(quick ? 100 : TUMBLE_MS)
  window.clearInterval(tumbleTimer)
  tumbleTimer = null
  tumbling[side] = false
  view.dice = [...step.dice]
  view.total = step.total
  view.history = [...view.history, step.dice.reduce((sum, value) => sum + value, 0)]
  view.bust = Boolean(step.bust)
  view.stood = Boolean(step.stood)
  landings[side] += 1
  playSfx(step.bust ? 'deny' : 'dice')
  await wait(quick ? 150 : AFTER_ROLL_MS)
}

let runId = 0
async function replay(steps) {
  const mine = (runId += 1)
  stopTimers()
  animating.value = true
  for (const step of steps) {
    await playStep(step)
    if (mine !== runId) return
  }
  animating.value = false
  active.value = null
  sync()
  if (props.game?.turn === 'over') {
    playSfx(props.game.outcome === 'won' ? 'sparkle' : props.game.outcome === 'lost' ? 'deny' : 'tick')
  }
}

watch(
  () => props.steps,
  (steps) => {
    if (steps?.length) replay(steps)
  },
)

// une partie ouverte, reprise ou rangée : l'écran la montre telle quelle. Pendant qu'un coup est parti
// (chez un invité, l'état de l'hôte peut arriver avant ses lancers), on attend de les rejouer.
watch(
  () => props.game,
  () => {
    if (!animating.value && !props.busy) sync()
  },
  { immediate: true },
)

/** Vrai tant que l'écran n'a pas encore montré tout ce que le moteur a joué. */
const behind = computed(() => {
  const game = props.game
  if (!game) return false
  return SIDES.some((side) => shown[side].total !== game[side].total || shown[side].stood !== Boolean(game[side].stood))
})

// la réponse est arrivée sans lancers à rejouer (coup refusé, reprise) : on se remet à jour
watch(
  () => props.busy,
  (busy) => {
    if (!busy && !animating.value && behind.value) sync()
  },
)

onBeforeUnmount(() => {
  runId += 1
  stopTimers()
})

/** La mise proposée d'office : la plus haute qui reste raisonnable (le quart de sa bourse), sinon la plus basse. */
watch(
  () => [props.stakes.join(','), Boolean(props.game)],
  () => {
    if (props.stakes.includes(stake.value)) return
    const cautious = props.stakes.filter((value) => value <= props.gold / 4)
    stake.value = cautious.at(-1) ?? props.stakes[0] ?? 0
  },
  { immediate: true },
)

const phase = computed(() => {
  if (!props.game) return 'stake'
  return props.game.turn === 'over' && !animating.value && !behind.value ? 'over' : 'play'
})

const canPlay = computed(() => phase.value === 'play' && !animating.value && !behind.value && !props.busy && props.game?.turn === 'player')

const sides = computed(() =>
  SIDES.map((id) => {
    const view = shown[id]
    const over = phase.value === 'over'
    const outcome = props.game?.outcome
    let state = ''
    if (view.bust) state = 'Dépassé !'
    else if (view.total === TARGET) state = '21 !'
    else if (view.stood) state = 'Reste'
    return {
      id,
      name: id === 'player' ? props.playerName : props.npcName,
      view,
      state,
      // la piste vers 21 : pleine à 21, au-delà elle déborde et vire au rouge
      fill: `${Math.min(100, (view.total / TARGET) * 100)}%`,
      active: active.value === id || (!animating.value && id === 'player' && canPlay.value),
      winner: over && ((id === 'player' && outcome === 'won') || (id === 'npc' && outcome === 'lost')),
      loser: over && ((id === 'player' && outcome === 'lost') || (id === 'npc' && outcome === 'won')),
    }
  }),
)

const hint = computed(() => {
  if (phase.value !== 'play') return ''
  if (animating.value) return active.value === 'npc' ? `${props.npcName} joue…` : 'Les dés roulent…'
  if (props.busy) return 'Les dés roulent…'
  const mine = shown.player.total
  const room = TARGET - mine
  if (shown.npc.stood) {
    const gap = shown.npc.total - mine
    if (gap > 0) return `${props.npcName} reste à ${shown.npc.total} : il te faut ${gap + 1} de plus pour passer devant.`
    if (gap === 0) return `${props.npcName} reste à ${shown.npc.total}, comme toi : reste aussi pour reprendre ta mise, ou tente de passer devant.`
    return `${props.npcName} reste à ${shown.npc.total} : tu es devant, reste pour gagner.`
  }
  if (room >= 12) return 'À toi. Tu es loin de 21 : deux dés ne peuvent pas te faire dépasser.'
  if (room >= 6) return 'À toi. Un dé ne peut pas te faire dépasser ; deux, peut-être.'
  return `À toi. Encore ${room} et tu dépasses : un dé de plus, ou tu restes ?`
})

const verdict = computed(() => {
  if (phase.value !== 'over') return null
  const { outcome, stake: bet, payout } = props.game
  if (outcome === 'won') return { tone: 'won', title: 'Gagné !', text: `+${payout - bet}`, sub: shown.npc.bust ? `${props.npcName} a dépassé 21.` : `${shown.player.total} contre ${shown.npc.total}.` }
  if (outcome === 'lost') return { tone: 'lost', title: 'Perdu', text: `−${bet}`, sub: shown.player.bust ? 'Tu as dépassé 21.' : `${shown.player.total} contre ${shown.npc.total}.` }
  return { tone: 'draw', title: 'Égalité', text: 'mise rendue', sub: `${shown.player.total} partout.` }
})

const broke = computed(() => !props.stakes.length)
const brokeWhy = computed(() => {
  if (props.elsewhere) return `Tu as une partie en cours avec ${props.elsewhere} : finis-la d’abord.`
  const lowest = props.allStakes[0] ?? 0
  if (props.purse < lowest) return `${props.npcName} n’a plus un sou : il range ses dés.`
  return `Il te faut au moins ${lowest} pièces d’or pour t’asseoir à cette table.`
})
</script>

<template>
  <WinFrame class="t21-win" :class="`t21-win--${phase}`" :title="npcName" :icon="GLYPHS.dice" sub="Le plus près de 21 gagne. Au-delà de 21, c’est perdu." @close="emit('close')">
    <!-- la mise -->
    <div v-if="phase === 'stake'" class="t21__setup">
      <ul class="t21__rules">
        <li><b>Chacun son tour</b> : toi, puis {{ npcName }}.</li>
        <li>À ton tour, lance <b>un dé</b> ou <b>deux</b>, ou <b>reste</b> sur ton total : tu ne lanceras plus.</li>
        <li>{{ npcName }} reste toujours dès qu’il a <b>17</b> ou plus.</li>
      </ul>
      <div class="t21__purses">
        <span class="rpg-chip" v-tip="'Ta bourse'"><img src="/assets/Icons/gold_coin.png" alt="" />Toi : {{ gold }}</span>
        <span class="rpg-chip" v-tip="'Ce que tu peux lui gagner'"><img src="/assets/Icons/gold_coin.png" alt="" />{{ npcName }} : {{ purse }}</span>
      </div>
      <p v-if="broke" class="t21__broke">{{ brokeWhy }}</p>
      <div v-else class="t21__stakes" role="radiogroup" aria-label="Ta mise">
        <button
          v-for="value in allStakes"
          :key="value"
          type="button"
          role="radio"
          class="t21__stake"
          :class="{ 'is-active': stake === value }"
          :aria-checked="stake === value"
          :disabled="!stakes.includes(value)"
          @click="stake = value"
        >
          <img src="/assets/Icons/gold_coin.png" alt="" />{{ value }}
        </button>
      </div>
    </div>

    <!-- la table -->
    <template v-else>
      <div class="t21 rpg-well-dark" :class="{ 'is-over': phase === 'over' }">
        <template v-for="(side, index) in sides" :key="side.id">
          <span v-if="index === 1" class="t21__vs" aria-hidden="true">VS</span>
          <section
            class="t21__side"
            :class="[`t21__side--${side.id}`, { 'is-active': side.active, 'is-winner': side.winner, 'is-loser': side.loser, 'is-bust': side.view.bust }]"
            :aria-label="`${side.name} : ${side.view.total}${side.state ? ', ' + side.state : ''}`"
          >
            <header class="t21__who">
              <strong>{{ side.name }}</strong>
              <span v-if="side.state" class="t21__state" :class="{ 'is-bust': side.view.bust, 'is-21': side.view.total === 21 }">{{ side.state }}</span>
            </header>
            <div class="t21__row">
              <div class="t21__dice">
                <span
                  v-for="slot in 2"
                  :key="`${slot}-${landings[side.id]}`"
                  class="duel__die t21__die"
                  :class="{
                    'is-empty': slot > side.view.count,
                    'is-tumbling': tumbling[side.id] && slot <= side.view.count,
                    'is-landed': !tumbling[side.id] && slot <= side.view.count && landings[side.id] > 0,
                  }"
                  :style="{ '--i': slot }"
                >
                  <template v-if="slot <= side.view.count && side.view.dice[slot - 1]">
                    <i v-for="cell in 9" :key="cell" :class="{ 'is-on': PIPS[side.view.dice[slot - 1]].includes(cell - 1) }"></i>
                  </template>
                </span>
              </div>
              <strong :key="landings[side.id]" class="t21__total" :class="{ 'is-set': landings[side.id] > 0 }">
                {{ side.view.total }}<small>/ 21</small>
              </strong>
            </div>
            <div class="t21__track" aria-hidden="true">
              <i :style="{ width: side.fill }"></i>
              <b class="t21__mark t21__mark--17"></b>
            </div>
            <p class="t21__history" aria-hidden="true">
              <template v-if="side.view.history.length">
                <span v-for="(value, n) in side.view.history" :key="n">{{ n ? '+ ' : '' }}{{ value }}</span>
              </template>
              <span v-else class="t21__history-none">pas encore lancé</span>
            </p>
          </section>
        </template>
      </div>

      <div class="t21__foot" aria-live="polite">
        <span class="rpg-chip t21__bet"><img src="/assets/Icons/gold_coin.png" alt="" />Mise : {{ game.stake }}</span>
        <p v-if="verdict" class="t21__verdict" :class="`is-${verdict.tone}`">
          <strong>{{ verdict.title }}</strong>
          <span class="rpg-chip"><img src="/assets/Icons/gold_coin.png" alt="" />{{ verdict.text }}</span>
          <small>{{ verdict.sub }}</small>
        </p>
        <p v-else class="t21__hint">{{ hint }}</p>
      </div>
    </template>

    <template #actions>
      <template v-if="phase === 'stake'">
        <RpgButton variant="slate" @click="emit('close')">{{ broke ? 'Fermer' : 'Pas cette fois' }}</RpgButton>
        <RpgButton v-if="!broke" variant="gold" :icon="GLYPHS.dice" :disabled="!stake || busy" @click="emit('start', stake)">Miser {{ stake }}</RpgButton>
      </template>
      <template v-else-if="phase === 'play'">
        <RpgButton variant="slate" :disabled="!canPlay" @click="emit('play', 'stand')">Je reste</RpgButton>
        <RpgButton variant="gold" :icon="GLYPHS.dice" :disabled="!canPlay" data-sfx="none" @click="emit('play', 'one')">Un dé</RpgButton>
        <RpgButton variant="gold" :icon="GLYPHS.dice" :disabled="!canPlay" data-sfx="none" @click="emit('play', 'two')">Deux dés</RpgButton>
      </template>
      <template v-else>
        <RpgButton variant="slate" @click="emit('leave')">Quitter la table</RpgButton>
        <RpgButton variant="gold" :icon="GLYPHS.dice" @click="emit('again')">Rejouer</RpgButton>
      </template>
    </template>
  </WinFrame>
</template>

<style>
/* ── la mise ── */
.t21__setup {
  display: grid;
  gap: calc(var(--px-ui) * 6);
}

.t21__rules {
  display: grid;
  gap: calc(var(--px-ui) * 2);
  margin: 0;
  padding: 0 0 0 1.1em;
  color: var(--text-dim);
  font-size: 0.95rem;
  line-height: 1.35;
}

.t21__rules b {
  color: var(--text);
}

.t21__purses,
.t21__stakes {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: calc(var(--px-ui) * 4);
}

.t21__purses .rpg-chip {
  font-size: 0.95rem;
}

.t21__broke {
  margin: 0;
  color: var(--hp-hi);
  font-size: 1rem;
  text-align: center;
}

.t21__stake {
  display: inline-flex;
  align-items: center;
  gap: calc(var(--px-ui) * 3);
  min-width: 76px;
  min-height: 48px;
  justify-content: center;
  margin: 0;
  border: 0;
  border-radius: 0;
  padding: calc(var(--px-ui) * 3) calc(var(--px-ui) * 6);
  background: rgba(10, 6, 3, 0.5);
  box-shadow: inset 0 0 0 var(--px-ui) var(--wood-900);
  color: var(--text);
  font: 700 1.15rem/1 var(--font-ui);
  cursor: pointer;
}

.t21__stake img {
  width: 22px;
  height: 22px;
  image-rendering: pixelated;
}

.t21__stake:hover:not(:disabled) {
  background: rgba(40, 24, 10, 0.65);
}

.t21__stake.is-active {
  background: rgba(70, 44, 10, 0.8);
  box-shadow: inset 0 0 0 calc(var(--px-ui) * 1.5) var(--gold), 0 0 10px rgba(255, 200, 80, 0.35);
  color: var(--gold-hi);
}

.t21__stake:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.t21__stake:focus-visible {
  outline: var(--px-ui) solid var(--gold-glint);
  outline-offset: 2px;
}

/* ── le tapis : les deux camps côte à côte, rien ne bouge quand les dés tombent ── */
.t21 {
  --die: 58px;
  --pip: 10px;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: calc(var(--px-ui) * 5);
  padding: calc(var(--px-ui) * 7) calc(var(--px-ui) * 6);
  background-image:
    radial-gradient(ellipse 80% 70% at 50% 45%, rgba(86, 122, 70, 0.34), transparent 75%),
    linear-gradient(rgba(20, 34, 22, 0.55), rgba(20, 34, 22, 0.55));
}

.t21__vs {
  color: var(--gold);
  font: 700 1.5rem/1 var(--font-heading);
  text-shadow: var(--shadow-text);
}

.t21__side {
  display: grid;
  gap: calc(var(--px-ui) * 4);
  min-width: 0;
  padding: calc(var(--px-ui) * 4);
  box-shadow: inset 0 0 0 var(--px-ui) transparent;
  transition: opacity 200ms steps(3);
}

/* celui qui a la main : un liseré doré */
.t21__side.is-active {
  background: rgba(255, 210, 120, 0.06);
  box-shadow: inset 0 0 0 var(--px-ui) rgba(255, 205, 110, 0.7);
}

.t21__side.is-winner {
  background: rgba(120, 220, 120, 0.08);
  box-shadow: inset 0 0 0 var(--px-ui) var(--xp-hi), 0 0 16px rgba(140, 230, 120, 0.3);
}

.t21__side.is-loser {
  opacity: 0.6;
}

.t21__who {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: calc(var(--px-ui) * 3);
  min-height: 1.6rem;
}

.t21__who strong {
  min-width: 0;
  overflow: hidden;
  font-size: 1rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.t21__state {
  flex: none;
  padding: calc(var(--px-ui) * 1) calc(var(--px-ui) * 3);
  background: rgba(0, 0, 0, 0.45);
  box-shadow: inset 0 0 0 var(--px-ui) var(--gold);
  color: var(--gold-hi);
  font-size: 0.82rem;
  font-weight: 700;
  animation: duel-pop 0.3s steps(5) 1;
}

.t21__state.is-bust {
  box-shadow: inset 0 0 0 var(--px-ui) var(--hp-hi);
  color: var(--hp-hi);
}

.t21__state.is-21 {
  box-shadow: inset 0 0 0 var(--px-ui) var(--xp-hi);
  color: var(--xp-hi);
}

.t21__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: calc(var(--px-ui) * 4);
}

.t21__dice {
  display: flex;
  gap: calc(var(--px-ui) * 4);
  height: var(--die);
}

/* la place du second dé reste marquée quand on n'en lance qu'un */
.t21__die.is-empty {
  background: rgba(0, 0, 0, 0.28);
  box-shadow: inset 0 0 0 var(--px-ui) rgba(255, 255, 255, 0.08);
}

.t21__side--npc .t21__die:not(.is-empty) {
  background: #dcc9c1;
}

.t21__side--npc .t21__die i.is-on {
  background: var(--ink-accent);
}

.t21 .t21__die.is-landed {
  animation: duel-land 0.34s steps(7) 1;
}

.t21__total {
  flex: none;
  min-width: 2.6ch;
  color: var(--gold-hi);
  font: 700 2.2rem/1 var(--font-ui);
  text-align: right;
  text-shadow: var(--shadow-text);
}

.t21__total small {
  margin-left: 0.25em;
  color: var(--text-faint);
  font-size: 0.82rem;
  font-weight: 600;
}

.t21__total.is-set {
  animation: duel-pop 0.3s steps(5) 1;
}

.t21__side.is-bust .t21__total {
  color: var(--hp-hi);
}

/* la piste vers 21, avec le repère du 17 (là où le PNJ s'arrête) */
.t21__track {
  position: relative;
  height: calc(var(--px-ui) * 5);
  background: rgba(0, 0, 0, 0.5);
  box-shadow: inset 0 0 0 var(--px-ui) var(--wood-900);
}

.t21__track i {
  display: block;
  height: 100%;
  background: linear-gradient(#f2c14e, #c98a1b);
  transition: width 260ms steps(6);
}

.t21__side.is-bust .t21__track i {
  background: linear-gradient(#e46a5a, #a8322a);
}

.t21__mark {
  position: absolute;
  top: calc(var(--px-ui) * -2);
  bottom: calc(var(--px-ui) * -2);
  width: var(--px-ui);
  background: rgba(255, 255, 255, 0.55);
}

.t21__mark--17 {
  left: calc(17 / 21 * 100%);
}

.t21__history {
  display: flex;
  gap: 0.35em;
  height: 1.3rem;
  margin: 0;
  overflow: hidden;
  color: var(--text-dim);
  font-size: 0.86rem;
  line-height: 1.3rem;
  white-space: nowrap;
}

.t21__history-none {
  color: var(--text-faint);
}

/* ── sous le tapis : la mise, et une ligne qui dit où on en est (hauteur fixe) ── */
.t21__foot {
  display: grid;
  justify-items: center;
  gap: calc(var(--px-ui) * 3);
}

.t21__bet.rpg-chip {
  font-size: 0.95rem;
}

.t21__hint,
.t21__verdict {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: calc(var(--px-ui) * 4);
  min-height: 2.9rem;
  margin: 0;
  color: var(--text-dim);
  font-size: 0.95rem;
  line-height: 1.35;
  text-align: center;
}

.t21__verdict {
  animation: duel-pop 0.3s steps(5) 1;
}

.t21__verdict strong {
  font: 700 1.7rem/1.1 var(--font-heading);
  text-shadow: var(--shadow-text);
}

.t21__verdict.is-won strong {
  color: var(--xp-hi);
}

.t21__verdict.is-lost strong {
  color: var(--hp-hi);
}

.t21__verdict.is-draw strong {
  color: var(--gold-hi);
}

.t21__verdict .rpg-chip {
  font-size: 1rem;
}

.t21__verdict small {
  color: var(--text-dim);
  font-size: 0.9rem;
}

/* téléphone : les trois coups sur une seule rangée, de même largeur */
@media (max-width: 760px) {
  .t21-win--play .win__actions {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: calc(var(--px-ui) * 3);
  }

  .t21-win--play .win__actions > .rpg-btn {
    min-width: 0;
    padding-inline: calc(var(--px-ui) * 2);
    white-space: nowrap;
  }
}

/* téléphone tenu droit : les deux camps l'un sous l'autre, sur toute la largeur */
@media (max-width: 620px) {
  .t21 {
    --die: 50px;
    --pip: 9px;
    grid-template-columns: minmax(0, 1fr);
    gap: calc(var(--px-ui) * 2);
    padding: calc(var(--px-ui) * 4);
  }

  .t21__vs {
    justify-self: center;
    font-size: 1.1rem;
  }

  .t21__side {
    gap: calc(var(--px-ui) * 3);
    padding: calc(var(--px-ui) * 3);
  }

  .t21__total {
    font-size: 2rem;
  }

  .t21__hint,
  .t21__verdict {
    min-height: 3.9rem;
  }
}

/* petit téléphone tenu droit : dés plus petits, plus d'historique, pour que les boutons restent à l'écran */
@media (max-width: 620px) and (max-height: 720px) {
  .t21 {
    --die: 40px;
    --pip: 7px;
    padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 3);
  }

  .t21__side {
    gap: calc(var(--px-ui) * 2);
    padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 3);
  }

  .t21__history,
  .t21-win--play .win__sub,
  .t21-win--over .win__sub {
    display: none;
  }

  .t21__total {
    font-size: 1.7rem;
  }

  .t21__vs {
    font-size: 0.95rem;
    line-height: 0.9;
  }

  .t21__hint,
  .t21__verdict {
    min-height: 3.2rem;
    font-size: 0.9rem;
  }

  .t21__verdict strong {
    font-size: 1.35rem;
  }
}

/* téléphone couché : tout doit tenir sans défiler */
@media (max-height: 520px) {
  .t21-win--play .win__sub,
  .t21-win--over .win__sub {
    display: none;
  }

  .t21-win.win {
    gap: calc(var(--px-ui) * 3);
  }

  .t21__foot {
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    justify-items: start;
    gap: calc(var(--px-ui) * 5);
  }

  .t21 {
    --die: 40px;
    --pip: 7px;
    padding-block: calc(var(--px-ui) * 3);
  }

  .t21__side {
    gap: calc(var(--px-ui) * 2);
    padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 3);
  }

  .t21__total {
    font-size: 1.6rem;
  }

  .t21__history {
    display: none;
  }

  .t21__hint,
  .t21__verdict {
    min-height: 2.6rem;
  }

  .t21__verdict strong {
    font-size: 1.3rem;
  }

  .t21__rules {
    font-size: 0.86rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .t21__die,
  .t21__total,
  .t21__state,
  .t21__verdict {
    animation: none !important;
  }

  .t21__track i {
    transition: none;
  }
}
</style>
