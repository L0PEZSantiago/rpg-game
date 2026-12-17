<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import ItemSlot from './ItemSlot.vue'
import RpgButton from './RpgButton.vue'
import { GLYPHS } from '../icons/glyphs'
import { playSfx } from '../audio/sfx.js'

/**
 * La table d'enchantement : on choisit une pièce, on pose une pierre de refonte, les anciens bonus
 * s'effacent dans le cercle de runes et les nouveaux apparaissent.
 *
 *   items   : cases d'équipement à bonus aléatoires (+ `equipped`)      selectedId : celle qu'on travaille
 *   detail  : null | { id, name, color, rarity, icon, lines: [{ key, text }], canLock }
 *             canLock : la table sait garder un bonus (niveau 2) et la pièce peut en porter plusieurs
 *   stones  : [{ rarity, label, icon, color, owned, fits }] — `fits` : la pierre vaut pour cette pièce
 *   pending : null | [[textes], [textes]] — table de niveau 3 : les deux tirages, il reste à choisir
 *   result  : null | { seq, ok } — la réponse du moteur à la dernière refonte demandée
 *
 * La refonte se joue en trois temps : `cast` (les runes tournent vite, les anciens bonus se
 * défont — au moins CAST_MS, le temps de le voir), `reveal` (les nouveaux apparaissent), `idle`.
 */
const props = defineProps({
  items: { type: Array, required: true },
  selectedId: { type: String, default: null },
  detail: { type: Object, default: null },
  stones: { type: Array, default: () => [] },
  pending: { type: Array, default: null },
  result: { type: Object, default: null },
})

const emit = defineEmits(['select', 'reforge', 'choose'])

const CAST_MS = 1000
const REVEAL_MS = 1100

const phase = ref('idle')
/** Les bonus tels qu'ils étaient au moment de la refonte : ce sont eux qu'on voit se défaire. */
const ghost = ref([])
/** La couleur de la pierre posée : le cercle et la lueur la gardent jusqu'à la fin. */
const castColor = ref('')
const picked = ref('')
const lock = ref(null)

const usable = (stone) => stone.fits && stone.owned > 0
/** La pierre en main : celle qu'on a choisie si elle vaut encore, sinon la plus modeste qui convient. */
const armed = computed(() => (props.stones.find((stone) => stone.rarity === picked.value && usable(stone)) ?? props.stones.find(usable) ?? null))
const busy = computed(() => phase.value !== 'idle')
const choosing = computed(() => Boolean(props.pending) && phase.value !== 'cast')
const canCast = computed(() => Boolean(props.detail && armed.value) && !busy.value && !choosing.value)
const shown = computed(() => (phase.value === 'cast' ? ghost.value : props.detail?.lines ?? []))

// (un bonus gardé qui n'est plus sur la pièce, ou une autre pièce : on ne garde plus rien)
watch(() => [props.selectedId, props.detail?.canLock, (props.detail?.lines ?? []).map((line) => line.key).join(' ')], ([id], [before] = []) => {
  if (id !== before || !props.detail?.canLock || !props.detail.lines.some((line) => line.key === lock.value)) lock.value = null
})

let timers = []
let castAt = 0
function later(run, ms) {
  timers.push(setTimeout(run, ms))
}
function settle() {
  for (const timer of timers) clearTimeout(timer)
  timers = []
  phase.value = 'idle'
}

function toggleLock(key) {
  if (busy.value) return
  lock.value = lock.value === key ? null : key
  playSfx('tick')
}

function cast() {
  if (!canCast.value) return
  ghost.value = props.detail.lines.map((line) => ({ ...line }))
  castColor.value = armed.value.color
  phase.value = 'cast'
  castAt = performance.now()
  playSfx('fx-circle')
  emit('reforge', { stone: armed.value.rarity, lock: lock.value })
  // (sans réponse — la liaison est tombée — on ne reste pas figé)
  later(settle, 8000)
}

watch(() => props.result?.seq, () => {
  if (phase.value !== 'cast') return
  for (const timer of timers) clearTimeout(timer)
  timers = []
  const ok = Boolean(props.result?.ok)
  later(() => {
    if (!ok) return settle()
    phase.value = 'reveal'
    playSfx('sparkle')
    later(settle, REVEAL_MS)
  }, ok ? Math.max(0, CAST_MS - (performance.now() - castAt)) : 0)
})

