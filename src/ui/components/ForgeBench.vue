<script setup>
import ItemSheet from './ItemSheet.vue'
import ItemSlot from './ItemSlot.vue'
import RpgButton from './RpgButton.vue'
import RpgCheckbox from './RpgCheckbox.vue'
import { GLYPHS } from '../icons/glyphs'

/**
 * Enclume : choisir une pièce d'équipement, l'améliorer (+1 à +5), puis la
 * transcender (rareté supérieure) une fois au maximum.
 *
 *   items   : Cases + { equipped, level }
 *   detail  : fiche de la pièce choisie (voir ItemSheet) ou null
 *   upgrade : null | { next, costs, rate, affordable, shard: null | { cost, stock, style, enabled }, bossShardsBack }
 *             (bossShardsBack : les éclats de boss qu'un échec rendrait)
 *   ascend  : null | { label, color, costs, rate, affordable }
 *   costs   : [{ key, icon? | style?, label, owned, needed, enough }]
 *   result  : null | { tone: 'good' | 'bad' | 'error', text, sub? }
 */
defineProps({
  items: { type: Array, required: true },
  selectedId: { type: String, default: null },
  detail: { type: Object, default: null },
  level: { type: Number, default: 0 },
  maxLevel: { type: Number, default: 5 },
  upgrade: { type: Object, default: null },
  ascend: { type: Object, default: null },
  result: { type: Object, default: null },
})

const useShard = defineModel('useShard', { type: Boolean, default: false })
const emit = defineEmits(['select', 'upgrade', 'ascend'])

function rateClass(rate) {
  return rate >= 1 ? 'is-sure' : rate >= 0.6 ? 'is-good' : 'is-risky'
}

function rateLabel(rate) {
  return rate >= 1 ? 'Sûr' : `${Math.round(rate * 100)} %`
}
</script>

<template>
  <div class="anvil">
    <section class="anvil__items rpg-well-dark rpg-scroll" aria-label="Équipement à travailler">
      <ItemSlot
        v-for="item in items"
        :key="item.id"
        :item="item"
        :selected="item.id === selectedId"
        :label="`${item.name}${item.level ? ` +${item.level}` : ''}${item.equipped ? ' (équipé)' : ''}`"
        v-tip="item.name"
        @click="emit('select', item.id)"
      >
        <span v-if="item.equipped" class="anvil__worn" aria-hidden="true">E</span>
        <span v-if="item.level" class="anvil__plus" :class="{ 'is-max': item.level >= maxLevel }" aria-hidden="true">+{{ item.level }}</span>
      </ItemSlot>
      <p v-if="!items.length" class="anvil__empty">Aucun équipement.</p>
    </section>

    <div v-if="detail" class="anvil__work">
      <ItemSheet :detail="detail" compact />

      <div class="anvil__levels" role="img" :aria-label="`Amélioration : +${level} sur +${maxLevel}`" v-tip="`Amélioration : +${level} / +${maxLevel}`">
        <i v-for="n in maxLevel" :key="n" class="anvil__pip" :class="{ 'is-on': n <= level, 'is-next': upgrade && n === level + 1 }">
          <b>+{{ n }}</b>
        </i>
      </div>

      <section v-if="upgrade" class="anvil__block">
        <header class="anvil__block-head">
          <img :src="GLYPHS.hammer" alt="" />
          <strong>Améliorer en +{{ upgrade.next }}</strong>
          <span class="rpg-chip anvil__rate" :class="rateClass(upgrade.rate)" v-tip="upgrade.rate >= 1 ? 'Réussite garantie' : `Chance de réussite — en cas d’échec, la pièce perd un niveau${upgrade.bossShardsBack ? ' ; les éclats de boss sont rendus' : ''}`">
            <img :src="GLYPHS.dice" alt="" />{{ rateLabel(upgrade.rate) }}
          </span>
        </header>
        <div class="anvil__costs" aria-label="Coût">
          <span v-for="cost in upgrade.costs" :key="cost.key" class="rpg-cost" :class="{ 'is-short': !cost.enough }" v-tip="`${cost.label} : ${cost.owned} / ${cost.needed}`">
            <img v-if="cost.icon" class="anvil__coin" :src="cost.icon" alt="" />
            <i v-else class="rpg-mat" :style="cost.style"></i>
            <b>{{ cost.owned }}</b>/{{ cost.needed }}
          </span>
        </div>
        <p v-if="upgrade.bossShardsBack" class="anvil__note">Échec : éclats de boss rendus.</p>
        <RpgCheckbox v-if="upgrade.shard" v-model="useShard" class="anvil__shard" :disabled="!upgrade.shard.enabled">
          <i class="rpg-mat" :style="upgrade.shard.style"></i>
          Protéger du recul · {{ upgrade.shard.stock }}/{{ upgrade.shard.cost }}
        </RpgCheckbox>
        <span class="anvil__go" v-tip="upgrade.affordable ? '' : 'Il manque de l’or ou des matériaux'">
          <RpgButton variant="gold" :icon="GLYPHS.hammer" :disabled="!upgrade.affordable" data-sfx="none" @click="emit('upgrade')">Améliorer</RpgButton>
        </span>
      </section>
      <p v-else-if="level >= maxLevel" class="anvil__max"><img :src="GLYPHS.star" alt="" />Amélioration maximale</p>

      <section v-if="ascend" class="anvil__block anvil__block--ascend" :style="{ '--ascend': ascend.color }">
        <header class="anvil__block-head">
          <img :src="GLYPHS.star" alt="" />
          <strong>Transcender : <span :style="{ color: ascend.color }">{{ ascend.label }}</span></strong>
          <span class="rpg-chip anvil__rate" :class="rateClass(ascend.rate)" v-tip="ascend.rate >= 1 ? 'Réussite garantie' : 'Chance de réussite — en cas d’échec, la rareté est conservée mais les matériaux sont perdus'">
            <img :src="GLYPHS.dice" alt="" />{{ rateLabel(ascend.rate) }}
          </span>
        </header>
        <div class="anvil__costs" aria-label="Coût">
          <span v-for="cost in ascend.costs" :key="cost.key" class="rpg-cost" :class="{ 'is-short': !cost.enough }" v-tip="`${cost.label} : ${cost.owned} / ${cost.needed}`">
            <img v-if="cost.icon" class="anvil__coin" :src="cost.icon" alt="" />
            <i v-else class="rpg-mat" :style="cost.style"></i>
            <b>{{ cost.owned }}</b>/{{ cost.needed }}
          </span>
          <span v-if="!ascend.costs.length" class="rpg-chip">Gratuit</span>
        </div>
        <span class="anvil__go" v-tip="ascend.affordable ? '' : 'Il manque de l’or ou des matériaux'">
          <RpgButton variant="gold" :icon="GLYPHS.star" :disabled="!ascend.affordable" data-sfx="none" @click="emit('ascend')">Transcender</RpgButton>
        </span>
      </section>

      <Transition name="anvil-toast">
        <p v-if="result" class="anvil__result" :class="`is-${result.tone}`" role="status">
          <img :src="result.tone === 'good' ? GLYPHS.check : GLYPHS.cross" alt="" />
          <span>{{ result.text }}<small v-if="result.sub">{{ result.sub }}</small></span>
        </p>
      </Transition>
    </div>
    <p v-else class="anvil__hint">Choisis une pièce d’équipement à travailler.</p>
  </div>
