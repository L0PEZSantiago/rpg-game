<script setup>
import { nextTick, onMounted, ref } from 'vue'
import RpgButton from '../components/RpgButton.vue'
import { GLYPHS } from '../icons/glyphs'

/**
 * Montée de niveau : grand médaillon rayonnant, points de talent gagnés et
 * nouvelles compétences en médaillons.
 *
 *   skills : [{ name, icon }]
 */
defineProps({
  level: { type: Number, required: true },
  gained: { type: Number, default: 1 },
  points: { type: Number, default: 0 },
  skills: { type: Array, default: () => [] },
})

const emit = defineEmits(['continue'])
const root = ref(null)

onMounted(() => nextTick(() => root.value?.querySelector('.levelup__go')?.focus({ preventScroll: true })))
</script>

<template>
  <div ref="root" class="levelup">
    <div class="levelup__burst" aria-hidden="true">
      <span class="levelup__rays"></span>
      <span class="levelup__medal"><strong>{{ level }}</strong></span>
    </div>
    <h2 class="levelup__title">Niveau {{ level }}</h2>
    <p v-if="gained > 1" class="levelup__sub">+{{ gained }} niveaux d’un coup</p>

    <div class="levelup__gains">
      <span v-if="points > 0" class="levelup__gain" v-tip="'Points de talent à dépenser'">
        <img :src="GLYPHS.star" alt="" /><strong>{{ points }}</strong> point{{ points > 1 ? 's' : '' }} de talent
      </span>
      <span class="levelup__gain" v-tip="'Tes caractéristiques augmentent'"><img :src="GLYPHS.up" alt="" />Plus fort</span>
    </div>

    <div v-if="skills.length" class="levelup__skills">
      <span class="levelup__label">Nouvelle{{ skills.length > 1 ? 's' : '' }} compétence{{ skills.length > 1 ? 's' : '' }}</span>
      <ul>
        <li v-for="(skill, index) in skills" :key="skill.name" :style="{ '--i': index }">
          <span class="rpg-node is-on"><img :src="skill.icon" alt="" /></span>
          <strong>{{ skill.name }}</strong>
        </li>
      </ul>
    </div>

    <RpgButton class="levelup__go" variant="gold" :icon="points > 0 ? GLYPHS.star : ''" @click="emit('continue')">
      {{ points > 0 ? 'Choisir un talent' : 'Continuer' }}
    </RpgButton>
  </div>
</template>

<style>
.levelup {
  display: grid;
  justify-items: center;
  gap: calc(var(--px-ui) * 5);
  padding: calc(var(--px-ui) * 4) calc(var(--px-ui) * 4) calc(var(--px-ui) * 6);
  color: var(--text);
  font-family: var(--font-ui);
  text-align: center;
}

.levelup__burst {
  position: relative;
  display: grid;
  place-items: center;
  width: 132px;
  height: 132px;
}

.levelup__rays {
  position: absolute;
  inset: -18px;
  border-radius: 50%;
  background: repeating-conic-gradient(from 0deg, rgba(255, 214, 120, 0.42) 0 9deg, transparent 9deg 22.5deg);
  mask-image: radial-gradient(circle, #000 34%, transparent 70%);
  -webkit-mask-image: radial-gradient(circle, #000 34%, transparent 70%);
  animation: levelup-spin 14s linear infinite;
}

.levelup__medal {
  position: relative;
  display: grid;
  place-items: center;
  width: 96px;
  height: 96px;
  background: var(--img-medallion-gold) center / 100% 100% no-repeat;
  image-rendering: pixelated;
  animation: levelup-pop 0.55s steps(8) 1 both;
  filter: drop-shadow(0 0 10px rgba(255, 200, 90, 0.8));
}

.levelup.levelup .levelup__medal strong {
  color: #3a1d08;
  font: 700 2.5rem/1 var(--font-ui);
  text-shadow: 0 2px 0 rgba(255, 240, 190, 0.6);
}

.levelup.levelup .levelup__title {
  margin: 0;
  color: var(--gold-hi);
  font: 400 2.2rem/1.1 var(--font-heading);
  letter-spacing: 0.02em;
  text-shadow: var(--shadow-text);
}

.levelup.levelup .levelup__sub {
  margin: calc(var(--px-ui) * -3) 0 0;
  color: var(--text-dim);
  font-size: 0.9rem;
}

.levelup__gains {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: calc(var(--px-ui) * 4);
}

.levelup__gain {
  display: inline-flex;
  align-items: center;
  gap: calc(var(--px-ui) * 3);
  padding: calc(var(--px-ui) * 3) calc(var(--px-ui) * 6);
  background: var(--wood-900);
  box-shadow: 0 0 0 var(--px-ui) var(--gold-lo);
  color: var(--text);
  font-size: 0.98rem;
  font-weight: 700;
}

.levelup__gain strong {
  color: var(--gold-hi);
  font-size: 1.15rem;
}

.levelup__gain img {
  width: calc(var(--px-ui) * 9);
  height: calc(var(--px-ui) * 9);
  image-rendering: pixelated;
}

.levelup__skills {
  display: grid;
  justify-items: center;
  gap: calc(var(--px-ui) * 4);
}

.levelup__label {
  color: var(--text-faint);
  font-size: 0.8rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.levelup.levelup .levelup__skills ul {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: calc(var(--px-ui) * 8);
  margin: 0;
  padding: 0;
  list-style: none;
}

.levelup.levelup .levelup__skills li {
  display: grid;
  justify-items: center;
  gap: calc(var(--px-ui) * 3);
  margin: 0;
  padding: 0;
  border: 0;
  background: none;
  font-size: 0.92rem;
  animation: levelup-pop 0.5s steps(8) 1 both;
  animation-delay: calc(0.25s + var(--i, 0) * 0.12s);
}

.levelup__skills .rpg-node {
  --node: 60px;
}

.levelup .levelup__go {
  min-width: 220px;
  margin-top: calc(var(--px-ui) * 2);
}

@keyframes levelup-spin {
  to {
    rotate: 360deg;
  }
}

@keyframes levelup-pop {
  0% {
    scale: 0.3;
    opacity: 0;
  }
  60% {
    scale: 1.15;
    opacity: 1;
  }
  100% {
    scale: 1;
    opacity: 1;
  }
}

@media (max-height: 520px) {
  .levelup {
    grid-template-columns: auto minmax(0, 1fr);
    column-gap: calc(var(--px-ui) * 10);
    row-gap: calc(var(--px-ui) * 3);
    justify-items: start;
    padding-block: calc(var(--px-ui) * 2);
    text-align: left;
  }

  .levelup__burst {
    grid-row: 1 / span 5;
    align-self: center;
    width: 110px;
    height: 110px;
  }

  .levelup__medal {
    width: 80px;
    height: 80px;
  }

  .levelup__gains,
  .levelup.levelup .levelup__skills ul {
    justify-content: flex-start;
  }

  .levelup__skills {
    justify-items: start;
  }

  .levelup__skills .rpg-node {
    --node: 44px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .levelup__rays,
  .levelup__medal,
  .levelup.levelup .levelup__skills li {
    animation: none;
  }
}
</style>
