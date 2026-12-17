<script setup>
import { computed, ref } from 'vue'
import RpgModal from './RpgModal.vue'
import { wornSprites } from '../heroes/wornSprites'
import { CLASS_DEFINITIONS, CLASS_WEAPON_TYPES, GEAR, GEAR_BY_ID, HERO_SPRITE_FRAMES,
  RARITIES, RARITY_RANKING, STARTER_GEAR, WEAPON_TYPES } from '../../game/data'

const props = defineProps({ initialClass: { type: String, default: 'warrior' }, gallery: Boolean })
defineEmits(['close'])
const classId = ref(props.initialClass)
const galleryOpen = ref(props.gallery)
const slots = { weapon: 'Arme', armor: 'Armure', trinket: 'Bijou' }
const poses = { idle: 'Repos', attack: 'Frappe', cast: 'Sort', hit: 'Impact', death: 'Chute' }
const pose = ref('idle')
const selected = ref({ weapon: STARTER_GEAR[classId.value].id, armor: null, trinket: null })
const canUse = (id, g) => !g.weaponType || CLASS_WEAPON_TYPES[id].includes(g.weaponType)
const choices = computed(() => Object.fromEntries(Object.keys(slots).map(slot =>
  [slot, GEAR.filter(g => g.slot === slot && canUse(classId.value, g))])))
const slotsView = computed(() => Object.entries(slots).map(([id,label]) => ({
  id, label, options: choices.value[id], model: GEAR_BY_ID[selected.value[id]],
})))
function changeClass(id) {
  classId.value = id
  selected.value.weapon = STARTER_GEAR[id].id
}
function cycle(slot, direction) {
  const ids = [null, ...choices.value[slot].map(g => g.id)]
  selected.value[slot] = ids[(ids.indexOf(selected.value[slot]) + direction + ids.length) % ids.length]
}
function tryOn(g) {
  if (!canUse(classId.value,g)) changeClass(CLASS_DEFINITIONS.find(c => canUse(c.id,g)).id)
  selected.value[g.slot] = g.id
  galleryOpen.value = false
}
const sheets = computed(() => wornSprites({
  classId: classId.value,
  equipment: Object.fromEntries(slotsView.value.map(({id,model}) => [id, model && { gearId:model.id }])),
}))
const views = computed(() => [
  { src: sheets.value.mapWalk, frames: HERO_SPRITE_FRAMES['map-walk'], period: '660ms' },
  { src: sheets.value[pose.value], frames: HERO_SPRITE_FRAMES[pose.value], period: pose.value==='idle'?'850ms':'1200ms' },
])
const groups = Object.entries(slots).flatMap(([slot,label]) => RARITY_RANKING.map(rarity => ({
  label, slot, rarity, items: GEAR.filter(g => g.slot===slot && g.rarity===rarity),
})))
const filter = ref('')
const tier = ref('')
const visible = computed(() => groups.filter(row => (!filter.value || filter.value===row.slot) && (!tier.value || tier.value===row.rarity)))
const describe = g => [g.name, RARITIES[g.rarity].label, g.material ?? WEAPON_TYPES[g.type]?.label,
  g.origin === 'forge' ? 'Forge' : '', g.skin].filter(Boolean).join(' · ')
</script>

<template>
  <RpgModal open title="Arsenal" :width="galleryOpen?'930px':'720px'" @close="$emit('close')">
    <div class="wardrobe">
      <div class="wardrobe__bar">
        <button type="button" :aria-pressed="!galleryOpen" @click="galleryOpen = false">Essayage</button>
        <button type="button" :aria-pressed="galleryOpen" @click="galleryOpen = true">Catalogue</button>
        <select v-if="!galleryOpen" :value="classId" aria-label="Classe" @change="changeClass($event.target.value)">
          <option v-for="c in CLASS_DEFINITIONS" :key="c.id" :value="c.id">{{ c.name }}</option>
        </select>
      </div>
      <template v-if="galleryOpen">
        <div class="wardrobe__bar">
          <select v-model="filter" aria-label="Emplacement">
            <option value="">Tous les objets</option>
            <option v-for="(label,id) in slots" :key="id" :value="id">{{ label }}</option>
          </select>
          <select v-model="tier" aria-label="Rareté">
            <option value="">Tous les rangs</option>
            <option v-for="r in RARITY_RANKING" :key="r" :value="r">{{ RARITIES[r].label }}</option>
          </select>
        </div>
        <div class="wardrobe__gallery">
          <section v-for="row in visible" :key="row.slot + row.rarity">
            <h4 :style="{color:RARITIES[row.rarity].color}">{{ row.label }} · {{ RARITIES[row.rarity].label }} ({{ row.items.length }})</h4>
            <div class="wardrobe__grid">
              <button v-for="g in row.items" :key="g.id" v-tip="describe(g)" type="button" :aria-label="g.name" @click="tryOn(g)">
                <img :src="g.icon" alt="" width="48" height="48"/>
              </button>
            </div>
          </section>
        </div>
      </template>
      <div v-else class="wardrobe__fit">
        <div class="wardrobe__stage">
          <div v-for="(view,i) of views" :key="i" class="wardrobe__frame">
            <img :key="view.src" :src="view.src" :alt="i ? 'En combat' : 'Sur la carte'"
              :style="{ '--frames': view.frames, '--period': view.period }"/>
          </div>
        </div>
        <div class="wardrobe__options">
          <div class="wardrobe__bar">
            <button v-for="(label,id) in poses" :key="id" type="button" :aria-pressed="pose===id" @click="pose=id">{{ label }}</button>
          </div>
          <div v-for="slot in slotsView" :key="slot.id" class="wardrobe__line">
            <button type="button" :aria-label="slot.label + ' précédente'" @click="cycle(slot.id,-1)">‹</button>
            <img v-if="slot.model" v-tip="describe(slot.model)" :src="slot.model.icon" alt=""/>
            <span v-else>—</span>
            <label class="wardrobe__choice" :style="{color:RARITIES[slot.model?.rarity]?.color}">
              <span>{{ slot.model?.name ?? slot.label + ' · Rien' }}</span>
              <select v-model="selected[slot.id]" :aria-label="slot.label">
              <option :value="null">{{ slot.label }} · Rien</option>
              <option v-for="g in slot.options" :key="g.id" :value="g.id">{{ g.name }} · {{ RARITIES[g.rarity].label }}{{ g.origin==='forge' ? ' · Forge' : '' }}</option>
              </select>
            </label>
            <button type="button" :aria-label="slot.label + ' suivante'" @click="cycle(slot.id,1)">›</button>
          </div>
        </div>
      </div>
    </div>
  </RpgModal>
