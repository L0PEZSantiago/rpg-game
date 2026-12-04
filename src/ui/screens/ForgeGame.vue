<script setup>
import ItemSheet from '../components/ItemSheet.vue'
import RpgButton from '../components/RpgButton.vue'
import WinFrame from '../components/WinFrame.vue'
import { GLYPHS } from '../icons/glyphs'

/**
 * Mini-jeu de forge : arrêter le marteau dans la zone dorée, trois fois de
 * suite, pour une pièce « forgée par les dieux ». Présentation seule : le
 * curseur et les frappes sont tenus par le parent.
 *
 *   game : { round, hits, status: 'playing' | 'hit' | 'miss' | 'done',
 *            zoneStart, zoneWidth, pos, success }
 *   item : fiche de l'objet obtenu (une fois terminé)
 */
defineProps({
  title: { type: String, default: 'Forge' },
  game: { type: Object, required: true },
  item: { type: Object, default: null },
})

const emit = defineEmits(['strike', 'close'])
</script>

<template>
  <WinFrame :title="title" :icon="GLYPHS.hammer" :closable="false" center>
    <div class="forge" :class="`is-${game.status}`">
      <div class="forge__rounds" :aria-label="`Frappes réussies : ${game.hits} sur 3`">
        <span
          v-for="n in 3"
          :key="n"
          class="rpg-node forge__round"
          :class="{ 'is-on': n <= game.hits, 'is-available': n === game.round + 1 && game.status !== 'done' }"
        >
          <img :src="n <= game.hits ? GLYPHS.star : GLYPHS.hammer" alt="" />
        </span>
      </div>

      <template v-if="game.status !== 'done'">
        <div class="forge__bar" @pointerdown.prevent="emit('strike')">
          <span class="forge__zone" :style="{ left: `${game.zoneStart}%`, width: `${game.zoneWidth}%` }"></span>
          <span class="forge__cursor" :style="{ left: `${game.pos}%` }"><img :src="GLYPHS.hammer" alt="" /></span>
        </div>
        <p class="forge__feedback" aria-live="polite">
          <template v-if="game.status === 'hit'">Frappe parfaite !</template>
          <template v-else-if="game.status === 'miss'">Raté… la pièce sera de bonne facture.</template>
          <template v-else>Frappe dans la zone dorée</template>
        </p>
        <button type="button" class="forge__strike" data-sfx="none" :disabled="game.status !== 'playing'" @pointerdown.prevent="emit('strike')">
          <img :src="GLYPHS.hammer" alt="" />Frapper
        </button>
        <small class="forge__hint">Clic, toucher, Espace ou Entrée</small>
      </template>

      <template v-else>
        <p class="forge__result" :class="{ 'is-perfect': game.success }">
          {{ game.success ? 'Chef-d’œuvre ! Forgé par les dieux.' : 'De bonne facture.' }}
        </p>
        <div v-if="item" class="forge__item rpg-inset"><ItemSheet :detail="item" compact /></div>
      </template>
    </div>
    <template v-if="game.status === 'done'" #actions>
      <RpgButton variant="gold" @click="emit('close')">Continuer</RpgButton>
    </template>
  </WinFrame>
</template>

<style>
.forge {
  display: grid;
  justify-items: center;
  gap: calc(var(--px-ui) * 6);
}

.forge__rounds {
  display: flex;
  gap: calc(var(--px-ui) * 6);
}

.forge__round.rpg-node {
  --node: 48px;
}

