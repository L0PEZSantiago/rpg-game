<script setup>
import CaveCanvas from '../cave/CaveCanvas.vue'
import RpgBar from '../components/RpgBar.vue'
import RpgButton from '../components/RpgButton.vue'
import { GLYPHS } from '../icons/glyphs'

/**
 * Mode spectateur : le héros de cet appareil est à terre, il regarde un allié.
 *
 * La carte montrée est celle de l'allié, de son point de vue (sa torche, sa partie de carte) ; à
 * côté, sa vie, son combat s'il se bat (ennemis, qui a la main) et les dernières lignes de son
 * journal. Le composant n'agit sur rien : il demande à changer d'allié, à ouvrir le menu, ou à
 * renoncer (revenir au départ de la carte).
 *
 *   view : { name, level, icon, className, hp, maxHp, mana, maxMana, where, state: 'explore' | 'combat' | 'camp',
 *            index, total, log: [..], combat: null | { turn, foes: [{ id, name, hp, maxHp, boss }],
 *            fighters: [{ id, name, hp, maxHp, down, me }] } }
 *   map  : null (au campement) | { id, name, cols, viewCols, rows, cells, player, enemies, allies, hazards, lightRadius, night, haze, sight, torchLit }
 */
defineProps({
  view: { type: Object, required: true },
  map: { type: Object, default: null },
  /** Faux en hardcore : on ne revient pas tout seul. */
  canGiveUp: { type: Boolean, default: true },
  /** Comment un allié peut relever le héros, en une phrase. */
  hint: { type: String, default: '' },
})

const emit = defineEmits(['prev', 'next', 'give-up', 'menu'])

const STATE_LABELS = { explore: 'explore', combat: 'se bat', camp: 'au campement' }

function onKey(event) {
  if (event.key === 'ArrowLeft') emit('prev')
  else if (event.key === 'ArrowRight') emit('next')
  else return
  event.preventDefault()
  event.stopPropagation()
}
</script>

<template>
  <section class="spec" role="dialog" aria-label="Mode spectateur" tabindex="-1" @keydown="onKey">
    <header class="spec__head">
      <img class="spec__skull" :src="GLYPHS.skull" alt="" />
      <div class="spec__title">
        <h2>Tu es à terre</h2>
        <p>Tu regardes <b>{{ view.name }}</b> <span>· {{ STATE_LABELS[view.state] }}</span></p>
      </div>
      <div v-if="view.total > 1" class="spec__switch" role="group" aria-label="Changer d’allié">
        <button type="button" class="rpg-ibtn spec__nav" aria-label="Allié précédent" @click="emit('prev')">
          <i class="spec__arrow spec__arrow--prev" aria-hidden="true"></i>
        </button>
        <span class="spec__count" aria-hidden="true">{{ view.index }} / {{ view.total }}</span>
        <button type="button" class="rpg-ibtn spec__nav" aria-label="Allié suivant" @click="emit('next')">
          <i class="spec__arrow spec__arrow--next" aria-hidden="true"></i>
        </button>
      </div>
    </header>

    <div class="spec__body">
      <div class="spec__stage">
        <span class="rpg-chip spec__where">{{ view.where }}</span>
        <CaveCanvas
          v-if="map"
          :map-id="map.id"
          :cols="map.cols"
          :view-cols="map.viewCols"
          :rows="map.rows"
          :cells="map.cells"
          :player="map.player"
          :enemies="map.enemies"
          :allies="map.allies"
          :hazards="map.hazards"
          :light-radius="map.lightRadius"
          :night="map.night"
          :haze="map.haze"
          :sight="map.sight"
          :torch-lit="map.torchLit"
          :label="`Carte de ${view.name} : ${map.name}`"
        />
        <p v-else class="spec__camp"><img src="/assets/Icons/firecamp.png" alt="" />{{ view.name }} se repose au campement.</p>
      </div>

      <aside class="spec__side">
        <div class="spec__ally">
          <img class="spec__ally-icon" :src="view.icon" alt="" />
          <div class="spec__ally-text">
            <strong>{{ view.name }}</strong>
            <small>{{ view.className }} · niv. {{ view.level }}</small>
          </div>
          <RpgBar class="spec__bar" :value="view.hp" :max="view.maxHp" show-value :label="`Points de vie de ${view.name}`" />
          <RpgBar class="spec__bar" kind="mana" :value="view.mana" :max="view.maxMana" show-value :label="`Mana de ${view.name}`" />
        </div>

        <div v-if="view.combat" class="spec__fight" aria-live="polite">
          <p class="spec__turn"><img :src="GLYPHS.sword" alt="" />{{ view.combat.turn }}</p>
          <ul class="spec__list">
            <li v-for="foe in view.combat.foes" :key="foe.id" class="spec__row spec__row--foe">
              <span class="spec__name"><img v-if="foe.boss" :src="GLYPHS.skull" alt="" />{{ foe.name }}</span>
              <RpgBar :value="foe.hp" :max="foe.maxHp" show-value :label="`Points de vie de ${foe.name}`" />
            </li>
          </ul>
          <ul v-if="view.combat.fighters.length > 1" class="spec__list">
            <li v-for="fighter in view.combat.fighters" :key="fighter.id" class="spec__row" :class="{ 'is-down': fighter.down }">
              <span class="spec__name">{{ fighter.name }}<small v-if="fighter.down"> · à terre</small></span>
              <RpgBar :value="fighter.hp" :max="fighter.maxHp" show-value :label="`Points de vie de ${fighter.name}`" />
            </li>
          </ul>
        </div>

        <ul class="spec__log" aria-label="Ce que fait ton allié">
          <li v-for="(line, index) in view.log" :key="`${index}-${line}`">{{ line }}</li>
          <li v-if="!view.log.length" class="spec__log-none">Rien à signaler pour l’instant.</li>
        </ul>
      </aside>
    </div>

    <footer class="spec__foot">
      <p class="spec__hint">{{ hint }}</p>
      <div class="spec__actions">
        <RpgButton variant="slate" @click="emit('menu')">Menu</RpgButton>
        <RpgButton v-if="canGiveUp" variant="slate" icon="/assets/Icons/ui/scroll.png" @click="emit('give-up')">Revenir au départ (−20 % d’or)</RpgButton>
      </div>
    </footer>
  </section>
