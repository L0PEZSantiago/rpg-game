<script setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import RpgButton from '../components/RpgButton.vue'
import WinFrame from '../components/WinFrame.vue'
import { playSfx } from '../audio/sfx'
import { GLYPHS } from '../icons/glyphs'

/**
 * Défi aux dés (2d6 contre 2d6) sur un tapis de jeu.
 *
 * Le moteur a déjà tiré les dés quand `rolling` passe à vrai (`pending`) : ce
 * composant ne fait que la mise en scène. Les quatre dés culbutent, puis se
 * posent un par un (ceux du joueur, puis ceux de l'adversaire) ; une fois le
 * dernier posé, `settled` est émis et l'appelant fournit `result`.
 *
 *   pending : null | { playerDice: [a, b], npcDice: [c, d], playerRoll, npcRoll }
 *   result  : null | { won, playerRoll, npcRoll, playerDice, npcDice, gold, xp, penalty, claimed }
 */
const props = defineProps({
  npcName: { type: String, default: '' },
  playerName: { type: String, default: 'Toi' },
  rolling: { type: Boolean, default: false },
  pending: { type: Object, default: null },
  result: { type: Object, default: null },
  /** Ce que dit le parieur : son défi, à la place d'une notice. */
  line: { type: String, default: '' },
})

const emit = defineEmits(['roll', 'settled', 'claim', 'close'])

/** Points affichés pour chaque face, sur une grille 3 × 3. */
const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }
/** Instant (ms) où chaque dé se pose : joueur, joueur, adversaire, adversaire. */
const LANDINGS = [750, 1050, 1500, 1800]
const SETTLE_AT = 2250

const faces = reactive([0, 0, 0, 0])
const landed = reactive([false, false, false, false])
const tumbling = ref(false)
let tumbleTimer = null
let timeouts = []

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Le moteur ne donnait autrefois que les totaux : on retrouve deux dés plausibles. */
function split(total) {
  const first = Math.max(1, Math.min(6, Math.ceil(total / 2)))
  return [first, Math.max(1, Math.min(6, total - first))]
}

function finalFaces(source) {
  const player = source.playerDice ?? split(source.playerRoll ?? 2)
  const npc = source.npcDice ?? split(source.npcRoll ?? 2)
  return [player[0], player[1], npc[0], npc[1]]
}

function stop() {
  window.clearInterval(tumbleTimer)
  tumbleTimer = null
  timeouts.forEach((id) => window.clearTimeout(id))
  timeouts = []
  tumbling.value = false
}

function show(source) {
  finalFaces(source).forEach((face, index) => {
    faces[index] = face
    landed[index] = true
  })
}

function start() {
  stop()
  const target = finalFaces(props.pending ?? {})
  const quick = reducedMotion()
  landed.fill(false)
  tumbling.value = true
  let tick = 0
  const shuffle = () => {
    for (let index = 0; index < 4; index += 1) {
      if (landed[index]) continue
      let face = faces[index]
      while (face === faces[index]) face = 1 + Math.floor(Math.random() * 6)
      faces[index] = face
    }
    if (tick % 2 === 0) playSfx('dice')
    tick += 1
  }
  shuffle()
  tumbleTimer = window.setInterval(shuffle, 75)
  LANDINGS.forEach((at, index) => {
    timeouts.push(
      window.setTimeout(() => {
        faces[index] = target[index]
        landed[index] = true
        playSfx('dice')
      }, quick ? 120 : at),
    )
  })
  timeouts.push(
    window.setTimeout(() => {
      stop()
      emit('settled')
    }, quick ? 300 : SETTLE_AT),
  )
}

watch(
  () => props.rolling,
  (rolling) => {
    if (rolling) start()
  },
)

watch(
  () => props.result,
  (result) => {
    if (result) {
      stop()
      show(result)
    }
  },
  { immediate: true },
)

onBeforeUnmount(stop)

const sides = computed(() => {
  const done = Boolean(props.result)
  const total = (a, b) => (landed[a] && landed[b] ? faces[a] + faces[b] : null)
  return [
    { id: 'player', name: props.playerName, dice: [0, 1], total: total(0, 1), winner: done && props.result.won },
    { id: 'npc', name: props.npcName, dice: [2, 3], total: total(2, 3), winner: done && !props.result.won },
  ]
})
</script>

