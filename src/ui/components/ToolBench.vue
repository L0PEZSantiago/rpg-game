<script setup>
import RpgButton from './RpgButton.vue'
import { GLYPHS } from '../icons/glyphs'

/**
 * Établi : la ceinture d'outils (les fabriquer, les passer au rang suivant) et les bombes.
 *
 *   tools : [{ id, label, icon, tier, maxTier, works, next }]
 *     works : [{ key, name, style, now, next }]  — le temps que demande chaque ressource (en secondes), maintenant et au rang suivant
 *     next  : null | { label, icon, costs, affordable, forge }  — forge : le niveau de forge qu'il faut (0 : celle du campement suffit)
 *   bomb  : null | { count, icon, costs, affordable, batch }  — batch : le nombre de bombes par fabrication
 *   costs : [{ key, icon? | style?, label, owned, needed, enough }]
 *   flash : l'identifiant de ce qui vient d'être forgé (un outil, ou 'bomb') : sa carte s'illumine
 */
defineProps({
  tools: { type: Array, required: true },
  bomb: { type: Object, default: null },
  flash: { type: String, default: '' },
})

const emit = defineEmits(['upgrade', 'bomb'])

/** Un temps en secondes, à la française : 4,5. */
function secs(value) {
  return String(value).replace('.', ',')
}

function workTip(work) {
  const now = work.now == null ? '' : `${secs(work.now)} s de récolte`
  if (work.next == null || work.next === work.now) return `${work.name} : ${now}`
  return `${work.name} : ${now ? `${now}, ` : ''}${secs(work.next)} s au rang suivant`
}
</script>

<template>
  <div class="tbench rpg-scroll">
    <article v-for="tool in tools" :key="tool.id" class="tbench__card rpg-well-dark" :class="{ 'is-missing': !tool.tier, 'is-forged': flash === tool.id }">
      <header class="tbench__head">
        <span class="tbench__icon"><img :src="tool.icon" alt="" /></span>
        <strong class="tbench__name">{{ tool.label }}</strong>
        <span class="tbench__pips" role="img" :aria-label="`Rang ${tool.tier} sur ${tool.maxTier}`" v-tip="`Rang ${tool.tier} / ${tool.maxTier}`">
          <i v-for="n in tool.maxTier" :key="n" :class="{ 'is-on': n <= tool.tier, 'is-next': tool.next && n === tool.tier + 1 }"></i>
        </span>
      </header>

      <div class="tbench__works">
        <span v-for="work in tool.works" :key="work.key" class="rpg-chip tbench__work" v-tip="workTip(work)">
          <i class="rpg-mat" :style="work.style"></i>
          <b v-if="work.now != null">{{ secs(work.now) }}</b>
          <template v-if="work.next != null && work.next !== work.now">
            <img class="tbench__arrow" :src="GLYPHS.up" alt="" /><b class="is-up">{{ secs(work.next) }}</b>
          </template>
          s
        </span>
      </div>

      <template v-if="tool.next">
        <div class="tbench__costs" aria-label="Coût">
          <span v-for="cost in tool.next.costs" :key="cost.key" class="rpg-cost" :class="{ 'is-short': !cost.enough }" v-tip="`${cost.label} : ${cost.owned} / ${cost.needed}`">
            <i class="rpg-mat" :style="cost.style"></i>
            <b>{{ cost.owned }}</b>/{{ cost.needed }}
          </span>
        </div>
        <p v-if="tool.next.forge" class="tbench__locked" v-tip="`${tool.next.label} : il faut une forge de niveau ${tool.next.forge}`">
          <img :src="GLYPHS.lock" alt="" />Forge
          <span class="tbench__lockpips" role="img" :aria-label="`niveau ${tool.next.forge}`"><i v-for="n in tool.next.forge" :key="n"></i></span>
        </p>
        <span v-else class="tbench__go" v-tip="tool.next.affordable ? tool.next.label : 'Il manque des matériaux'">
          <RpgButton variant="gold" :icon="GLYPHS.hammer" :disabled="!tool.next.affordable" data-sfx="none" @click="emit('upgrade', tool.id)">
            {{ tool.tier ? 'Améliorer' : 'Fabriquer' }}
          </RpgButton>
        </span>
      </template>
      <p v-else class="tbench__max"><img :src="GLYPHS.star" alt="" />Rang maximal</p>
    </article>

    <article v-if="bomb" class="tbench__card rpg-well-dark" :class="{ 'is-forged': flash === 'bomb' }">
      <header class="tbench__head">
        <span class="tbench__icon"><img :src="bomb.icon" alt="" /></span>
        <strong class="tbench__name">Bombe</strong>
        <span class="rpg-chip tbench__stock" v-tip="`Bombes à la ceinture : ${bomb.count}`">×{{ bomb.count }}</span>
      </header>
      <div class="tbench__costs" aria-label="Coût">
        <span v-for="cost in bomb.costs" :key="cost.key" class="rpg-cost" :class="{ 'is-short': !cost.enough }" v-tip="`${cost.label} : ${cost.owned} / ${cost.needed}`">
          <i class="rpg-mat" :style="cost.style"></i>
          <b>{{ cost.owned }}</b>/{{ cost.needed }}
        </span>
      </div>
      <span class="tbench__go" v-tip="bomb.affordable ? '' : 'Il manque des matériaux'">
        <RpgButton variant="gold" :icon="GLYPHS.hammer" :disabled="!bomb.affordable" data-sfx="none" @click="emit('bomb')">
          Fabriquer{{ bomb.batch > 1 ? ` ×${bomb.batch}` : '' }}
        </RpgButton>
      </span>
    </article>
  </div>
</template>