/* la jauge : une barre de fer rougie, la zone dorée est le point de chauffe */
.forge__bar {
  position: relative;
  width: 100%;
  height: calc(var(--px-ui) * 22);
  box-sizing: border-box;
  border: calc(var(--px-ui) * 2) solid var(--wood-900);
  background: linear-gradient(180deg, #4a2a16, #24130a 55%, #1a0d06);
  box-shadow:
    inset 0 calc(var(--px-ui) * 2) 0 rgba(0, 0, 0, 0.55),
    0 0 0 var(--px-ui) var(--copper-lo);
  cursor: pointer;
  touch-action: manipulation;
}

.forge__zone {
  position: absolute;
  top: 0;
  bottom: 0;
  background: linear-gradient(180deg, var(--gold-glint), var(--gold) 45%, var(--gold-lo));
  box-shadow: 0 0 14px rgba(255, 200, 90, 0.8);
}

.forge__cursor {
  position: absolute;
  top: calc(var(--px-ui) * -4);
  bottom: calc(var(--px-ui) * -4);
  width: calc(var(--px-ui) * 2);
  margin-left: calc(var(--px-ui) * -1);
  background: #fff;
  box-shadow: 0 0 8px #fff;
}

.forge__cursor img {
  position: absolute;
  left: 50%;
  bottom: 100%;
  width: calc(var(--px-ui) * 14);
  height: calc(var(--px-ui) * 14);
  translate: -50% 0;
  image-rendering: pixelated;
}

.forge.is-hit .forge__bar {
  box-shadow:
    inset 0 calc(var(--px-ui) * 2) 0 rgba(0, 0, 0, 0.55),
    0 0 0 var(--px-ui) var(--xp),
    0 0 16px rgba(160, 230, 90, 0.7);
}

.forge.is-miss .forge__bar {
  box-shadow:
    inset 0 calc(var(--px-ui) * 2) 0 rgba(0, 0, 0, 0.55),
    0 0 0 var(--px-ui) var(--hp),
    0 0 16px rgba(230, 80, 60, 0.6);
}

.forge.is-hit .forge__cursor img {
  animation: forge-strike 0.25s steps(4) 1;
}

.win.win .forge__feedback {
  min-height: 1.3em;
  color: var(--text-dim);
  font-weight: 700;
}

.win.win .forge.is-hit .forge__feedback {
  color: var(--xp-hi);
}

.win.win .forge.is-miss .forge__feedback {
  color: var(--hp-hi);
}

.forge .forge__strike {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: calc(var(--px-ui) * 4);
  width: min(100%, 320px);
  min-height: 60px;
  margin: 0;
  border: solid transparent;
  border-width: calc(var(--px-ui) * 3) calc(var(--px-ui) * 5) calc(var(--px-ui) * 5);
  border-image: var(--img-btn-gold) 5 fill / calc(var(--px-ui) * 5) / 0 stretch;
  border-radius: 0;
  background: none;
  box-shadow: none;
  color: #3a1d08;
  font: 700 1.3rem/1 var(--font-ui);
  text-shadow: 0 var(--px-ui) 0 rgba(255, 240, 184, 0.55);
  touch-action: manipulation;
  transform: none;
}

.forge .forge__strike:active:enabled {
  border-image-source: var(--img-btn-gold-down);
  translate: 0 var(--px-ui);
}

.forge .forge__strike:disabled {
  filter: grayscale(0.7) brightness(0.75);
}

.forge__strike img {
  width: calc(var(--px-ui) * 12);
  height: calc(var(--px-ui) * 12);
  image-rendering: pixelated;
}

.forge__hint {
  color: var(--text-faint);
  font-size: 0.86rem;
}

.win.win .forge__result {
  color: var(--text-dim);
  font-size: 1.1rem;
  font-weight: 700;
}

.win.win .forge__result.is-perfect {
  color: var(--gold-hi);
  text-shadow: 0 0 10px rgba(255, 212, 92, 0.6);
}

.forge__item {
  width: 100%;
  box-sizing: border-box;
  padding: calc(var(--px-ui) * 4);
}

@keyframes forge-strike {
  0% { rotate: -40deg; translate: -50% -6px; }
  60% { rotate: 20deg; translate: -50% 4px; }
  100% { rotate: 0deg; translate: -50% 0; }
}

@media (hover: none) {
  .forge__hint {
    display: none;
  }
}
</style>