</template>

<style>
/* le voile : la partie continue derrière, on la regarde par les yeux d'un allié */
.spec-overlay {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  padding: 12px;
  background: radial-gradient(ellipse at center, rgba(24, 14, 10, 0.82), rgba(0, 0, 0, 0.94));
}

.spec {
  --px: 3px;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  gap: calc(var(--px-ui) * 5);
  box-sizing: border-box;
  width: min(1180px, 100%);
  max-height: 100%;
  border: calc(var(--px) * 8) solid transparent;
  border-image: var(--img-panel-ornate) 12 fill / calc(var(--px) * 12) / 0 repeat;
  padding: calc(var(--px-ui) * 4) calc(var(--px-ui) * 6);
  color: var(--text);
  font-family: var(--font-ui);
  text-align: left;
  outline: none;
}

.spec__head {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 6);
  min-width: 0;
}

.spec__skull {
  flex: none;
  width: 40px;
  height: 40px;
  image-rendering: pixelated;
  filter: drop-shadow(0 2px 0 rgba(0, 0, 0, 0.6));
}

.spec__title {
  flex: 1 1 auto;
  min-width: 0;
}

.spec .spec__title h2 {
  margin: 0;
  color: var(--hp-hi);
  font: 700 1.5rem/1.1 var(--font-heading);
  text-shadow: var(--shadow-text);
}