<template>
  <WinFrame :title="npcName" :icon="GLYPHS.dice" :sub="line ? `« ${line} »` : ''" @close="emit('close')">
    <div class="duel rpg-well-dark" :class="{ 'is-rolling': tumbling, 'is-over': result }">
      <template v-for="(side, sideIndex) in sides" :key="side.id">
        <span v-if="sideIndex === 1" class="duel__vs" aria-hidden="true">VS</span>
        <div class="duel__side" :class="[`duel__side--${side.id}`, { 'is-winner': side.winner, 'is-loser': result && !side.winner }]">
          <div class="duel__dice">
            <span
              v-for="index in side.dice"
              :key="index"
              class="duel__die"
              :class="{ 'is-blank': !faces[index], 'is-tumbling': tumbling && !landed[index], 'is-landed': landed[index] }"
              :style="{ '--i': index }"
            >
              <template v-if="faces[index]">
                <i v-for="cell in 9" :key="cell" :class="{ 'is-on': PIPS[faces[index]].includes(cell - 1) }"></i>
              </template>
              <b v-else>?</b>
            </span>
          </div>
          <strong class="duel__total" :class="{ 'is-set': side.total != null }" :aria-label="side.total != null ? `${side.name} : ${side.total}` : undefined">
            {{ side.total ?? '?' }}
          </strong>
          <small>{{ side.name }}</small>
        </div>
      </template>
    </div>

    <div v-if="!result" class="duel__stakes">
      <span class="rpg-chip duel__chip-win" v-tip="'En cas de victoire'">
        <img :src="GLYPHS.check" alt="" /><img src="/assets/Icons/gold_coin.png" alt="" />or + XP
      </span>
      <span class="rpg-chip duel__chip-lose" v-tip="'En cas de défaite'">
        <img :src="GLYPHS.cross" alt="" /><img src="/assets/Icons/gold_coin.png" alt="" />or perdu
      </span>
    </div>
    <div v-else class="duel__verdict" :class="result.won ? 'is-won' : 'is-lost'" aria-live="polite">
      <strong>{{ result.won ? 'Victoire !' : 'Défaite' }}</strong>
      <template v-if="result.won">
        <span class="rpg-chip"><img src="/assets/Icons/gold_coin.png" alt="" />+{{ result.gold }}</span>
        <span class="rpg-chip"><img :src="GLYPHS.up" alt="" />+{{ result.xp }} XP</span>
      </template>
      <span v-else class="rpg-chip"><img src="/assets/Icons/gold_coin.png" alt="" />−{{ result.penalty }}</span>
    </div>

    <template #actions>
      <template v-if="!result">
        <RpgButton variant="slate" :disabled="rolling" @click="emit('close')">Refuser</RpgButton>
        <RpgButton variant="gold" :icon="GLYPHS.dice" :disabled="rolling" data-sfx="none" @click="emit('roll')">
          {{ rolling ? 'Les dés roulent…' : 'Lancer les dés' }}
        </RpgButton>
      </template>
      <RpgButton v-else-if="result.won && !result.claimed" variant="gold" icon="/assets/Icons/gold_coin.png" @click="emit('claim')">
        Ramasser
      </RpgButton>
      <RpgButton v-else variant="gold" @click="emit('close')">Continuer</RpgButton>
    </template>
  </WinFrame>
</template>

<style>
/* le tapis de jeu */
.duel {
  --die: 68px;
  --pip: 12px;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  gap: calc(var(--px-ui) * 8);
  padding: calc(var(--px-ui) * 12) calc(var(--px-ui) * 6) calc(var(--px-ui) * 6);
  background-image:
    radial-gradient(ellipse 80% 70% at 50% 45%, rgba(86, 122, 70, 0.34), transparent 75%),
    linear-gradient(rgba(20, 34, 22, 0.55), rgba(20, 34, 22, 0.55));
  overflow: hidden;
}

.duel__side {
  display: grid;
  justify-items: center;
  gap: calc(var(--px-ui) * 3);
  min-width: 0;
  transition: opacity 200ms steps(3);
}