function choose(index) {
  if (busy.value) return
  playSfx('equip')
  emit('choose', index)
}

onBeforeUnmount(() => {
  for (const timer of timers) clearTimeout(timer)
})
</script>

<template>
  <div class="ench" :class="`is-${phase}`" :style="{ '--stone': castColor || armed?.color || detail?.color || '#b98cff' }">
    <section class="ench__items rpg-well-dark rpg-scroll" aria-label="Pièces à refondre">
      <ItemSlot
        v-for="item in items"
        :key="item.id"
        :item="item"
        :selected="item.id === selectedId"
        :label="`${item.name}${item.equipped ? ' (équipé)' : ''}`"
        v-tip="item.name"
        @click="!busy && emit('select', item.id)"
      >
        <span v-if="item.equipped" class="ench__worn" aria-hidden="true">E</span>
      </ItemSlot>
      <p v-if="!items.length" class="ench__empty">Aucune pièce épique ou plus rare.</p>
    </section>

    <div v-if="detail" class="ench__work">
      <div class="ench__top">
        <div class="ench__altar" aria-hidden="true">
          <i class="ench__glow"></i>
          <i class="ench__ring"></i>
          <i class="ench__ring ench__ring--back"></i>
          <ItemSlot as="span" :item="detail" class="ench__piece" />
          <i v-for="n in 6" :key="n" class="ench__spark" :style="{ '--turn': `${n * 60}deg`, '--wait': `${n * 70}ms` }"></i>
        </div>

        <div class="ench__sheet">
          <strong class="ench__name" :style="{ color: detail.color }">{{ detail.name }}</strong>

          <div v-if="choosing" class="ench__rolls" role="group" aria-label="Deux tirages : lequel garder ?">
            <button
              v-for="(roll, index) in pending"
              :key="index"
              type="button"
              class="ench__roll"
              :style="{ '--wait': `${index * 160}ms` }"
              :disabled="busy"
              :aria-label="`Garder le tirage ${index + 1} : ${roll.join(', ') || 'aucun bonus'}`"
              data-sfx="none"
              @click="choose(index)"
            >
              <b class="ench__roll-n">{{ index + 1 }}</b>
              <ul>
                <li v-for="text in roll" :key="text">{{ text }}</li>
                <li v-if="!roll.length">Aucun bonus</li>
              </ul>
              <span class="ench__keep"><img :src="GLYPHS.check" alt="" />Garder</span>
            </button>
          </div>

          <ul v-else class="ench__lines" aria-label="Bonus de la pièce" aria-live="polite">
            <li v-for="(line, index) in shown" :key="`${phase === 'cast' ? 'avant' : 'apres'}-${line.key}`" :style="{ '--wait': `${index * 120}ms` }" :class="{ 'is-kept': lock === line.key }">
              <button
                v-if="detail.canLock"
                type="button"
                class="ench__line ench__line--lock"
                :aria-pressed="lock === line.key"
                :aria-label="lock === line.key ? `Ne plus garder : ${line.text}` : `Garder ce bonus : ${line.text}`"
                :disabled="busy"
                data-sfx="none"
                @click="toggleLock(line.key)"
              >
                <img :src="GLYPHS.lock" alt="" />
                <span>{{ line.text }}</span>
              </button>
              <span v-else class="ench__line">{{ line.text }}</span>
            </li>
            <li v-if="!shown.length"><span class="ench__line ench__line--none">Aucun bonus</span></li>
          </ul>
        </div>
      </div>

      <div v-if="!choosing" class="ench__cast">
        <div class="ench__stones" role="group" aria-label="Pierres de refonte">
          <button
            v-for="stone in stones"
            :key="stone.rarity"
            type="button"
            class="ench__stone"
            :class="{ 'is-armed': armed?.rarity === stone.rarity, 'is-none': stone.owned < 1, 'is-low': !stone.fits }"
            :style="{ '--rarity': stone.color }"
            :disabled="!usable(stone) || busy"
            :aria-pressed="armed?.rarity === stone.rarity"
            :aria-label="`${stone.label} : ${stone.owned}${stone.fits ? '' : ' (trop faible pour cette pièce)'}`"
            v-tip="stone.fits ? stone.label : `${stone.label} : trop faible pour cette pièce`"
            data-sfx="tick"
            @click="picked = stone.rarity"
          >
            <img :src="stone.icon" alt="" />
            <b>{{ stone.owned }}</b>
          </button>
        </div>
        <RpgButton class="ench__go" variant="gold" :icon="armed?.icon ?? stones[0]?.icon" :disabled="!canCast" data-sfx="none" @click="cast">Refondre</RpgButton>
      </div>
    </div>
    <p v-else-if="items.length" class="ench__hint">Choisis une pièce à refondre.</p>
  </div>
