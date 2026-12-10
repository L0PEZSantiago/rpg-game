<script setup>
import RpgButton from './RpgButton.vue'
import { GLYPHS } from '../icons/glyphs'

/**
 * Le chantier d'un bâtiment du campement : ce que chaque niveau apporte, ce que demande le suivant,
 * ce que le groupe a déjà apporté, et le bouton pour y mettre ce qu'on a.
 *
 *   works : {
 *     id, name, sprite, frames, built, level, maxLevel,
 *     levels : [{ level, grants, state: 'done' | 'next' | 'later' }],
 *     next   : null | { level, verb, canGive, costs: [{ key, style, label, paid, needed, mine, done }] },
 *   }
 *   flash : le bâtiment vient de monter d'un niveau (il s'illumine)
 */
defineProps({
  works: { type: Object, required: true },
  flash: { type: Boolean, default: false },
})

const emit = defineEmits(['give'])
</script>

<template>
  <div class="works" :class="{ 'is-raised': flash }">
    <figure class="works__view rpg-well-dark" :class="{ 'is-ruin': !works.built }">
      <span class="works__art">
        <i class="works__sprite" :class="{ 'is-still': works.frames < 2 }" :style="{ backgroundImage: `url('${works.sprite}')`, '--frames': works.frames }"></i>
      </span>
    </figure>

    <ol class="works__levels" aria-label="Niveaux">
      <li v-for="step in works.levels" :key="step.level" class="works__level" :class="`is-${step.state}`">
        <span class="works__pips" role="img" :aria-label="`Niveau ${step.level}`">
          <i v-for="n in step.level" :key="n"></i>
        </span>
        <span class="works__grants">{{ step.grants }}</span>
        <img v-if="step.state === 'done'" class="works__check" :src="GLYPHS.check" alt="acquis" />
      </li>
    </ol>

    <div v-if="works.next" class="works__next rpg-well-dark">
      <div class="works__costs" :aria-label="`Ce que demande le niveau ${works.next.level}`">
        <span
          v-for="cost in works.next.costs"
          :key="cost.key"
          class="rpg-cost works__cost"
          :class="{ 'is-short': !cost.done && !cost.mine, 'is-done': cost.done }"
          v-tip="`${cost.label} : ${cost.paid} / ${cost.needed}${cost.mine ? ` — tu peux en apporter ${cost.mine}` : ''}`"
        >
          <i class="rpg-mat" :style="cost.style"></i>
          <b>{{ cost.paid }}</b>/{{ cost.needed }}
          <em v-if="cost.mine" class="works__mine">+{{ cost.mine }}</em>
        </span>
      </div>
      <span class="works__go" v-tip="works.next.canGive ? '' : 'Tu n’as rien de ce qu’il manque'">
        <RpgButton variant="gold" :icon="GLYPHS.hammer" :disabled="!works.next.canGive" data-sfx="none" @click="emit('give', works.id)">
          {{ works.next.verb }}
        </RpgButton>
      </span>
    </div>
    <p v-else class="works__max rpg-well-dark"><img :src="GLYPHS.star" alt="" />Niveau maximal</p>
  </div>
</template>

<style>
.works {
  display: grid;
  grid-template-columns: minmax(180px, 280px) minmax(0, 1fr);
  grid-template-areas: 'view levels' 'view next';
  align-items: start;
  gap: calc(var(--px-ui) * 5);
  min-width: 0;
  color: var(--text);
  font-family: var(--font-ui);
  text-align: left;
}

.works__view {
  grid-area: view;
  margin: 0;
  padding: calc(var(--px-ui) * 4);
}

.works__view.is-ruin .works__art {
  filter: saturate(0.75) brightness(0.9);
}

.works__art {
  display: block;
  width: 100%;
  aspect-ratio: 64 / 56;
  overflow: hidden;
  image-rendering: pixelated;
}

.works__sprite {
  display: block;
  width: calc(var(--frames) * 100%);
  height: 100%;
  background: 0 0 / 100% 100% no-repeat;
  animation: works-strip 1s steps(var(--frames)) infinite;
}

.works__sprite.is-still {
  animation: none;
}

