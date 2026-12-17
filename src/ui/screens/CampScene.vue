<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { GLYPHS } from '../icons/glyphs'

/**
 * Le campement vu d'en haut de la clairière : le feu au milieu, les bâtiments autour, chacun à sa
 * place. Un bâtiment ouvert se touche pour entrer ; un emplacement fermé (ruine, terrain vide) dit
 * en une ligne ce qu'il attend.
 *
 *   spots : [{ id, name, level, maxLevel, open, sprite, frames, line, ready }]
 *     open   : on peut y entrer (bâti, ou chantier à mener)
 *     built  : le bâtiment est debout (sinon : ruine ou terrain vide)
 *     line   : ce que dit l'emplacement tant qu'il est fermé
 *     ready  : le joueur a sur lui de quoi finir le chantier
 *   notice : le message du moment (un chantier achevé, un refus), dit au même endroit que la ligne
 *            d'un emplacement fermé : sur le ciel, là où il ne cache aucun bâtiment
 *   slot « party » : les personnages au coin du feu
 *
 * Les places sont données en parts de la scène : elle se range d'elle-même en large comme en haut.
 */
const props = defineProps({
  spots: { type: Array, required: true },
  notice: { type: String, default: '' },
})

const emit = defineEmits(['open'])

/** L'emplacement fermé dont on lit la ligne. */
const told = ref('')
const toldSpot = computed(() => props.spots.find((spot) => spot.id === told.value && !spot.open) ?? null)
/** Ce qui se dit sur le ciel : le message du moment passe devant la ligne d'une ruine. */
const line = computed(() => props.notice || toldSpot.value?.line || '')

let toldTimer = null

function tap(spot) {
  clearTimeout(toldTimer)
  if (spot.open) {
    told.value = ''
    emit('open', spot.id)
  } else {
    told.value = told.value === spot.id ? '' : spot.id
    // (la ligne s'efface d'elle-même)
    if (told.value) toldTimer = setTimeout(() => { told.value = '' }, 6000)
  }
}

onBeforeUnmount(() => clearTimeout(toldTimer))

// des étoiles et des lucioles posées une fois pour toutes
const STARS = Array.from({ length: 16 }, (_, index) => ({
  left: `${(index * 37 + 11) % 100}%`,
  top: `${(index * 53 + 7) % 78}%`,
  animationDelay: `${((index * 7) % 10) * -0.4}s`,
}))
const FLIES = Array.from({ length: 7 }, (_, index) => ({
  left: `${(index * 29 + 9) % 92}%`,
  top: `${38 + ((index * 41) % 55)}%`,
  animationDelay: `${index * -1.3}s`,
  animationDuration: `${7 + (index % 4) * 2}s`,
}))
</script>

<template>
  <div class="campsite">
    <div class="campsite__sky" aria-hidden="true">
      <i v-for="(star, index) in STARS" :key="index" class="campsite__star" :style="star"></i>
    </div>
    <div class="campsite__trees" aria-hidden="true"></div>
    <div class="campsite__wall" aria-hidden="true"></div>
    <div class="campsite__ground" aria-hidden="true"></div>
    <div class="campsite__light" aria-hidden="true"></div>

    <button
      v-for="spot in spots"
      :key="spot.id"
      type="button"
      class="campsite__spot"
      :class="[`campsite__spot--${spot.id}`, { 'is-ruin': !spot.built, 'is-shut': !spot.open, 'is-told': told === spot.id }]"
      :aria-label="!spot.built ? `${spot.name} : ${spot.line}` : spot.maxLevel > 1 ? `${spot.name}, niveau ${spot.level}` : spot.name"
      :aria-expanded="spot.open ? undefined : told === spot.id"
      data-sfx="open"
      @click="tap(spot)"
    >
      <span class="campsite__art">
        <i class="campsite__sprite" :class="{ 'is-still': spot.frames < 2 }" :style="{ backgroundImage: `url('${spot.sprite}')`, '--frames': spot.frames }"></i>
      </span>
      <span v-if="spot.id === 'forge' && spot.built" class="campsite__smoke" aria-hidden="true"><i></i><i></i><i></i></span>
      <span class="campsite__plate">
        <img v-if="spot.ready" class="campsite__ready" :src="GLYPHS.up" alt="" />
        <b>{{ spot.name }}</b>
        <span v-if="spot.built && spot.maxLevel > 1" class="campsite__pips" aria-hidden="true">
          <i v-for="n in spot.maxLevel" :key="n" :class="{ 'is-on': n <= spot.level }"></i>
        </span>
      </span>
    </button>

    <div class="campsite__fire" aria-hidden="true"><i class="campsite__flames"></i></div>
    <div class="campsite__party"><slot name="party" /></div>

    <i v-for="(fly, index) in FLIES" :key="`fly-${index}`" class="campsite__fly" :style="fly" aria-hidden="true"></i>

    <p v-if="line" :key="line" class="campsite__line" role="status">{{ line }}</p>
  </div>