<style>
.tbench {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(13.5rem, 1fr));
  align-items: stretch;
  /* (les cartes gardent leur hauteur : elles ne s'étirent pas pour remplir le cadre) */
  align-content: start;
  gap: calc(var(--px-ui) * 5);
  min-width: 0;
  color: var(--text);
  font-family: var(--font-ui);
  text-align: left;
}

/* une carte seule (l'atelier d'artificier) ne s'étire pas sur toute la largeur */
.tbench:has(> .tbench__card:only-child) {
  grid-template-columns: minmax(0, 26rem);
}

.tbench__card {
  position: relative;
  display: grid;
  grid-template-rows: auto auto 1fr auto;
  align-content: start;
  gap: calc(var(--px-ui) * 4);
  min-width: 0;
  padding: calc(var(--px-ui) * 5);
}

.tbench__head {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  grid-template-areas: 'icon name' 'icon pips';
  align-items: center;
  gap: calc(var(--px-ui) * 1) calc(var(--px-ui) * 5);
}

.tbench__icon {
  grid-area: icon;
  display: grid;
  place-items: center;
  width: calc(var(--px-ui) * 28);
  height: calc(var(--px-ui) * 28);
  background: var(--wood-900);
  box-shadow: 0 0 0 var(--px-ui) var(--gold-lo), 0 0 0 calc(var(--px-ui) * 2) #000;
}

.tbench__icon img {
  width: 82%;
  height: 82%;
  image-rendering: pixelated;
}

.tbench__card.is-missing .tbench__icon img {
  filter: grayscale(1) brightness(0.5);
  opacity: 0.75;
}

.tbench__name {
  grid-area: name;
  align-self: end;
  color: var(--gold-hi);
  font: 700 1.08rem/1.15 var(--font-ui);
  text-shadow: var(--shadow-text);
}

.tbench__pips,
.tbench__stock {
  grid-area: pips;
  align-self: start;
  justify-self: start;
}

.tbench__pips {
  display: inline-flex;
  gap: calc(var(--px-ui) * 2);
}

.tbench__pips i {
  width: calc(var(--px-ui) * 7);
  height: calc(var(--px-ui) * 4);
  background: var(--wood-900);
  box-shadow: 0 0 0 var(--px-ui) #000;
}

.tbench__pips i.is-on {
  background: var(--gold-hi);
}

.tbench__pips i.is-next {
  background: var(--xp-lo);
  animation: tbench-next 1.2s steps(4) infinite;
}

.tbench__stock {
  font: 700 1rem/1.2 var(--font-ui);
}

.tbench__works,
.tbench__costs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: calc(var(--px-ui) * 3);
}

.tbench__work {
  display: inline-flex;
  align-items: center;
  gap: calc(var(--px-ui) * 2);
  font: 700 0.92rem/1.2 var(--font-ui);
}

.tbench__work b.is-up {
  color: var(--xp-hi);
}

.tbench__arrow {
  width: calc(var(--px-ui) * 6);
  height: calc(var(--px-ui) * 6);
  rotate: 90deg;
  image-rendering: pixelated;
}

.tbench__costs {
  align-self: end;
}

.tbench__go {
  display: grid;
}

.tbench .tbench__max {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 3);
  align-self: end;
  margin: 0;
  color: var(--gold-hi);
  font: 700 0.95rem/1.2 var(--font-ui);
}

.tbench__max img {
  width: calc(var(--px-ui) * 9);
  height: calc(var(--px-ui) * 9);
  image-rendering: pixelated;
}

/* l'outil sort de la forge : sa carte s'illumine, l'icône bondit */
/* le rang suivant attend une meilleure forge */
.tbench__locked {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 3);
  margin: 0;
  color: var(--text-dim);
  font: 700 1rem/1.2 var(--font-ui);
}

.tbench__locked img {
  width: 20px;
  height: 20px;
  image-rendering: pixelated;
}

.tbench__lockpips {
  display: inline-flex;
  gap: calc(var(--px-ui) * 3);
  padding-left: calc(var(--px-ui) * 1);
}

.tbench__lockpips i {
  width: 9px;
  height: 9px;
  border: 2px solid #fff0b8;
  background: #f0b63c;
  transform: rotate(45deg);
}

.tbench__card.is-forged {
  animation: tbench-forged 900ms steps(9) both;
}

.tbench__card.is-forged .tbench__icon img {
  animation: tbench-pop 600ms steps(6) both;
}

@keyframes tbench-next {
  50% {
    background: var(--xp-hi);
  }
}

@keyframes tbench-forged {
  0%,
  40% {
    box-shadow: 0 0 0 calc(var(--px-ui) * 2) var(--gold-hi), 0 0 calc(var(--px-ui) * 14) rgba(255, 214, 110, 0.85);
    filter: brightness(1.35);
  }
}

@keyframes tbench-pop {
  0% {
    scale: 0.4;
  }
  60% {
    scale: 1.3;
  }
}

@media (max-width: 760px) {
  .tbench {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: calc(var(--px-ui) * 3);
  }

  .tbench__card {
    gap: calc(var(--px-ui) * 3);
    padding: calc(var(--px-ui) * 3);
  }

  .tbench__head {
    gap: calc(var(--px-ui) * 1) calc(var(--px-ui) * 3);
  }

  .tbench__icon {
    width: calc(var(--px-ui) * 20);
    height: calc(var(--px-ui) * 20);
  }

  .tbench__name {
    font-size: 0.92rem;
  }

  .tbench .rpg-btn {
    min-height: 0;
    height: 40px;
    padding-inline: calc(var(--px-ui) * 3);
    font-size: 0.9rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .tbench__card.is-forged,
  .tbench__card.is-forged .tbench__icon img,
  .tbench__pips i.is-next {
    animation: none;
  }
}
</style>