</template>

<style>
.anvil {
  --slot: clamp(46px, 5.6vw, 60px);
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
  align-items: start;
  gap: calc(var(--px-ui) * 6);
  min-width: 0;
  color: var(--text);
  font-family: var(--font-ui);
  text-align: left;
}

.anvil__items {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(var(--slot), 1fr));
  align-content: start;
  gap: calc(var(--px-ui) * 3);
  max-height: min(60dvh, 420px);
  min-height: calc(var(--slot) * 2 + var(--px-ui) * 12);
  overflow-y: auto;
}

.anvil__worn,
.anvil__plus {
  position: absolute;
  padding: 0 calc(var(--px-ui) * 2);
  font: 700 0.8rem/1.3 var(--font-ui);
}

.anvil__worn {
  top: calc(var(--px-ui) * -1);
  left: calc(var(--px-ui) * -1);
  background: var(--xp-lo);
  color: var(--xp-hi);
}

.anvil__plus {
  right: calc(var(--px-ui) * -1);
  bottom: calc(var(--px-ui) * -1);
  background: var(--wood-900);
  box-shadow: 0 0 0 var(--px-ui) var(--copper);
  color: var(--copper-hi, var(--text));
}

.anvil__plus.is-max {
  box-shadow: 0 0 0 var(--px-ui) var(--gold);
  color: var(--gold-hi);
}

.anvil.anvil .anvil__empty,
.anvil.anvil .anvil__hint {
  grid-column: 1 / -1;
  margin: 0;
  color: var(--text-faint);
  font-size: 1rem;
  line-height: 1.3;
}

.anvil.anvil .anvil__hint {
  grid-column: auto;
  align-self: center;
  padding: calc(var(--px-ui) * 8);
  text-align: center;
}

.anvil__work {
  position: relative;
  display: grid;
  gap: calc(var(--px-ui) * 5);
  min-width: 0;
}

/* ── jalons +1 … +5 ── */
.anvil__levels {
  display: flex;
  justify-content: center;
  gap: calc(var(--px-ui) * 5);
  padding: calc(var(--px-ui) * 2) 0;
}

.anvil__pip {
  position: relative;
  display: grid;
  place-items: center;
  width: calc(var(--px-ui) * 17);
  height: calc(var(--px-ui) * 17);
  background: var(--img-medallion-stone, var(--img-medallion)) center / 100% 100% no-repeat;
  image-rendering: pixelated;
  font-style: normal;
  filter: brightness(0.75);
}