.spec .spec__title p {
  margin: 2px 0 0;
  overflow: hidden;
  color: var(--text-dim);
  font-size: 1rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.spec__title b {
  color: var(--gold-hi);
}

.spec__switch {
  display: flex;
  flex: none;
  align-items: center;
  gap: calc(var(--px-ui) * 3);
}

.spec__nav.rpg-ibtn {
  --size: 44px;
}

.spec__count {
  min-width: 3.2ch;
  color: var(--text-dim);
  font-size: 0.95rem;
  font-weight: 700;
  text-align: center;
}

/* flèche au pixel, comme celles du choix de classe */
.spec__arrow {
  display: block;
  width: 0;
  height: 0;
  border: 8px solid transparent;
}

.spec__arrow--prev {
  border-right-color: var(--gold-hi);
  translate: -4px 0;
}

.spec__arrow--next {
  border-left-color: var(--gold-hi);
  translate: 4px 0;
}

.spec__body {
  display: grid;
  grid-template-columns: minmax(0, 1.9fr) minmax(240px, 1fr);
  gap: calc(var(--px-ui) * 6);
  min-height: 0;
}

.spec__stage {
  position: relative;
  align-self: start;
  min-width: 0;
}

.spec__where.rpg-chip {
  position: absolute;
  top: 6px;
  left: 6px;
  z-index: 2;
  font-size: 0.88rem;
}

.spec .spec__camp {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 200px;
  margin: 0;
  background: rgba(0, 0, 0, 0.4);
  box-shadow: inset 0 0 0 var(--px-ui) var(--wood-900);
  color: var(--text-dim);
  font-size: 1rem;
  text-align: center;
}

.spec__camp img {
  width: 64px;
  height: 64px;
  image-rendering: pixelated;
}

.spec__side {
  display: grid;
  align-content: start;
  gap: calc(var(--px-ui) * 5);
  min-width: 0;
  min-height: 0;
  overflow: auto;
  scrollbar-width: thin;
}

.spec__ally,
.spec__fight {
  display: grid;
  gap: calc(var(--px-ui) * 3);
  padding: calc(var(--px-ui) * 4);
  background: rgba(10, 6, 3, 0.5);
  box-shadow: inset 0 0 0 var(--px-ui) var(--wood-900);
}

.spec__ally {
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  column-gap: calc(var(--px-ui) * 5);
}

.spec__ally-icon {
  width: 40px;
  height: 40px;
  object-fit: contain;
  image-rendering: pixelated;
}

.spec__ally-text {
  display: grid;
  min-width: 0;
  line-height: 1.2;
}

.spec__ally-text strong {
  overflow: hidden;
  color: var(--gold-hi);
  font-size: 1.1rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.spec__ally-text small {
  color: var(--text-dim);
  font-size: 0.88rem;
}

.spec__bar {
  grid-column: 1 / -1;
}

.spec .spec__turn {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 3);
  margin: 0;
  color: var(--gold-hi);
  font-size: 1rem;
  font-weight: 700;
}

.spec__turn img,
.spec__name img {
  width: 18px;
  height: 18px;
  image-rendering: pixelated;
}

.spec .spec__list {
  display: grid;
  gap: calc(var(--px-ui) * 3);
  margin: 0;
  padding: 0;
  list-style: none;
}

.spec__row {
  display: grid;
  gap: 2px;
  min-width: 0;
}

.spec__row.is-down {
  opacity: 0.6;
}

.spec__name {
  display: flex;
  align-items: center;
  gap: 4px;
  overflow: hidden;
  font-size: 0.92rem;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.spec__row--foe .spec__name {
  color: #ffb199;
}

.spec__name small {
  color: var(--text-dim);
  font-size: 0.84rem;
  font-weight: 600;
}

/* le journal de l'allié : cinq lignes, la plus récente en haut */
.spec .spec__log {
  display: grid;
  gap: calc(var(--px-ui) * 2);
  margin: 0;
  padding: calc(var(--px-ui) * 4);
  background: rgba(10, 6, 3, 0.38);
  box-shadow: inset 0 0 0 var(--px-ui) var(--wood-900);
  list-style: none;
}

.spec__log li {
  color: var(--text-dim);
  font-size: 0.9rem;
  line-height: 1.3;
}

.spec__log li:first-child {
  color: var(--text);
}

.spec__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: calc(var(--px-ui) * 5);
}

.spec .spec__hint {
  flex: 1 1 260px;
  margin: 0;
  color: var(--text-dim);
  font-size: 0.92rem;
  line-height: 1.35;
}

.spec__actions {
  display: flex;
  flex-wrap: wrap;
  gap: calc(var(--px-ui) * 4);
}

/* téléphone tenu droit : la carte en haut, le reste dessous, tout défile dans le panneau */
@media (max-width: 760px) {
  .spec-overlay {
    align-items: stretch;
    padding: 6px;
  }

  .spec {
    --px: 2px;
    gap: calc(var(--px-ui) * 4);
    padding: calc(var(--px-ui) * 3) calc(var(--px-ui) * 4);
  }

  .spec__skull {
    width: 30px;
    height: 30px;
  }

  .spec .spec__title h2 {
    font-size: 1.2rem;
  }

  .spec .spec__title p {
    font-size: 0.92rem;
  }

  .spec__body {
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    overflow: auto;
    scrollbar-width: none;
  }

  .spec__side {
    overflow: visible;
  }

  .spec__foot {
    gap: calc(var(--px-ui) * 3);
  }

  .spec .spec__hint {
    flex-basis: 100%;
    font-size: 0.86rem;
  }

  /* « Menu » à sa largeur, « Revenir au départ » sur le reste de la rangée */
  .spec__actions {
    flex-wrap: nowrap;
    width: 100%;
  }

  .spec__actions > .rpg-btn {
    flex: 1 1 0;
    min-width: 0;
    font-size: 0.92rem;
  }

  .spec__actions > .rpg-btn:first-child {
    flex: 0 0 auto;
  }
}

/* téléphone couché : la carte à gauche garde toute la hauteur, le reste défile à droite */
@media (max-height: 520px) and (min-width: 600px) {
  .spec-overlay {
    padding: 4px;
  }

  .spec {
    --px: 2px;
    gap: calc(var(--px-ui) * 3);
    padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 4);
  }

  .spec__skull {
    width: 26px;
    height: 26px;
  }

  .spec .spec__title h2 {
    font-size: 1.05rem;
  }

  .spec__body {
    grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
    overflow: hidden;
  }

  .spec__stage {
    max-height: 100%;
    overflow: hidden;
  }

  .spec .spec__hint {
    display: none;
  }

  .spec__foot {
    justify-content: flex-end;
  }
}
</style>