</template>

<style>
.ench {
  --slot: clamp(46px, 5.6vw, 60px);
  --altar: clamp(120px, 14vw, 168px);
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr);
  align-items: start;
  align-content: start;
  gap: calc(var(--px-ui) * 6);
  min-width: 0;
  color: var(--text);
  font-family: var(--font-ui);
  text-align: left;
}

.ench__items {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(var(--slot), 1fr));
  align-content: start;
  gap: calc(var(--px-ui) * 3);
  max-height: min(60dvh, 420px);
  min-height: calc(var(--slot) * 2 + var(--px-ui) * 12);
  overflow-y: auto;
}

.ench__worn {
  position: absolute;
  top: calc(var(--px-ui) * -1);
  left: calc(var(--px-ui) * -1);
  padding: 0 calc(var(--px-ui) * 2);
  background: var(--xp-lo);
  color: var(--xp-hi);
  font: 700 0.8rem/1.3 var(--font-ui);
}

.ench.ench .ench__empty,
.ench.ench .ench__hint {
  grid-column: 1 / -1;
  margin: 0;
  color: var(--text-faint);
  font-size: 1rem;
  line-height: 1.3;
}

.ench.ench .ench__hint {
  grid-column: auto;
  align-self: center;
  padding: calc(var(--px-ui) * 8);
  text-align: center;
}

.ench__work {
  display: grid;
  gap: calc(var(--px-ui) * 5);
  min-width: 0;
}

.ench__top {
  display: grid;
  grid-template-columns: var(--altar) minmax(0, 1fr);
  align-items: center;
  gap: calc(var(--px-ui) * 6);
  min-width: 0;
}