.anvil__pip b {
  color: var(--text-faint);
  font: 700 0.86rem/1 var(--font-ui);
  text-shadow: 0 1px 0 #000;
}

.anvil__pip.is-on {
  background-image: var(--img-medallion-gold);
  filter: none;
}

.anvil__pip.is-on b {
  color: var(--gold-hi);
}

.anvil__pip.is-next {
  background-image: var(--img-medallion);
  filter: none;
  animation: anvil-next 1.2s steps(4) infinite;
}

.anvil__pip.is-next b {
  color: var(--gold-hi);
}

/* ── blocs d'action ── */
.anvil__block {
  display: grid;
  gap: calc(var(--px-ui) * 4);
  border: solid transparent;
  border-width: calc(var(--px-ui) * 4);
  border-image: var(--img-panel-inset) 4 fill / calc(var(--px-ui) * 4) / 0 repeat;
  padding: calc(var(--px-ui) * 3) calc(var(--px-ui) * 4) calc(var(--px-ui) * 4);
}

.anvil__block--ascend {
  box-shadow: 0 0 0 var(--px-ui) var(--ascend, var(--gold-lo)), 0 0 14px color-mix(in srgb, var(--ascend, var(--gold)) 40%, transparent);
}

.anvil__block-head {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 3);
  min-width: 0;
}

.anvil__block-head > img {
  width: calc(var(--px-ui) * 10);
  height: calc(var(--px-ui) * 10);
  flex: none;
  image-rendering: pixelated;
}

.anvil__block-head strong {
  flex: 1 1 auto;
  min-width: 0;
  color: var(--gold-hi);
  font-size: 1.05rem;
  line-height: 1.2;
}

.anvil__rate.rpg-chip {
  flex: none;
}

.anvil__rate.is-sure,
.anvil__rate.is-good {
  color: var(--xp-hi);
}

.anvil__rate.is-risky {
  color: var(--hp-hi);
}

.anvil__costs {
  display: flex;
  flex-wrap: wrap;
  gap: calc(var(--px-ui) * 3);
}

.anvil__coin {
  width: calc(var(--px-ui) * 10);
  height: calc(var(--px-ui) * 10);
  image-rendering: pixelated;
}

.anvil__shard .rpg-check__label {
  display: inline-flex;
  align-items: center;
  gap: calc(var(--px-ui) * 2);
  font-size: 0.95rem;
}

.anvil__note {
  margin: 0;
  color: var(--text-dim, var(--text));
  font-size: 0.9rem;
  line-height: 1.3;
}

.anvil__go {
  display: flex;
}

.anvil__go .rpg-btn {
  flex: 1 1 auto;
}

.anvil.anvil .anvil__max {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: calc(var(--px-ui) * 3);
  margin: 0;
  color: var(--gold-hi);
  font: 700 1rem/1.3 var(--font-ui);
}

.anvil__max img {
  width: calc(var(--px-ui) * 9);
  height: calc(var(--px-ui) * 9);
  image-rendering: pixelated;
}

/* ── résultat ── */
.anvil.anvil .anvil__result {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 4);
  margin: 0;
  padding: calc(var(--px-ui) * 3) calc(var(--px-ui) * 5);
  background: var(--wood-900);
  box-shadow: 0 0 0 var(--px-ui) currentColor;
  font: 700 1rem/1.25 var(--font-ui);
}

.anvil__result img {
  width: calc(var(--px-ui) * 10);
  height: calc(var(--px-ui) * 10);
  flex: none;
  image-rendering: pixelated;
}

.anvil__result small {
  display: block;
  color: var(--text-dim);
  font-size: 0.9rem;
  font-weight: 600;
}

.anvil__result.is-good {
  color: var(--xp-hi);
}

.anvil__result.is-bad,
.anvil__result.is-error {
  color: var(--hp-hi);
}

.anvil-toast-enter-active {
  animation: anvil-pop 260ms steps(4);
}

.anvil-toast-leave-active {
  transition: opacity 200ms steps(3);
}

.anvil-toast-leave-to {
  opacity: 0;
}

@keyframes anvil-pop {
  0% { scale: 0.8; opacity: 0; }
  60% { scale: 1.06; opacity: 1; }
  100% { scale: 1; }
}

@keyframes anvil-next {
  50% { filter: brightness(1.35) drop-shadow(0 0 6px rgba(255, 210, 110, 0.8)); }
}

@media (max-width: 760px) {
  .anvil {
    grid-template-columns: minmax(0, 1fr);
    gap: calc(var(--px-ui) * 5);
  }

  .anvil__items {
    max-height: calc(var(--slot) * 2 + var(--px-ui) * 12);
    min-height: 0;
  }

  .anvil__levels {
    gap: calc(var(--px-ui) * 3);
  }
}

@media (prefers-reduced-motion: reduce) {
  .anvil__pip.is-next,
  .anvil-toast-enter-active {
    animation: none;
  }
}
</style>
