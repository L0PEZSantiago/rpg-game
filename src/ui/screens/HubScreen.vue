<script setup>
import RpgButton from '../components/RpgButton.vue'
import { GLYPHS } from '../icons/glyphs'
import { trimmedIcon } from '../icons/trimIcon'

/**
 * Campement entre deux étapes : bandeau (titre, bourse, départ), onglets,
 * puis le contenu de l'onglet actif (slot par défaut, fourni par le parent).
 *
 *   tabs   : [{ id, label, icon }]
 *   depart : { label, ending }
 */
defineProps({
  sub: { type: String, default: '' },
  gold: { type: Number, default: 0 },
  tabs: { type: Array, required: true },
  tab: { type: String, default: '' },
  depart: { type: Object, required: true },
})

const emit = defineEmits(['tab', 'depart'])
</script>

<template>
  <section class="camp">
    <header class="camp__head">
      <span class="camp__fire" aria-hidden="true"><img src="/assets/Icons/firecamp.png" alt="" /></span>
      <div class="camp__title">
        <h1>Campement</h1>
        <p v-if="sub">{{ sub }}</p>
      </div>
      <span class="rpg-purse camp__purse" v-tip="'Or'"><img src="/assets/Icons/gold_coin.png" alt="" />{{ gold }}</span>
      <RpgButton class="camp__go" variant="gold" size="lg" :icon="depart.ending ? GLYPHS.star : GLYPHS.boot" data-sfx="confirm" @click="emit('depart')">
        {{ depart.label }}
      </RpgButton>
    </header>

    <nav class="camp__tabs" role="group" aria-label="Sections du campement">
      <button
        v-for="entry in tabs"
        :key="entry.id"
        type="button"
        class="rpg-tab camp__tab"
        :class="{ 'is-active': entry.id === tab }"
        :aria-pressed="entry.id === tab"
        @click="emit('tab', entry.id)"
      >
        <img :src="trimmedIcon(entry.icon)" alt="" />
        <span>{{ entry.label }}</span>
      </button>
    </nav>

    <div class="camp__body">
      <slot />
    </div>
  </section>
</template>

<style>
.camp {
  display: grid;
  gap: calc(var(--px-ui) * 6);
  box-sizing: border-box;
  width: min(1120px, 100%);
  margin: 0 auto;
  padding: calc(var(--px-ui) * 4) 0 calc(var(--px-ui) * 12);
  color: var(--text);
  font-family: var(--font-ui);
  text-align: left;
}

.camp__head {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 8);
  border: calc(var(--px) * 8) solid transparent;
  border-image: var(--img-panel-ornate) 12 fill / calc(var(--px) * 12) / 0 repeat;
  padding: calc(var(--px-ui) * 3) calc(var(--px-ui) * 6);
}

.camp__fire {
  display: grid;
  place-items: center;
  width: 72px;
  height: 72px;
  flex: none;
  background: var(--img-medallion-gold) center / 100% 100% no-repeat;
  image-rendering: pixelated;
}

.camp__fire img {
  width: 58%;
  height: 58%;
  object-fit: contain;
  image-rendering: pixelated;
  animation: camp-fire 0.9s steps(2) infinite;
}

.camp__title {
  flex: 1 1 auto;
  min-width: 0;
}

.camp.camp .camp__title h1 {
  margin: 0;
  color: var(--gold-hi);
  font: 400 2.4rem/1 var(--font-heading);
  text-shadow: var(--shadow-text);
}

.camp.camp .camp__title p {
  margin: calc(var(--px-ui) * 2) 0 0;
  color: var(--text-dim);
  font-size: 0.98rem;
  line-height: 1.3;
}

.camp__tabs {
  display: flex;
  gap: calc(var(--px-ui) * 4);
  padding: 0 calc(var(--px-ui) * 4);
}

.rpg-tab.rpg-tab.camp__tab {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: calc(var(--px-ui) * 4);
  width: auto;
  height: 52px;
  flex: 0 1 190px;
  padding: 0 calc(var(--px-ui) * 5);
  color: var(--text);
  font: 700 1.05rem/1 var(--font-ui);
}

.rpg-tab.camp__tab > img {
  width: 30px;
  height: 30px;
  flex: none;
}

.rpg-tab.camp__tab.is-active {
  color: #3a1d08;
}

.camp__body {
  min-width: 0;
  border: calc(var(--px) * 8) solid transparent;
  border-image: var(--img-panel-ornate) 12 fill / calc(var(--px) * 12) / 0 repeat;
  padding: calc(var(--px-ui) * 5) calc(var(--px-ui) * 6) calc(var(--px-ui) * 6);
}

@keyframes camp-fire {
  50% { transform: translateY(calc(var(--px-ui) * -1)) scaleX(1.06); filter: brightness(1.15); }
}

@media (max-width: 760px) {
  .camp {
    gap: calc(var(--px-ui) * 4);
    padding-top: 0;
  }

  .camp__head {
    flex-wrap: wrap;
    gap: calc(var(--px-ui) * 4) calc(var(--px-ui) * 5);
    border-width: calc(var(--px) * 5);
    padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 3);
  }

  .camp__fire {
    width: 52px;
    height: 52px;
  }

  .camp.camp .camp__title h1 {
    font-size: 1.8rem;
  }

  .camp.camp .camp__title p {
    font-size: 0.86rem;
  }

  .camp__go {
    flex: 1 1 100%;
  }

  .camp__tabs {
    gap: calc(var(--px-ui) * 2);
    padding: 0;
  }

  .rpg-tab.rpg-tab.camp__tab {
    flex: 1 1 0;
    flex-direction: column;
    gap: calc(var(--px-ui) * 1);
    height: 58px;
    padding: 0 calc(var(--px-ui) * 1);
    font-size: 0.8rem;
  }

  .rpg-tab.camp__tab > img {
    width: 24px;
    height: 24px;
  }

  .camp__body {
    border-width: calc(var(--px) * 5);
    padding: calc(var(--px-ui) * 3);
  }
}

@media (prefers-reduced-motion: reduce) {
  .camp__fire img {
    animation: none;
  }
}
</style>
