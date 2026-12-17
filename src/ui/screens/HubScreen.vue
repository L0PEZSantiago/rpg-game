<script setup>
import RpgButton from '../components/RpgButton.vue'
import { GLYPHS } from '../icons/glyphs'
import { trimmedIcon } from '../icons/trimIcon'

/**
 * Campement entre deux étapes : bandeau (titre, bourse, départ), puis la clairière et ses bâtiments
 * (slot par défaut, fourni par le parent). Quand on est entré dans un bâtiment, le bandeau porte son
 * nom et son niveau, le feu ramène à la clairière, et les sections du bâtiment sont en onglets.
 *
 *   spot   : null (la clairière) | { id, name, level, maxLevel } (le bâtiment où l'on est)
 *   tabs   : [{ id, label, icon }] — les sections du bâtiment ouvert
 *   depart : { label, ending }
 */
defineProps({
  sub: { type: String, default: '' },
  gold: { type: Number, default: 0 },
  spot: { type: Object, default: null },
  tabs: { type: Array, default: () => [] },
  tab: { type: String, default: '' },
  depart: { type: Object, required: true },
})

const emit = defineEmits(['tab', 'depart', 'back'])
</script>

<template>
  <section class="camp" :class="{ 'camp--inside': spot, 'camp--tabbed': spot && tabs.length > 1 }" @keydown.esc="spot && emit('back')">
    <header class="camp__head">
      <button v-if="spot" type="button" class="camp__fire camp__back" aria-label="Retour au campement" v-tip="'Retour au campement'" data-sfx="close" @click="emit('back')">
        <i class="camp__chevron" aria-hidden="true"></i><img src="/assets/Icons/firecamp.png" alt="" />
      </button>
      <span v-else class="camp__fire" aria-hidden="true"><img src="/assets/Icons/firecamp.png" alt="" /></span>
      <div class="camp__title">
        <h1>{{ spot ? spot.name : 'Campement' }}</h1>
        <span v-if="spot && spot.maxLevel > 1" class="camp__pips" role="img" :aria-label="`Niveau ${spot.level} sur ${spot.maxLevel}`" v-tip="`Niveau ${spot.level} / ${spot.maxLevel}`">
          <i v-for="n in spot.maxLevel" :key="n" :class="{ 'is-on': n <= spot.level }"></i>
        </span>
        <p v-else-if="!spot && sub">{{ sub }}</p>
      </div>
      <span class="rpg-purse camp__purse" v-tip="'Or'"><img src="/assets/Icons/gold_coin.png" alt="" />{{ gold }}</span>
      <RpgButton class="camp__go" variant="gold" size="lg" :icon="depart.ending ? GLYPHS.star : GLYPHS.boot" data-sfx="confirm" @click="emit('depart')">
        {{ depart.label }}
      </RpgButton>
    </header>

    <nav v-if="spot && tabs.length > 1" class="camp__tabs" :class="{ 'camp__tabs--many': tabs.length > 4 }" role="group" :aria-label="`Sections : ${spot.name}`">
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

    <div class="camp__body" :class="{ 'camp__body--scene': !spot }">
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

/* le titre garde sa place : c'est le bouton de départ qui se replie sur deux lignes */
.camp__title {
  flex: 1 0 auto;
  min-width: 0;
}

.camp__head > .camp__go {
  flex: 0 1 auto;
  min-width: 0;
}

/* dans un bâtiment : le feu devient le bouton de retour, une flèche devant lui */
.camp .camp__back {
  position: relative;
  border: 0;
  border-radius: 0;
  padding: 0;
  box-shadow: none;
  cursor: pointer;
}

.camp .camp__back:hover,
.camp .camp__back:focus-visible {
  filter: brightness(1.2);
}