/* ── le cercle de runes, la pièce au milieu ── */
.ench__altar {
  position: relative;
  display: grid;
  place-items: center;
  width: var(--altar);
  aspect-ratio: 1;
  /* un disque de nuit sous les runes : elles s'y lisent, quelle que soit la couleur de la pierre */
  border-radius: 50%;
  background: radial-gradient(closest-side, #1c1433 0 52%, #0d0919 53% 97%, transparent 98%);
  box-shadow: 0 0 0 var(--px-ui) color-mix(in srgb, var(--stone) 40%, #000);
}

.ench__altar > * {
  grid-area: 1 / 1;
}

.ench__ring {
  width: 100%;
  height: 100%;
  background: var(--stone);
  -webkit-mask: url('/assets/sprites/camp/rune_ring.svg') center / 100% 100% no-repeat;
  mask: url('/assets/sprites/camp/rune_ring.svg') center / 100% 100% no-repeat;
  image-rendering: pixelated;
  opacity: 0.9;
  filter: drop-shadow(0 0 3px color-mix(in srgb, var(--stone) 70%, transparent));
  animation: ench-turn 16s steps(96) infinite;
}

/* (le même cercle, plus pâle, à contresens : les runes semblent glisser les unes sur les autres) */
.ench__ring--back {
  width: 78%;
  height: 78%;
  background: #fff6d8;
  opacity: 0.22;
  animation-direction: reverse;
  animation-duration: 24s;
}

.ench__glow {
  width: 62%;
  height: 62%;
  border-radius: 50%;
  background: radial-gradient(closest-side, color-mix(in srgb, var(--stone) 70%, transparent), transparent);
  opacity: 0.35;
  animation: ench-breathe 2.4s steps(6) infinite alternate;
}

.ench__piece.rpg-slot {
  width: 42%;
  z-index: 1;
}

.ench__spark {
  width: calc(var(--px-ui) * 2);
  height: calc(var(--px-ui) * 2);
  background: #fff6d8;
  box-shadow: 0 0 6px 2px var(--stone);
  opacity: 0;
  rotate: var(--turn);
}

/* la refonte : les runes s'emballent, la lueur enfle, des étincelles filent vers la pièce */
.ench.is-cast .ench__ring {
  opacity: 1;
  animation-duration: 1.1s;
  animation-timing-function: steps(24);
  filter: drop-shadow(0 0 6px var(--stone));
}

.ench.is-cast .ench__ring--back {
  opacity: 0.6;
  animation-duration: 0.8s;
}

.ench.is-cast .ench__glow {
  opacity: 0.95;
  animation: ench-swell 0.5s steps(5) infinite alternate;
}

.ench.is-cast .ench__spark {
  animation: ench-spark-in 0.5s steps(6) var(--wait) infinite;
}

.ench.is-cast .ench__piece {
  animation: ench-shake 0.18s steps(2) infinite;
}

/* les nouveaux bonus : un éclat, les étincelles repartent vers le dehors */
.ench.is-reveal .ench__glow {
  animation: ench-burst 0.7s steps(8) both;
}

.ench.is-reveal .ench__ring {
  opacity: 1;
  filter: drop-shadow(0 0 8px var(--stone));
}

.ench.is-reveal .ench__spark {
  animation: ench-spark-out 0.7s steps(8) var(--wait) both;
}

.ench.is-reveal .ench__piece {
  animation: ench-pop 0.5s steps(6) both;
}

/* ── le nom et les bonus ── */
.ench__sheet {
  display: grid;
  gap: calc(var(--px-ui) * 3);
  min-width: 0;
}

.ench__name {
  font: 700 1.15rem/1.2 var(--font-ui);
  text-shadow: var(--shadow-text);
  overflow-wrap: anywhere;
}

.ench.ench .ench__lines {
  display: grid;
  gap: calc(var(--px-ui) * 2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.ench__line {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 3);
  box-sizing: border-box;
  width: 100%;
  min-height: calc(var(--px-ui) * 16);
  margin: 0;
  border: solid transparent;
  border-width: calc(var(--px-ui) * 3);
  border-image: var(--img-panel-inset) 4 fill / calc(var(--px-ui) * 3) / 0 repeat;
  border-radius: 0;
  padding: calc(var(--px-ui) * 1) calc(var(--px-ui) * 3);
  background: none;
  box-shadow: none;
  color: var(--text);
  font: 600 1rem/1.25 var(--font-ui);
  text-align: left;
}

.ench__line--none {
  color: var(--text-faint);
}

.ench .ench__line--lock {
  cursor: pointer;
}

.ench__line--lock img {
  width: calc(var(--px-ui) * 9);
  height: calc(var(--px-ui) * 9);
  flex: none;
  image-rendering: pixelated;
  opacity: 0.3;
  filter: grayscale(1);
}

.ench .ench__line--lock[aria-pressed='true'] {
  box-shadow: 0 0 0 var(--px-ui) var(--gold), 0 0 10px rgba(255, 210, 110, 0.45);
  color: var(--gold-hi);
}

.ench__line--lock[aria-pressed='true'] img {
  opacity: 1;
  filter: none;
}

.ench .ench__line--lock:disabled {
  cursor: default;
}

/* les anciens bonus se défont (pas celui qu'on garde) ; les nouveaux arrivent un à un */
.ench.is-cast .ench__lines li:not(.is-kept) .ench__line {
  animation: ench-undo 1s steps(10) var(--wait) both;
}

.ench.is-reveal .ench__lines li:not(.is-kept) .ench__line {
  animation: ench-write 0.45s steps(6) var(--wait) both;
}

/* ── deux tirages : lequel garder ── */
.ench__rolls {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: calc(var(--px-ui) * 4);
}

.ench .ench__roll {
  position: relative;
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  gap: calc(var(--px-ui) * 3);
  margin: 0;
  border: solid transparent;
  border-width: calc(var(--px-ui) * 4);
  border-image: var(--img-panel-inset) 4 fill / calc(var(--px-ui) * 4) / 0 repeat;
  border-radius: 0;
  padding: calc(var(--px-ui) * 3) calc(var(--px-ui) * 3) calc(var(--px-ui) * 2);
  background: none;
  box-shadow: 0 0 0 var(--px-ui) color-mix(in srgb, var(--stone) 55%, #000);
  color: var(--text);
  font: 600 1rem/1.3 var(--font-ui);
  text-align: left;
  cursor: pointer;
}

.ench .ench__roll:hover,
.ench .ench__roll:focus-visible {
  box-shadow: 0 0 0 var(--px-ui) var(--gold), 0 0 12px rgba(255, 210, 110, 0.5);
}

.ench.is-reveal .ench__roll {
  animation: ench-write 0.5s steps(6) var(--wait) both;
}

.ench__roll ul {
  display: grid;
  align-content: start;
  gap: calc(var(--px-ui) * 1);
  margin: 0;
  padding: 0 calc(var(--px-ui) * 10) 0 0;
  list-style: none;
  overflow-wrap: anywhere;
}

.ench__roll-n {
  position: absolute;
  top: calc(var(--px-ui) * -2);
  right: calc(var(--px-ui) * -2);
  display: grid;
  place-items: center;
  width: calc(var(--px-ui) * 11);
  height: calc(var(--px-ui) * 11);
  background: var(--wood-900);
  box-shadow: 0 0 0 var(--px-ui) var(--gold-lo);
  color: var(--gold-hi);
  font: 700 1rem/1 var(--font-ui);
}

.ench__keep {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: calc(var(--px-ui) * 2);
  padding: calc(var(--px-ui) * 1) 0;
  background: rgba(0, 0, 0, 0.35);
  color: var(--gold-hi);
  font: 700 0.95rem/1.3 var(--font-ui);
}

.ench__keep img {
  width: calc(var(--px-ui) * 7);
  height: calc(var(--px-ui) * 7);
  image-rendering: pixelated;
}

/* ── les pierres et le geste ── */
.ench__cast {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: calc(var(--px-ui) * 4);
}

.ench__stones {
  display: flex;
  gap: calc(var(--px-ui) * 3);
}

.ench .ench__stone {
  position: relative;
  display: grid;
  place-items: center;
  width: calc(var(--px-ui) * 26);
  height: calc(var(--px-ui) * 24);
  margin: 0;
  border: solid transparent;
  border-width: calc(var(--px-ui) * 3);
  border-image: var(--img-panel-inset) 4 fill / calc(var(--px-ui) * 3) / 0 repeat;
  border-radius: 0;
  padding: 0;
  background: none;
  box-shadow: 0 0 0 var(--px-ui) color-mix(in srgb, var(--rarity) 45%, #000);
  cursor: pointer;
}

.ench__stone img {
  width: 76%;
  image-rendering: pixelated;
}

.ench__stone b {
  position: absolute;
  right: calc(var(--px-ui) * -2);
  bottom: calc(var(--px-ui) * -2);
  min-width: calc(var(--px-ui) * 8);
  padding: 0 calc(var(--px-ui) * 1);
  background: var(--wood-900);
  box-shadow: 0 0 0 var(--px-ui) var(--rarity);
  color: var(--text);
  font: 700 0.86rem/1.35 var(--font-ui);
  text-align: center;
}

.ench .ench__stone.is-armed {
  box-shadow: 0 0 0 calc(var(--px-ui) * 2) var(--rarity), 0 0 12px var(--rarity);
}

.ench .ench__stone.is-armed img {
  animation: ench-bob 1s steps(4) infinite alternate;
}

.ench .ench__stone:disabled {
  cursor: default;
}

.ench__stone.is-none img,
.ench__stone.is-low img {
  opacity: 0.3;
  filter: grayscale(0.8);
}

.ench__stone.is-none b {
  color: var(--text-faint);
  box-shadow: 0 0 0 var(--px-ui) #000;
}

@keyframes ench-turn {
  to { rotate: 360deg; }
}

@keyframes ench-breathe {
  to { opacity: 0.55; scale: 1.12; }
}

@keyframes ench-swell {
  from { scale: 1; }
  to { scale: 1.5; }
}

@keyframes ench-burst {
  0% { opacity: 1; scale: 0.6; }
  40% { opacity: 1; scale: 2; filter: brightness(1.8); }
  100% { opacity: 0.35; scale: 1; }
}

@keyframes ench-shake {
  50% { translate: var(--px-ui) calc(var(--px-ui) * -1); }
}

@keyframes ench-pop {
  0% { scale: 0.8; filter: brightness(2.6); }
  60% { scale: 1.14; filter: brightness(1.5); }
  100% { scale: 1; filter: none; }
}

@keyframes ench-spark-in {
  0% { opacity: 0; translate: 0 calc(var(--altar) * -0.48); }
  30% { opacity: 1; }
  100% { opacity: 0; translate: 0 0; }
}

@keyframes ench-spark-out {
  0% { opacity: 1; translate: 0 0; }
  100% { opacity: 0; translate: 0 calc(var(--altar) * -0.6); }
}

@keyframes ench-undo {
  0% { opacity: 1; filter: none; }
  30% { opacity: 1; filter: brightness(1.8); color: var(--stone); }
  100% { opacity: 0; filter: blur(2px) brightness(2); letter-spacing: 0.3em; color: var(--stone); }
}

@keyframes ench-write {
  0% { opacity: 0; translate: 0 calc(var(--px-ui) * 4); filter: brightness(2.4); }
  100% { opacity: 1; translate: 0 0; filter: none; }
}

@keyframes ench-bob {
  to { translate: 0 calc(var(--px-ui) * -1); }
}

@media (max-width: 760px) {
  .ench {
    --slot: 44px;
    --altar: 104px;
    grid-template-columns: minmax(0, 1fr);
    gap: calc(var(--px-ui) * 4);
  }

  .ench__items {
    max-height: calc(var(--slot) * 2 + var(--px-ui) * 12);
    min-height: 0;
  }

  .ench__work {
    gap: calc(var(--px-ui) * 4);
  }

  .ench__top {
    gap: calc(var(--px-ui) * 4);
  }

  /* (deux cartes côte à côte couperaient les mots : l'une sous l'autre) */
  .ench__rolls {
    grid-template-columns: minmax(0, 1fr);
  }

  .ench__cast {
    gap: calc(var(--px-ui) * 3);
  }

  .ench .ench__stone {
    width: calc(var(--px-ui) * 22);
    height: calc(var(--px-ui) * 20);
  }
}

/* Téléphone couché : peu de hauteur. Les pierres et le geste passent dans une colonne à droite des bonus,
   pour rester sous les yeux sans faire défiler le cadre. */
@media (max-height: 520px) and (orientation: landscape) {
  .ench {
    --slot: 40px;
    --altar: 72px;
    grid-template-columns: minmax(0, 0.5fr) minmax(0, 2fr);
    gap: calc(var(--px-ui) * 4);
  }

  .ench__items {
    max-height: calc(var(--slot) * 3 + var(--px-ui) * 16);
    min-height: 0;
  }

  .ench__work {
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
    gap: calc(var(--px-ui) * 4);
  }

  .ench__top {
    gap: calc(var(--px-ui) * 3);
  }

  .ench__sheet,
  .ench.ench .ench__lines {
    gap: calc(var(--px-ui) * 1);
  }

  .ench__name {
    font-size: 1rem;
  }

  .ench__line {
    min-height: calc(var(--px-ui) * 12);
    padding-block: 0;
  }

  .ench__cast {
    flex-direction: column;
    align-items: stretch;
    gap: calc(var(--px-ui) * 3);
  }

  .ench__stones {
    display: grid;
    grid-template-columns: repeat(2, auto);
    justify-content: center;
    gap: calc(var(--px-ui) * 3);
  }

  .ench .ench__stone {
    width: calc(var(--px-ui) * 22);
    height: calc(var(--px-ui) * 19);
  }
}

@media (prefers-reduced-motion: reduce) {
  .ench__ring,
  .ench__glow,
  .ench__spark,
  .ench__piece,
  .ench__line,
  .ench__roll,
  .ench__stone img {
    animation: none !important;
  }
}
</style>