.duel__side small {
  max-width: calc(var(--die) * 2 + 12px);
  overflow: hidden;
  color: var(--text-dim);
  font-size: 0.95rem;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.duel__dice {
  display: flex;
  gap: calc(var(--px-ui) * 5);
  height: var(--die);
}

/* le dé : une tuile d'os biseautée au pixel, ses points en creux */
.duel__die {
  box-sizing: border-box;
  display: grid;
  grid-template: repeat(3, 1fr) / repeat(3, 1fr);
  place-items: center;
  width: var(--die);
  height: var(--die);
  padding: calc(var(--die) * 0.12);
  background: var(--parchment-hi);
  box-shadow:
    0 0 0 calc(var(--px-ui) * 2) var(--wood-900),
    inset calc(var(--px-ui) * 2) calc(var(--px-ui) * 2) 0 #fff6dc,
    inset calc(var(--px-ui) * -3) calc(var(--px-ui) * -3) 0 var(--parchment-lo),
    0 calc(var(--px-ui) * 4) 0 rgba(0, 0, 0, 0.5);
  color: var(--ink);
}

.duel__die i {
  width: var(--pip);
  height: var(--pip);
}

.duel__die i.is-on {
  background: var(--ink);
  box-shadow: inset calc(var(--px-ui) * -1) calc(var(--px-ui) * -1) 0 rgba(255, 255, 255, 0.22);
}

.duel__die b {
  grid-area: 1 / 1 / -1 / -1;
  font: 700 2.1rem/1 var(--font-ui);
  opacity: 0.45;
}

.duel__side--npc .duel__die {
  background: #dcc9c1;
}

.duel__side--npc .duel__die i.is-on {
  background: var(--ink-accent);
}

/* en l'air : le dé saute et tourne, chacun à son rythme */
.duel__die.is-tumbling {
  animation: duel-tumble 0.46s linear infinite;
  animation-delay: calc(var(--i) * -0.13s);
  box-shadow:
    0 0 0 calc(var(--px-ui) * 2) var(--wood-900),
    inset calc(var(--px-ui) * 2) calc(var(--px-ui) * 2) 0 #fff6dc,
    inset calc(var(--px-ui) * -3) calc(var(--px-ui) * -3) 0 var(--parchment-lo),
    0 calc(var(--px-ui) * 14) calc(var(--px-ui) * 3) rgba(0, 0, 0, 0.35);
}

/* il retombe : écrasement, rebond, repos */
.duel.is-rolling .duel__die.is-landed,
.duel.is-over .duel__die.is-landed {
  animation: duel-land 0.34s steps(7) 1;
}

.duel__total {
  min-width: 2ch;
  color: var(--text-faint);
  font: 700 1.9rem/1 var(--font-ui);
  text-align: center;
  text-shadow: var(--shadow-text);
}

.duel__total.is-set {
  color: var(--gold-hi);
  animation: duel-pop 0.3s steps(5) 1;
}

.duel__vs {
  align-self: center;
  color: var(--gold);
  font: 700 2rem/1.15 var(--font-heading);
  text-shadow: var(--shadow-text);
}

.duel__side.is-winner .duel__die {
  box-shadow:
    0 0 0 calc(var(--px-ui) * 2) var(--gold),
    inset calc(var(--px-ui) * 2) calc(var(--px-ui) * 2) 0 #fff6dc,
    inset calc(var(--px-ui) * -3) calc(var(--px-ui) * -3) 0 var(--parchment-lo),
    0 0 18px rgba(255, 200, 90, 0.75);
}

.duel__side.is-winner .duel__total {
  color: var(--xp-hi);
  animation: duel-win 0.6s steps(8) 2;
}

.duel__side.is-loser {
  opacity: 0.55;
}

.duel__stakes,
.duel__verdict {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: calc(var(--px-ui) * 4);
  margin: 0;
}

.duel__chip-win.rpg-chip {
  color: var(--xp-hi);
}

.duel__chip-lose.rpg-chip {
  color: var(--hp-hi);
}

.duel__verdict {
  animation: duel-pop 0.3s steps(5) 1;
}

.duel__verdict strong {
  font: 700 2rem/1.15 var(--font-heading);
  text-shadow: var(--shadow-text);
}

.duel__verdict.is-won strong {
  color: var(--xp-hi);
}

.duel__verdict.is-lost strong {
  color: var(--hp-hi);
}

.duel__verdict .rpg-chip {
  font-size: 1rem;
}

@keyframes duel-tumble {
  0% { translate: 0 0; rotate: 0deg; }
  25% { translate: 3px calc(var(--die) * -0.34); rotate: 90deg; }
  50% { translate: 0 calc(var(--die) * -0.46); rotate: 180deg; }
  75% { translate: -3px calc(var(--die) * -0.34); rotate: 270deg; }
  100% { translate: 0 0; rotate: 360deg; }
}

@keyframes duel-land {
  0% { translate: 0 calc(var(--die) * -0.3); rotate: -14deg; scale: 1.08; }
  40% { translate: 0 0; rotate: 4deg; scale: 1.14 0.86; }
  70% { translate: 0 calc(var(--die) * -0.07); rotate: -2deg; scale: 0.97 1.04; }
  100% { translate: 0 0; rotate: 0deg; scale: 1; }
}

@keyframes duel-pop {
  0% { scale: 0.5; opacity: 0; }
  70% { scale: 1.2; opacity: 1; }
  100% { scale: 1; opacity: 1; }
}

@keyframes duel-win {
  50% { scale: 1.25; }
}

@media (max-width: 760px), (max-height: 520px) {
  .duel {
    --die: 54px;
    --pip: 10px;
    gap: calc(var(--px-ui) * 4);
    padding: calc(var(--px-ui) * 9) calc(var(--px-ui) * 3) calc(var(--px-ui) * 4);
  }

  .duel__dice {
    gap: calc(var(--px-ui) * 4);
  }

  .duel__vs {
    font-size: 1.5rem;
  }
}

/* paysage bas (téléphone couché) : tout doit tenir sans défilement */
@media (max-height: 520px) {
  .duel {
    --die: 46px;
    --pip: 8px;
    padding-block: calc(var(--px-ui) * 6) calc(var(--px-ui) * 2);
  }

  .duel__total {
    font-size: 1.4rem;
  }

  .duel__verdict strong {
    font-size: 1.5rem;
  }
}

@media (max-width: 380px) {
  .duel {
    --die: 48px;
    --pip: 8px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .duel__die,
  .duel__total,
  .duel__verdict {
    animation: none !important;
  }
}
</style>
