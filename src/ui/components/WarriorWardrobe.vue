<script setup>
import { computed, ref } from 'vue'
import RpgModal from './RpgModal.vue'
import { wornSprites } from '../heroes/wornSprites'
import { HERO_SPRITE_FRAMES } from '../../game/data/heroSprites'

defineEmits(['close'])
const weapons = [
  ['Sans arme', null],
  ['Épée', { weaponType: 'sword', rarity: 'rare' }],
  ['Hache', { weaponType: 'axe', rarity: 'epic' }],
]
const suits = [
  ['Tunique', null],
  ['Cuir', { rarity: 'uncommon' }],
  ['Acier', { rarity: 'rare' }],
  ['Parade', { rarity: 'legendary' }],
  ['Lave', { rarity: 'unique' }],
]
const gestures = [['Repos', 'idle'], ['Frappe', 'attack'], ['Sort', 'cast']]
const weapon = ref(2)
const suit = ref(2)
const gesture = ref(1)
const jewel = ref(true)
// Un mannequin local, indépendant du personnage et des objets de la campagne.
const sheets = computed(() => wornSprites({
  classId: 'warrior',
  equipment: {
    weapon: weapons[weapon.value][1],
    armor: suits[suit.value][1],
    trinket: jewel.value ? { rarity: 'mythic' } : null,
  },
}))
const views = computed(() => [
  { src: sheets.value.mapWalk, frames: HERO_SPRITE_FRAMES['map-walk'], period: '660ms' },
  { src: sheets.value[gestures[gesture.value][1]], frames: HERO_SPRITE_FRAMES[gestures[gesture.value][1]], period: '1100ms' },
])
</script>

<template>
  <RpgModal open title="Guerrier" width="600px" @close="$emit('close')">
    <div class="wardrobe">
      <div class="wardrobe__stage">
        <div v-for="(view, i) of views" :key="i" class="wardrobe__frame">
          <img :src="view.src" :alt="i ? 'En combat' : 'Sur la carte'"
            :style="{ '--frames': view.frames, '--period': view.period }" />
        </div>
      </div>
      <div class="wardrobe__options">
        <div role="group" aria-label="Arme">
          <button v-for="([label], i) of weapons" :key="label" type="button" :aria-pressed="weapon === i" @click="weapon = i">{{ label }}</button>
        </div>
        <div role="group" aria-label="Tenue">
          <button v-for="([label], i) of suits" :key="label" type="button" :aria-pressed="suit === i" @click="suit = i">{{ label }}</button>
        </div>
        <div role="group" aria-label="Geste et bijou">
          <button v-for="([label], i) of gestures" :key="label" type="button" :aria-pressed="gesture === i" @click="gesture = i">{{ label }}</button>
          <button type="button" :aria-pressed="jewel" @click="jewel = !jewel">Bijou</button>
        </div>
      </div>
    </div>
  </RpgModal>
</template>

<style>
.wardrobe, .wardrobe__options { display: grid; gap: 8px; }
.wardrobe__stage {
  display: flex;
  justify-content: center;
  align-items: center;
  overflow: hidden;
  background: radial-gradient(ellipse at 50% 70%, #614934, #20171c 70%);
  box-shadow: inset 0 0 0 2px #80522e, inset 0 0 25px #0e0505;
}
.wardrobe__frame {
  width: min(50%, 32dvh);
  aspect-ratio: 1;
  overflow: hidden;
  filter: drop-shadow(0 5px 2px #140b0b);
}
.wardrobe__frame img {
  display: block;
  width: calc(100% * var(--frames));
  max-width: none;
  height: 100%;
  image-rendering: pixelated;
  animation: wardrobe-pose var(--period) steps(var(--frames)) infinite;
}
@keyframes wardrobe-pose { to { transform: translateX(-100%); } }
.wardrobe__options > div { display: flex; flex-wrap: wrap; gap: 4px; }
.wardrobe__options button {
  flex: auto;
  min-height: 40px;
  padding: 3px 6px;
  color: #f0d7b4;
  font: inherit;
  font-size: .9rem;
  background: #28170e;
  border: 1px solid #845631;
  cursor: pointer;
}
.wardrobe__options button[aria-pressed="true"] {
  background: linear-gradient(#905323, #552511);
  color: #fff3bf;
  border-color: #ffc762;
  box-shadow: inset 0 -3px #d58e34;
}
@media (max-width: 380px) {
  .wardrobe__options button { font-size: .84rem; padding-inline: 3px; }
}
@media (orientation: landscape) and (max-height: 480px) {
  .wardrobe { grid-template-columns: 2fr 3fr; }
  .wardrobe__options button { font-size: .82rem; padding: 2px 4px; }
}
@media (prefers-reduced-motion: reduce) {
  .wardrobe__frame img { animation: none; }
}
</style>