</template>

<style>
.wardrobe, .wardrobe__fit, .wardrobe__options { display:grid; gap:7px; min-width:0; grid-template-columns:minmax(0,1fr); }
.wardrobe__bar { display:flex; gap:4px; min-width:0; }
.wardrobe__bar > * { flex:auto; }
.wardrobe button,.wardrobe select {
  font:inherit; font-size:.9rem; font-weight:700; color:#f5dcad; background:#271713;
  border:1px solid #945e39; min-height:40px; min-width:0; padding:3px 6px; cursor:pointer;
}
.wardrobe option { color:#f5dcad; background:#271713; }
.wardrobe button:is(:hover,:focus-visible), .wardrobe button[aria-pressed=true] {
  background:linear-gradient(#905323,#552511); border-color:#ffc762; box-shadow:inset 0 -3px #d58e34;
}
.wardrobe__stage {
  display:flex; justify-content:center; align-items:center; overflow:hidden;
  background:radial-gradient(ellipse at 50% 70%,#614934,#20171c 70%);
  box-shadow:inset 0 0 0 2px #80522e,inset 0 0 25px #0e0505;
}
.wardrobe__frame {
  width:min(50%,32dvh); aspect-ratio:1; overflow:hidden;
  filter:drop-shadow(0 5px 2px #140b0b);
}
.wardrobe img { image-rendering:pixelated; display:block; }
.wardrobe__frame img {
  width:calc(100% * var(--frames)); max-width:none; height:100%;
  animation:wardrobe-pose var(--period) steps(var(--frames)) infinite;
}
@keyframes wardrobe-pose { to { transform:translateX(-100%); } }
.wardrobe__line { display:grid; align-items:center; text-align:center; gap:4px; grid-template-columns:40px 38px minmax(0,1fr) 40px; }
.wardrobe__line button { font-size:1.55rem; line-height:1; }
.wardrobe__choice {
  display:flex; align-items:center; justify-content:space-between; text-align:left; position:relative;
  font-size:.84rem; line-height:1.15; padding:3px 6px; background:#271713; color:#f5dcad;
  border:1px solid #945e39; min-height:40px; box-sizing:border-box;
}
.wardrobe__choice:after { content:'▾'; margin-left:3px; }
.wardrobe__choice:focus-within { outline:2px solid #ffc762; }
.wardrobe__choice select { position:absolute; inset:0; width:100%; height:100%; opacity:0; }
.wardrobe__line img { width:38px; height:38px; }
.wardrobe__gallery { overflow:auto; max-height:56dvh; overscroll-behavior:contain; }
.wardrobe__gallery h4 { margin:8px 0; font-size:1rem; }
.wardrobe__grid { display:grid; gap:4px; grid-template-columns:repeat(auto-fill,minmax(52px,1fr)); }
.wardrobe__grid button { display:grid; place-items:center; padding:2px; }
@media (max-width:480px), (max-height:520px) {
  .wardrobe button:not(.wardrobe__line button), .wardrobe select { font-size:.82rem; padding-inline:2px; }
}
@media (orientation:landscape) and (max-height:520px) {
  .wardrobe__fit { grid-template-columns: 2fr 3fr; }
  .wardrobe__gallery { max-height:calc(100dvh - 211px); }
  .wardrobe button,.wardrobe select { min-height:35px; }
  .wardrobe__options { gap:3px; }
}
@media (prefers-reduced-motion:reduce) { .wardrobe__frame img { animation:none; } }
</style>