</template>

<style>
.campsite {
  /* la largeur d'un bâtiment : assez pour trois de front en large, deux de front en haut */
  --art: min(19cqw, 42cqh);
  position: relative;
  container-type: size;
  width: 100%;
  height: clamp(340px, 62vh, 560px);
  overflow: hidden;
  background: #1b2a22;
  image-rendering: pixelated;
  color: var(--text);
  font-family: var(--font-ui);
}

.campsite > * {
  position: absolute;
}

/* ── Le ciel, la lisière, la palissade, le sol ── */
.campsite__sky {
  inset: 0 0 auto;
  height: 30%;
  background: linear-gradient(#0c1220, #18243a 70%, #233145);
}

.campsite__star {
  position: absolute;
  width: 2px;
  height: 2px;
  background: #e8ecff;
  animation: campsite-twinkle 3.2s steps(3) infinite;
}

.campsite__trees {
  inset: 8% 0 auto;
  height: 24%;
  background: url('/assets/sprites/camp/treeline.svg') repeat-x left bottom / auto 100%;
}

.campsite__wall {
  inset: 25% 0 auto;
  height: 11%;
  background: url('/assets/sprites/camp/palisade.svg') repeat-x left bottom / auto 100%;
}

.campsite__ground {
  inset: 35% 0 0;
  background:
    url('/assets/sprites/camp/ground.svg') repeat 0 0 / 144px 144px,
    linear-gradient(#27402c, #2f4a33 40%, #263a2a);
  box-shadow: inset 0 6px 0 rgba(0, 0, 0, 0.35);
}

/* la lumière du feu sur la clairière, qui respire */
.campsite__light {
  left: 50%;
  top: 74%;
  width: 90cqmin;
  height: 54cqmin;
  transform: translate(-50%, -50%);
  background: radial-gradient(closest-side, rgba(255, 170, 70, 0.34), rgba(255, 140, 50, 0.12) 55%, transparent);
  animation: campsite-breathe 1.6s steps(4) infinite alternate;
  pointer-events: none;
}

/* ── Le feu et ceux qui s'y chauffent ── */
.campsite__fire {
  left: 50%;
  top: 88%;
  width: calc(var(--art) * 0.5);
  aspect-ratio: 1;
  overflow: hidden;
  transform: translate(-50%, -100%);
  pointer-events: none;
}

.campsite__flames {
  display: block;
  width: 600%;
  height: 100%;
  background: url('/assets/sprites/camp/fire.svg') 0 0 / 100% 100%;
  animation: campsite-strip 0.72s steps(6) infinite;
}

.campsite__party {
  left: 50%;
  top: 91%;
  width: calc(var(--art) * 1.24);
  height: 0;
  transform: translateX(-50%);
  pointer-events: none;
}

/* un de chaque côté du feu, les suivants un peu en retrait */
.campsite__party > * {
  position: absolute;
  bottom: 0;
}

.campsite__party > :nth-child(1) { left: 0; }
.campsite__party > :nth-child(2) { right: 0; }
.campsite__party > :nth-child(3) { left: -24%; bottom: calc(var(--art) * 0.1); }
.campsite__party > :nth-child(4) { right: -24%; bottom: calc(var(--art) * 0.1); }

/* ── Les emplacements ── */
.campsite .campsite__spot {
  display: block;
  width: var(--art);
  margin: 0;
  border: 0;
  border-radius: 0;
  padding: 0;
  background: none;
  box-shadow: none;
  color: inherit;
  transform: translate(-50%, -100%);
  cursor: pointer;
  transition: none;
}

.campsite__spot--forge { left: 18%; top: 62%; }
.campsite__spot--workshop { left: 50%; top: 57%; }
.campsite__spot--apothecary { left: 82%; top: 62%; }
.campsite__spot--tent { left: 27%; top: 99%; }
.campsite__spot--enchanting { left: 73%; top: 99%; }
/* la vieille malle, moitié moins large qu'un bâtiment, posée à gauche de la tente */
.campsite .campsite__spot--trunk { left: 7.5%; top: 99%; width: calc(var(--art) * 0.5); }

.campsite__art {
  position: relative;
  display: block;
  width: 100%;
  aspect-ratio: 64 / 56;
  overflow: hidden;
}

.campsite__sprite {
  display: block;
  width: calc(var(--frames) * 100%);
  height: 100%;
  background: 0 0 / 100% 100% no-repeat;
  animation: campsite-strip 0.96s steps(var(--frames)) infinite;
}

.campsite__sprite.is-still { animation: none; }
.campsite__spot--apothecary .campsite__sprite { animation-duration: 1.28s; }
.campsite__spot--workshop .campsite__sprite { animation-duration: 1.12s; }
.campsite__spot--enchanting .campsite__sprite { animation-duration: 1.36s; }
.campsite__spot--trunk .campsite__sprite { animation-duration: 2.4s; }
.campsite__spot--tent .campsite__sprite { animation-duration: 1.2s; }

.campsite__spot.is-ruin .campsite__art { filter: saturate(0.75) brightness(0.9); }

.campsite .campsite__spot:hover .campsite__art,
.campsite .campsite__spot:focus-visible .campsite__art {
  filter: brightness(1.18) drop-shadow(0 0 0 #ffd98a) drop-shadow(0 calc(var(--px-ui) * -1) 0 #ffd98a);
}

.campsite .campsite__spot:active .campsite__art { transform: translateY(calc(var(--px-ui) * 1)); }

/* la fumée de la forge : trois bouffées qui montent de la cheminée */
.campsite__smoke {
  position: absolute;
  left: 48%;
  top: 0;
  width: 9%;
  aspect-ratio: 1;
  pointer-events: none;
}

.campsite__smoke i {
  position: absolute;
  left: 0;
  bottom: 0;
  width: 60%;
  aspect-ratio: 1;
  background: rgba(214, 214, 224, 0.7);
  animation: campsite-smoke 2.4s steps(8) infinite;
}

.campsite__smoke i:nth-child(2) { animation-delay: -0.8s; }
.campsite__smoke i:nth-child(3) { animation-delay: -1.6s; }

/* la plaque : le nom, et le niveau en losanges */
.campsite__plate {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: calc(var(--px-ui) * 3);
  width: max-content;
  max-width: 130%;
  margin: calc(var(--px-ui) * -3) 0 0 50%;
  padding: calc(var(--px-ui) * 1) calc(var(--px-ui) * 4);
  background: rgba(22, 14, 9, 0.9);
  box-shadow: 0 0 0 var(--px-ui) var(--gold-lo), 0 0 0 calc(var(--px-ui) * 2) #000;
  transform: translateX(-50%);
  color: var(--gold-hi);
  font: 700 0.92rem/1.2 var(--font-ui);
  text-shadow: var(--shadow-text);
  white-space: nowrap;
}

.campsite__spot.is-ruin .campsite__plate { color: var(--text-dim); }

.campsite__pips {
  display: flex;
  gap: calc(var(--px-ui) * 1.5);
}

.campsite__pips i {
  width: 8px;
  height: 8px;
  border: 1px solid #6b4a1c;
  background: #2a1c10;
  transform: rotate(45deg);
}

.campsite__pips i.is-on {
  border-color: #fff0b8;
  background: #f0b63c;
}

/* de quoi apporter au chantier : la flèche du chantier, qui sautille devant le nom */
.campsite__ready {
  width: 18px;
  height: 18px;
  flex: none;
  image-rendering: pixelated;
  animation: campsite-ready 0.8s steps(2) infinite;
}

/* ce que dit un emplacement fermé : en haut de la scène, sur le ciel */
.campsite__line {
  left: 50%;
  top: calc(var(--px-ui) * 4);
  box-sizing: border-box;
  width: max-content;
  max-width: min(94%, 36rem);
  margin: 0;
  border: calc(var(--px) * 6) solid transparent;
  border-image: var(--img-panel-ornate) 12 fill / calc(var(--px) * 9) / 0 repeat;
  padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 5);
  transform: translateX(-50%);
  color: var(--text);
  font: 600 1rem/1.35 var(--font-ui);
  text-align: center;
  pointer-events: none;
  animation: campsite-line 0.24s steps(3) both;
}

.campsite__spot.is-told .campsite__art { filter: brightness(1.2); }

.campsite__fly {
  width: 2px;
  height: 2px;
  background: #d8ff8a;
  box-shadow: 0 0 4px 1px rgba(216, 255, 138, 0.6);
  animation: campsite-fly 9s steps(24) infinite;
  pointer-events: none;
}

/* ── En hauteur (téléphone tenu debout) : deux bâtiments de front, le feu au milieu à gauche ── */
@container (max-aspect-ratio: 1/1) {
  .campsite__sky { height: 14%; }
  .campsite__trees { inset: 2% 0 auto; height: 13%; }
  .campsite__wall { inset: 12% 0 auto; height: 6%; }
  .campsite__ground { inset: 17.5% 0 0; }
  .campsite__spot--forge { left: 25%; top: 41%; }
  .campsite__spot--apothecary { left: 73%; top: 41%; }
  .campsite__spot--workshop { left: 71%; top: 70%; }
  .campsite__spot--tent { left: 27%; top: 99%; }
  .campsite__spot--enchanting { left: 71%; top: 99%; }
  /* (en hauteur, la malle attend entre la forge et le feu : en bas, sa plaque mordrait sur celles de la tente et de la table) */
  .campsite .campsite__spot--trunk { left: 13%; top: 53%; width: calc(var(--art) * 0.36); }
  .campsite__light { left: 27%; top: 60%; }
  .campsite__fire { left: 27%; top: 66%; }
  .campsite__party { left: 27%; top: 68%; }
}

@container (max-aspect-ratio: 1/1) {
  .campsite > * { --art: min(45cqw, 30cqh); }
}

@media (max-width: 760px), (max-height: 520px) and (orientation: landscape) {
  .campsite {
    height: 100%;
    min-height: 0;
  }

  .campsite__plate {
    gap: calc(var(--px-ui) * 2);
    padding-inline: calc(var(--px-ui) * 3);
    font-size: 0.86rem;
  }

  .campsite__ready {
    width: 16px;
    height: 16px;
  }
}

@keyframes campsite-strip {
  to { transform: translateX(-100%); }
}

@keyframes campsite-twinkle {
  50% { opacity: 0.25; }
}

@keyframes campsite-breathe {
  from { opacity: 0.8; }
  to { opacity: 1; transform: translate(-50%, -50%) scale(1.04); }
}

@keyframes campsite-smoke {
  from { opacity: 0.85; transform: translate(0, 0) scale(0.6); }
  to { opacity: 0; transform: translate(140%, -420%) scale(1.5); }
}

@keyframes campsite-ready {
  50% { transform: translateY(-3px); filter: brightness(1.3); }
}

@keyframes campsite-line {
  from { opacity: 0; transform: translate(-50%, -8px); }
}

@keyframes campsite-fly {
  25% { transform: translate(18px, -14px); opacity: 1; }
  50% { transform: translate(-10px, -26px); opacity: 0.2; }
  75% { transform: translate(-22px, -8px); opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .campsite__sprite,
  .campsite__flames,
  .campsite__star,
  .campsite__light,
  .campsite__smoke i,
  .campsite__ready,
  .campsite__fly,
  .campsite__line {
    animation: none;
  }
}
</style>