.camp__chevron {
  position: absolute;
  left: calc(var(--px-ui) * -1);
  top: 50%;
  width: 12px;
  height: 12px;
  border-left: 4px solid var(--gold-hi);
  border-bottom: 4px solid var(--gold-hi);
  filter: drop-shadow(0 2px 0 #3a1d08);
  transform: translate(-50%, -50%) rotate(45deg);
  animation: camp-back 0.9s steps(2) infinite;
}

/* le niveau du bâtiment où l'on est, en losanges */
.camp__pips {
  display: inline-flex;
  gap: calc(var(--px-ui) * 3);
  margin-top: calc(var(--px-ui) * 3);
  padding-left: calc(var(--px-ui) * 2);
}

.camp__pips i {
  width: 12px;
  height: 12px;
  border: 2px solid #6b4a1c;
  background: #2a1c10;
  transform: rotate(45deg);
}

.camp__pips i.is-on {
  border-color: #fff0b8;
  background: #f0b63c;
}

/* la clairière occupe tout le cadre */
.camp__body.camp__body--scene {
  padding: 0;
}

.camp.camp .camp__title h1 {
  margin: 0;
  color: var(--gold-hi);
  font: 700 2.4rem/1.15 var(--font-heading);
  text-shadow: var(--shadow-text);
}

/* (un nom de bâtiment est plus long que « Campement ») */
.camp.camp--inside .camp__title h1 {
  font-size: 2rem;
}

.camp.camp .camp__title p {
  margin: calc(var(--px-ui) * 2) 0 0;
  color: var(--text-dim);
  font-size: 1rem;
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

@keyframes camp-back {
  50% { transform: translate(-80%, -50%) rotate(45deg); }
}

@media (prefers-reduced-motion: reduce) {
  .camp__chevron { animation: none; }
}

@media (max-width: 760px), (max-height: 520px) and (orientation: landscape) {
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
    font-size: 0.9rem;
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
    min-width: 0;
    flex-direction: column;
    gap: calc(var(--px-ui) * 1);
    height: 58px;
    padding: 0 calc(var(--px-ui) * 1);
    font-size: 0.86rem;
  }

  /* cinq sections (la forge) : un cran plus petit, sans marge, pour que les cinq noms tiennent sur un téléphone étroit */
  .camp__tabs--many .rpg-tab.rpg-tab.camp__tab {
    padding: 0;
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

/*
 * Téléphone : le campement tient dans l'écran, quel que soit l'onglet — la page ne défile pas.
 * L'en-tête se resserre (titre et bourse sur une ligne, le départ dessous), le cadre de l'onglet
 * prend ce qui reste ; chaque onglet s'y range (voir aussi les règles de chacun).
 */
@media (max-width: 760px), (max-height: 520px) and (orientation: landscape) {
  .layout.layout:has(> .camp) {
    height: 100dvh;
    min-height: 0;
    padding: 6px;
    overflow: hidden;
  }

  .camp.camp {
    height: 100%;
    grid-template-rows: auto minmax(0, 1fr);
    gap: calc(var(--px-ui) * 2);
    padding: 0;
  }

  .camp.camp.camp--tabbed {
    grid-template-rows: auto auto minmax(0, 1fr);
  }

  .camp__pips {
    margin-top: 0;
  }

  .camp__pips i {
    width: 9px;
    height: 9px;
  }

  .camp__head {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-areas: 'fire title purse' 'go go go';
    align-items: center;
    gap: calc(var(--px-ui) * 2) calc(var(--px-ui) * 4);
    padding: calc(var(--px-ui) * 1) calc(var(--px-ui) * 3) calc(var(--px-ui) * 2);
  }

  .camp__fire {
    grid-area: fire;
    width: 36px;
    height: 36px;
  }

  .camp__title {
    grid-area: title;
    display: flex;
    align-items: baseline;
    gap: calc(var(--px-ui) * 4);
  }

  .camp.camp .camp__title h1 {
    font-size: 1.25rem;
    white-space: nowrap;
  }

  .camp.camp .camp__title p {
    overflow: hidden;
    margin: 0;
    font-size: 0.82rem;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* dans un bâtiment : le niveau sous le nom, pour laisser sa place à la bourse */
  .camp--inside .camp__title {
    flex-direction: column;
    align-items: flex-start;
    gap: calc(var(--px-ui) * 1);
  }

  .camp.camp--inside .camp__title h1 {
    font-size: 1.15rem;
    line-height: 1.1;
  }

  .camp--inside .camp__pips {
    margin-top: 0;
  }

  .camp__purse {
    grid-area: purse;
  }

  .camp .camp__go.camp__go {
    grid-area: go;
    width: 100%;
    min-height: 0;
    height: 40px;
    overflow: hidden;
    padding-block: 0;
    font-size: 0.84rem;
    white-space: nowrap;
  }

  /* (le nom de la carte doit tenir sur la ligne : pas d'icône) */
  .camp .camp__go .rpg-btn__icon {
    display: none;
  }

  .rpg-tab.rpg-tab.camp__tab {
    height: 46px;
  }

  .camp__body {
    display: grid;
    grid-template-rows: minmax(0, 1fr);
    min-height: 0;
    overflow: hidden;
    padding: calc(var(--px-ui) * 1) calc(var(--px-ui) * 2) calc(var(--px-ui) * 2);
  }

  /* chaque onglet se range dans le cadre ; sur un très petit écran, ce qui n'y tient pas défile dans le cadre, pas la page.
     (L'air en haut est dans l'onglet : les compteurs des onglets du sac dépassent un peu de leur rangée.) */
  .camp__body > * {
    min-height: 0;
    overflow-y: auto;
    padding-top: calc(var(--px-ui) * 4);
    overscroll-behavior: contain;
  }

  .camp__body.camp__body--scene {
    padding: 0;
  }

  .camp__body.camp__body--scene > * {
    overflow: hidden;
    padding-top: 0;
  }

  /* la fiche du héros : portrait et tenue sur une ligne, les huit chiffres en quatre colonnes */
  .camp .sheet {
    gap: calc(var(--px-ui) * 2);
  }

  .camp .sheet__hero {
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: calc(var(--px-ui) * 4);
    padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 3);
  }

  .camp .sheet__portrait {
    width: 56px;
    height: 56px;
  }

  .camp .sheet__worn {
    grid-column: auto;
    gap: calc(var(--px-ui) * 2);
  }

  .camp .sheet__worn .rpg-slot {
    width: 44px;
  }

  .camp .sheet.sheet .sheet__stats {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: calc(var(--px-ui) * 2);
  }

  .camp .sheet__stat {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: 'icon' 'value' 'label';
    justify-items: center;
    row-gap: 1px;
    padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 1);
    text-align: center;
  }

  .camp .sheet__stat img {
    width: 22px;
    height: 22px;
  }

  .camp .sheet.sheet .sheet__stat dd {
    font-size: 1.05rem;
  }

  .camp .sheet.sheet .sheet__stat dt {
    max-width: 100%;
    font-size: 0.8rem;
  }

  /* la forge : la fiche de la pièce se resserre (bonus sur deux colonnes), les dix jalons d'une pièce unique tiennent sur un rang */
  .camp .camp-forge .rpg-sheet__affixes {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0 calc(var(--px-ui) * 4);
    font-size: 0.86rem;
  }

  .camp .camp-forge .rpg-sheet__affixes > :last-child {
    grid-column: 1 / -1;
  }

  .camp .camp-forge .rpg-sheet__wield {
    display: none;
  }

  .camp .camp-forge .anvil__levels.is-long {
    grid-template-columns: repeat(10, max-content);
    gap: calc(var(--px-ui) * 1);
  }

  .camp .camp-forge .anvil__levels.is-long .anvil__pip {
    width: calc(var(--px-ui) * 14);
    height: calc(var(--px-ui) * 14);
    font-size: 0.8rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .camp__fire img {
    animation: none;
  }
}
</style>