.works__levels {
  grid-area: levels;
  display: grid;
  gap: calc(var(--px-ui) * 3);
  margin: 0;
  padding: 0;
  list-style: none;
}

.works__level {
  display: grid;
  grid-template-columns: calc(var(--px-ui) * 22) minmax(0, 1fr) auto;
  align-items: center;
  gap: calc(var(--px-ui) * 4);
  padding: calc(var(--px-ui) * 3) calc(var(--px-ui) * 4);
  background: var(--wood-800);
  box-shadow: 0 0 0 var(--px-ui) #000;
  font: 600 1rem/1.3 var(--font-ui);
}

.works__level.is-done {
  color: var(--gold-hi);
}

.works__level.is-next {
  box-shadow: 0 0 0 var(--px-ui) var(--xp-hi);
  color: var(--text);
}

.works__level.is-later {
  color: var(--text-dim);
  opacity: 0.75;
}

.works__pips {
  display: inline-flex;
  gap: calc(var(--px-ui) * 3);
  padding-left: calc(var(--px-ui) * 2);
}

.works__pips i {
  width: 10px;
  height: 10px;
  border: 2px solid #6b4a1c;
  background: #2a1c10;
  transform: rotate(45deg);
}

.works__level.is-done .works__pips i {
  border-color: #fff0b8;
  background: #f0b63c;
}

.works__level.is-next .works__pips i {
  border-color: var(--xp-hi);
  animation: works-next 1.2s steps(4) infinite;
}

.works__check {
  width: 22px;
  height: 22px;
  image-rendering: pixelated;
}

.works__next {
  grid-area: next;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: calc(var(--px-ui) * 4);
  padding: calc(var(--px-ui) * 4) calc(var(--px-ui) * 5);
}

.works__costs {
  display: flex;
  flex-wrap: wrap;
  gap: calc(var(--px-ui) * 4);
}

.works__cost.is-done {
  box-shadow: 0 0 0 var(--px-ui) var(--gold-lo);
}

.works__cost.is-done b {
  color: var(--gold-hi);
}

.works__mine {
  margin-left: calc(var(--px-ui) * 1);
  color: #9be37a;
  font-style: normal;
}

.works__max {
  grid-area: next;
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 3);
  margin: 0;
  padding: calc(var(--px-ui) * 4) calc(var(--px-ui) * 5);
  color: var(--gold-hi);
  font: 700 1.05rem/1.2 var(--font-ui);
}

.works__max img {
  width: 22px;
  height: 22px;
  image-rendering: pixelated;
}

/* le bâtiment vient de monter : un éclat doré */
.works.is-raised .works__view {
  animation: works-raised 1100ms steps(11) both;
}

.works.is-raised .works__art {
  animation: works-pop 700ms steps(7) both;
}

@keyframes works-strip {
  to { transform: translateX(-100%); }
}

@keyframes works-next {
  50% { background: var(--xp-hi); }
}

@keyframes works-raised {
  0%, 45% { box-shadow: 0 0 0 calc(var(--px-ui) * 2) var(--gold-hi), 0 0 calc(var(--px-ui) * 16) rgba(255, 214, 110, 0.9); }
  100% { box-shadow: 0 0 0 0 transparent; }
}

@keyframes works-pop {
  0% { transform: scale(0.86); filter: brightness(2.2); }
  60% { transform: scale(1.06); filter: brightness(1.4); }
  100% { transform: scale(1); filter: none; }
}

@media (max-width: 760px) {
  .works {
    grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.2fr);
    grid-template-areas: 'view levels' 'next next';
    gap: calc(var(--px-ui) * 3);
  }

  .works__view {
    padding: calc(var(--px-ui) * 2);
  }

  .works__level {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: calc(var(--px-ui) * 1) calc(var(--px-ui) * 3);
    padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 3);
    font-size: 0.86rem;
  }

  .works__pips {
    grid-column: 1 / -1;
  }

  .works__next {
    padding: calc(var(--px-ui) * 3);
  }
}

@media (prefers-reduced-motion: reduce) {
  .works__sprite,
  .works__level.is-next .works__pips i,
  .works.is-raised .works__view,
  .works.is-raised .works__art {
    animation: none;
  }
}
</style>
