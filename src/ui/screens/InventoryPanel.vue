<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import RpgButton from '../components/RpgButton.vue'
import { trimmedIcon } from '../icons/trimIcon'

/**
 * Inventaire en grille d'icônes.
 *
 * Composant de présentation : il ne connaît ni le moteur ni la sauvegarde.
 * App.vue lui fournit des objets déjà « prêts à afficher » et réagit aux événements.
 *
 *   groups   : [{ id, label, icon, hasNew, items: [Case] }]
 *   equipped : [{ id, label, icon, item: Case | null }]   (arme, armure, anneau)
 *   detail   : fiche de l'objet sélectionné (voir App.vue → inventoryDetailView) ou null
 *
 *   Case = { id, icon, name, color, rarity, quantity, isNew, perfect, qualityIcon }
 */
const props = defineProps({
  groups: { type: Array, required: true },
  activeGroupId: { type: String, default: '' },
  equipped: { type: Array, default: () => [] },
  selectedId: { type: String, default: null },
  detail: { type: Object, default: null },
  total: { type: Number, default: 0 },
})

const emit = defineEmits(['tab', 'select', 'seen', 'equip', 'unequip', 'use', 'recycle', 'sell', 'sell-all', 'close'])

/** Les noms en infobulle ne servent qu'à la souris : au toucher, la fiche suffit. */
const canHover = typeof matchMedia === 'function' && matchMedia('(hover: hover)').matches

const grid = ref(null)
const actions = ref(null)
const columns = ref(6)
const minRows = ref(3)
let observer = null

const activeGroup = computed(() => props.groups.find((group) => group.id === props.activeGroupId) ?? null)
const items = computed(() => activeGroup.value?.items ?? [])

/** Cases vides : complètent la dernière rangée et donnent au sac sa taille minimale. */
const fillers = computed(() => {
  const cols = Math.max(1, columns.value)
  const count = items.value.length
  // le sac garde sa forme même presque vide (--inv-min-rows, selon l'écran)
  const rows = Math.max(minRows.value, Math.ceil(count / cols))
  return rows * cols - count
})

function measure() {
  if (!grid.value) return
  const style = getComputedStyle(grid.value)
  const count = style.gridTemplateColumns.split(' ').filter(Boolean).length
  if (count > 0) columns.value = count
  minRows.value = Number.parseInt(style.getPropertyValue('--inv-min-rows'), 10) || 3
}

onMounted(() => {
  measure()
  // clavier / manette : on part de la case sélectionnée, pas du bouton de fermeture
  grid.value?.querySelector('.is-selected')?.focus({ preventScroll: true })
  if (typeof ResizeObserver !== 'undefined' && grid.value) {
    observer = new ResizeObserver(measure)
    observer.observe(grid.value)
  }
})

onBeforeUnmount(() => observer?.disconnect())

watch(() => props.activeGroupId, () => nextTick(measure))

function tip(text) {
  return canHover ? text : ''
}

function onSlotClick(item, event) {
  emit('select', item.id)
  // Clavier / manette (clic synthétique) : valider une case amène sur ses actions.
  if (event.detail === 0) {
    nextTick(() => actions.value?.querySelector('button:not(:disabled)')?.focus())
  }
}

function primaryAction(item) {
  if (!props.detail || props.detail.id !== item.id || props.detail.equipped) return
  if (props.detail.kind === 'equipment') emit('equip', item.id)
  else if (props.detail.kind === 'consumable' && props.detail.canUse) emit('use', item.id)
}
</script>

<template>
  <div class="inv">
    <header class="inv__head">
      <h2 class="inv__title">
        <img src="/assets/Icons/backpack.png" alt="" />
        Inventaire
      </h2>
      <span class="inv__count" v-tip="'Objets dans le sac'">
        <img src="/assets/Icons/backpack.png" alt="" />{{ total }}
      </span>
      <button type="button" class="rpg-modal__close inv__close" aria-label="Fermer" @click="emit('close')"></button>
    </header>

    <div class="inv__bar">
      <div class="inv__tabs" role="tablist" aria-label="Catégories">
        <button
          v-for="group in groups"
          :key="group.id"
          type="button"
          role="tab"
          class="inv__tab"
          :class="{ 'is-active': group.id === activeGroupId }"
          :aria-selected="group.id === activeGroupId"
          :aria-label="`${group.label} (${group.items.length})`"
          v-tip="tip(group.label)"
          @click="emit('tab', group.id)"
        >
          <img :src="trimmedIcon(group.icon)" alt="" />
          <span class="inv__tab-count">{{ group.items.length }}</span>
          <span v-if="group.hasNew" class="inv__dot" aria-hidden="true"></span>
        </button>
      </div>

      <div class="inv__worn" aria-label="Équipement porté">
        <button
          v-for="slot in equipped"
          :key="slot.id"
          type="button"
          class="inv__slot inv__slot--worn"
          :class="{ 'is-empty': !slot.item, 'is-selected': slot.item && slot.item.id === selectedId, 'is-perfect': slot.item?.perfect }"
          :style="slot.item ? { '--rarity': slot.item.color } : null"
          :disabled="!slot.item"
          :aria-label="slot.item ? `${slot.label} équipé : ${slot.item.name}` : `${slot.label} : vide`"
          v-tip="tip(slot.item ? `${slot.label} : ${slot.item.name}` : `${slot.label} : vide`)"
          @click="onSlotClick(slot.item, $event)"
        >
          <img :src="trimmedIcon(slot.item ? slot.item.icon : slot.icon)" :data-rarity="slot.item?.rarity" alt="" />
        </button>
      </div>
    </div>

    <div class="inv__body">
      <section class="inv__bag">
        <div v-if="activeGroup" ref="grid" class="inv__grid" role="group" :aria-label="activeGroup.label">
          <button
            v-for="item in items"
            :key="item.id"
            type="button"
            class="inv__slot"
            :class="{ 'is-selected': item.id === selectedId, 'is-perfect': item.perfect }"
            :style="{ '--rarity': item.color }"
            :aria-pressed="item.id === selectedId"
            :aria-label="item.name"
            v-tip="tip(item.name)"
            @click="onSlotClick(item, $event)"
            @dblclick="primaryAction(item)"
            @focus="emit('select', item.id)"
            @mouseenter="emit('seen', item.id)"
          >
            <img :src="trimmedIcon(item.icon)" :data-rarity="item.rarity" alt="" />
            <span v-if="item.quantity != null" class="inv__qty">{{ item.quantity }}</span>
            <img v-if="item.qualityIcon" class="inv__quality" :src="item.qualityIcon" alt="" />
            <span v-if="item.isNew" class="inv__dot inv__dot--slot" aria-hidden="true"></span>
          </button>
          <span v-for="index in fillers" :key="`empty-${index}`" class="inv__slot inv__slot--filler" aria-hidden="true"></span>
        </div>
        <p v-else class="inv__empty">
          <img src="/assets/Icons/backpack.png" alt="" />
          Sac vide
        </p>
      </section>

      <aside class="inv__detail" aria-live="polite">
        <div v-if="detail" class="inv__detail-inner">
          <div class="inv__sheet">
          <header class="inv__card">
            <div class="inv__slot inv__slot--big" :style="{ '--rarity': detail.color }">
              <img :src="trimmedIcon(detail.icon)" :data-rarity="detail.rarity" alt="" />
            </div>
            <div class="inv__card-text">
              <h3 class="inv__name" :style="{ color: detail.color }">{{ detail.name }}</h3>
              <div class="inv__chips">
                <span class="rpg-chip inv__chip-rarity" :style="{ '--rarity': detail.color }">{{ detail.rarityLabel }}</span>
                <span v-if="detail.quality" class="rpg-chip"><img :src="detail.quality.icon" alt="" />{{ detail.quality.label }}</span>
                <span v-if="detail.typeLabel" class="rpg-chip">{{ detail.typeLabel }}</span>
                <span v-if="detail.quantity != null" class="rpg-chip">×{{ detail.quantity }}</span>
                <span v-if="detail.equipped" class="rpg-chip inv__chip-worn">Équipé</span>
              </div>
            </div>
          </header>

          <div v-if="detail.stats.length" class="inv__stats">
            <div v-for="stat in detail.stats" :key="stat.id" class="inv__stat" v-tip="stat.tip">
              <img :src="stat.icon" alt="" />
              <span class="inv__stat-label">{{ stat.label }}</span>
              <strong>{{ stat.value }}</strong>
              <span v-if="stat.delta" class="inv__delta" :class="stat.delta > 0 ? 'is-up' : 'is-down'">
                {{ stat.delta > 0 ? '▲' : '▼' }}{{ Math.abs(stat.delta) }}
              </span>
            </div>
          </div>

          <p v-if="detail.description" class="inv__desc">{{ detail.description }}</p>

          <ul v-if="detail.affixes.length" class="inv__affixes">
            <li v-for="affix in detail.affixes" :key="affix">{{ affix }}</li>
          </ul>

          <div v-if="detail.versus" class="inv__versus">
            <p class="inv__versus-title">
              Face à
              <strong :style="{ color: detail.versus.color }">{{ detail.versus.name }}</strong>
            </p>
            <div v-if="detail.versus.deltas.length" class="inv__versus-rows">
              <span
                v-for="row in detail.versus.deltas"
                :key="row.id"
                class="inv__versus-row"
                :class="row.delta > 0 ? 'is-up' : 'is-down'"
              >
                {{ row.label }} <b>{{ row.text }}</b>
              </span>
            </div>
          </div>

          </div>

          <div ref="actions" class="inv__actions">
            <RpgButton
              v-if="detail.kind === 'equipment' && !detail.equipped"
              variant="gold"
              size="sm"
              :icon="detail.slotIcon"
              @click="emit('equip', detail.id)"
            >
              Équiper
            </RpgButton>
            <RpgButton
              v-if="detail.equipped"
              variant="slate"
              size="sm"
              :icon="detail.slotIcon"
              @click="emit('unequip', detail.slot)"
            >
              Retirer
            </RpgButton>
            <span v-if="detail.kind === 'consumable'" class="inv__action-wrap" v-tip="detail.useReason">
              <RpgButton
                variant="green"
                size="sm"
                icon="/assets/Icons/use_action.svg"
                :disabled="!detail.canUse"
                @click="emit('use', detail.id)"
              >
                Utiliser
              </RpgButton>
            </span>
            <RpgButton
              v-if="detail.kind === 'equipment' && !detail.equipped"
              variant="slate"
              size="sm"
              icon="/assets/Icons/recycle.png"
              @click="emit('recycle', detail.id)"
            >
              Recycler
            </RpgButton>
            <RpgButton v-if="!detail.equipped" size="sm" icon="/assets/Icons/gold_coin.png" @click="emit('sell', detail.id)">
              Vendre {{ detail.sellPrice }}
            </RpgButton>
          </div>
        </div>
        <p v-else class="inv__empty inv__empty--detail">
          <img src="/assets/Icons/backpack.png" alt="" />
          Choisis un objet
        </p>
      </aside>
    </div>

    <footer class="inv__foot">
      <RpgButton
        v-if="activeGroup"
        variant="red"
        size="sm"
        icon="/assets/Icons/gold_coin.png"
        :disabled="!items.length"
        @click="emit('sell-all')"
      >
        Tout vendre : {{ activeGroup.label }}
      </RpgButton>
    </footer>
  </div>
</template>

<style>
.inv {
  --slot: clamp(46px, 5.6vw, 64px);
  --inv-min-rows: 5;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-areas:
    'head'
    'bar'
    'body'
    'foot';
  gap: calc(var(--px-ui) * 5);
  min-height: 0;
  color: var(--text);
  font-family: var(--font-ui);
}

/* ───────── En-tête ───────── */
.inv__head {
  grid-area: head;
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 5);
}

/* sceau de fermeture : dans l'en-tête (la fenêtre héritée rogne ce qui dépasse) */
.inv .inv__close.rpg-modal__close {
  position: static;
  flex: none;
}

.inv .inv__title {
  display: inline-flex;
  align-items: center;
  gap: calc(var(--px-ui) * 4);
  margin: 0;
  flex: 1;
}

.inv__title img,
.inv__count img {
  width: calc(var(--px-ui) * 12);
  height: calc(var(--px-ui) * 12);
  object-fit: contain;
  image-rendering: pixelated;
}

.inv__count {
  display: inline-flex;
  align-items: center;
  gap: calc(var(--px-ui) * 2);
  color: var(--text-dim);
  font: 700 1rem/1 var(--font-ui);
}

.inv__count img {
  width: calc(var(--px-ui) * 8);
  height: calc(var(--px-ui) * 8);
  opacity: 0.8;
}

/* ───────── Onglets + équipement porté ───────── */
.inv__bar {
  grid-area: bar;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: calc(var(--px-ui) * 6);
  flex-wrap: wrap;
}

.inv__tabs {
  display: flex;
  gap: calc(var(--px-ui) * 3);
}

.inv .inv__tab {
  position: relative;
  display: grid;
  place-items: center;
  width: calc(var(--slot) * 0.92);
  height: calc(var(--slot) * 0.92);
  min-height: 0;
  border: solid transparent;
  border-width: calc(var(--px-ui) * 4);
  border-image: var(--img-btn-wood) 4 fill / calc(var(--px-ui) * 4) / 0 stretch;
  border-radius: 0;
  padding: 0;
  background: none;
  box-shadow: none;
  cursor: pointer;
  filter: brightness(0.78) saturate(0.8);
  transition: filter 90ms steps(2), translate 90ms steps(2);
}

.inv .inv__tab:hover {
  filter: brightness(1);
}

.inv .inv__tab.is-active {
  border-image-source: var(--img-btn-gold);
  filter: none;
  translate: 0 calc(var(--px-ui) * -2);
}

.inv__tab img {
  width: 62%;
  height: 62%;
  object-fit: contain;
  image-rendering: pixelated;
}

.inv__tab-count {
  position: absolute;
  right: calc(var(--px-ui) * -3);
  bottom: calc(var(--px-ui) * -4);
  min-width: calc(var(--px-ui) * 8);
  padding: 0 calc(var(--px-ui) * 1.5);
  background: var(--wood-900);
  box-shadow: 0 0 0 var(--px-ui) var(--wood-500);
  color: var(--text);
  font: 700 0.72rem/1.35 var(--font-ui);
  text-align: center;
}

.inv__worn {
  display: flex;
  gap: calc(var(--px-ui) * 3);
  padding-left: calc(var(--px-ui) * 6);
  border-left: var(--px-ui) solid var(--wood-500);
}

/* ───────── Cases ───────── */
.inv .inv__slot {
  position: relative;
  display: grid;
  place-items: center;
  aspect-ratio: 1;
  min-width: 0;
  min-height: 0;
  border: solid transparent;
  border-width: calc(var(--px-ui) * 4);
  border-image: var(--img-panel-inset) 4 fill / calc(var(--px-ui) * 4) / 0 repeat;
  border-radius: 0;
  padding: calc(var(--px-ui) * 1);
  background: none;
  box-shadow: none;
  color: inherit;
  opacity: 1;
  overflow: visible;
}

/* Rareté : liseré + lueur montante. En pseudo-élément, car un box-shadow inset
   serait recouvert par le remplissage du border-image. */
.inv__slot::before {
  content: '';
  position: absolute;
  inset: calc(var(--px-ui) * -1);
  background: linear-gradient(to top, color-mix(in srgb, var(--rarity, transparent) 30%, transparent), transparent 62%);
  box-shadow: inset 0 0 0 var(--px-ui) var(--rarity, transparent);
  pointer-events: none;
}

.inv__slot > * {
  position: relative;
}

.inv__slot > .inv__qty,
.inv__slot > .inv__quality,
.inv__slot > .inv__dot {
  position: absolute;
}

.inv button.inv__slot {
  cursor: pointer;
  transition: filter 90ms steps(2), translate 90ms steps(2);
}

.inv button.inv__slot:hover:enabled {
  filter: brightness(1.22);
  translate: 0 calc(var(--px-ui) * -1);
}

.inv .inv__slot.is-selected {
  box-shadow:
    0 0 0 var(--px-ui) var(--wood-900),
    0 0 0 calc(var(--px-ui) * 2.5) var(--gold-hi);
  z-index: 1;
}

.inv .inv__slot:focus-visible {
  outline: var(--px-ui) solid var(--gold-glint);
  outline-offset: calc(var(--px-ui) * 2);
}

/* Icône en absolu : sa hauteur en % reste définie même pour une image très haute (torche). */
.inv__slot > img:first-child {
  position: absolute;
  inset: 10%;
  width: 80%;
  height: 80%;
  object-fit: contain;
  image-rendering: pixelated;
  pointer-events: none;
}

.inv__slot img[data-rarity='legendary'] {
  filter: drop-shadow(0 0 3px rgba(255, 200, 70, 0.9));
}

.inv__slot img[data-rarity='mythic'] {
  filter: drop-shadow(0 0 3px rgba(255, 110, 200, 0.9));
}

.inv .inv__slot--filler {
  opacity: 0.5;
}

.inv .inv__slot--worn {
  width: calc(var(--slot) * 0.92);
}

.inv .inv__slot--worn.is-empty {
  cursor: default;
}

.inv .inv__slot--worn.is-empty img {
  filter: grayscale(1) brightness(0.55);
  opacity: 0.45;
}

.inv .inv__slot--big {
  width: calc(var(--slot) * 1.25);
  flex: none;
}

.inv__qty {
  position: absolute;
  right: 0;
  bottom: calc(var(--px-ui) * -1);
  padding: 0 calc(var(--px-ui) * 1.5);
  background: rgba(15, 8, 4, 0.82);
  color: var(--gold-glint);
  font: 700 0.82rem/1.2 var(--font-ui);
  text-shadow: var(--shadow-text);
}

.inv__quality {
  position: absolute;
  left: 0;
  bottom: 0;
  width: 34%;
  height: 34%;
  object-fit: contain;
}

.inv__dot {
  position: absolute;
  top: calc(var(--px-ui) * -2);
  right: calc(var(--px-ui) * -2);
  width: calc(var(--px-ui) * 4);
  height: calc(var(--px-ui) * 4);
  background: var(--ember);
  box-shadow: 0 0 0 var(--px-ui) #4a1806;
  animation: inv-blink 1.1s steps(2) infinite;
}

.inv__dot--slot {
  top: calc(var(--px-ui) * 0.5);
  right: calc(var(--px-ui) * 0.5);
}

@keyframes inv-blink {
  50% {
    background: var(--gold-glint);
  }
}

/* Qualité parfaite : reflet qui balaie la case */
.inv__slot.is-perfect::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(115deg, transparent 38%, rgba(255, 244, 200, 0.5) 50%, transparent 62%);
  background-size: 300% 100%;
  animation: inv-shine 2.8s steps(14) infinite;
  pointer-events: none;
}

@keyframes inv-shine {
  from {
    background-position: 120% 0;
  }
  to {
    background-position: -60% 0;
  }
}

/* ───────── Corps : sac + fiche ───────── */
.inv__body {
  grid-area: body;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 340px);
  gap: calc(var(--px-ui) * 6);
  min-height: 0;
}

.inv__bag {
  min-height: 0;
  max-height: min(56dvh, 440px);
  overflow-y: auto;
  padding: calc(var(--px-ui) * 4);
  background: rgba(10, 6, 3, 0.42);
  box-shadow: inset 0 0 0 var(--px-ui) var(--wood-900);
  scrollbar-width: thin;
  scrollbar-color: var(--copper) var(--wood-900);
}

.inv__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(var(--slot), 1fr));
  gap: calc(var(--px-ui) * 3);
}

.inv__empty {
  display: grid;
  justify-items: center;
  gap: calc(var(--px-ui) * 4);
  margin: 0;
  padding: calc(var(--px-ui) * 16) 0;
  color: var(--text-faint);
  font-size: 1rem;
}

.inv__empty img {
  width: calc(var(--px-ui) * 24);
  height: calc(var(--px-ui) * 24);
  image-rendering: pixelated;
  filter: grayscale(1) brightness(0.6);
  opacity: 0.6;
}

.inv__detail {
  position: relative;
  min-width: 0;
  min-height: 220px;
  border: solid transparent;
  border-width: calc(var(--px-ui) * 4);
  border-image: var(--img-panel-inset) 4 fill / calc(var(--px-ui) * 4) / 0 repeat;
}

/* La fiche ne dicte pas la hauteur de la fenêtre : c'est le sac qui la fixe.
   Le texte défile si l'objet a beaucoup de bonus ; les actions restent visibles. */
.inv__detail-inner {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
}

.inv__sheet {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: calc(var(--px-ui) * 5);
  padding: calc(var(--px-ui) * 4);
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--copper) var(--wood-900);
}

.inv__card {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 5);
}

.inv__card-text {
  min-width: 0;
  display: grid;
  gap: calc(var(--px-ui) * 3);
}

.inv .inv__name {
  margin: 0;
  font: 700 1.12rem/1.15 var(--font-ui);
  text-shadow: var(--shadow-text);
  overflow-wrap: anywhere;
}

.inv__chips {
  display: flex;
  flex-wrap: wrap;
  gap: calc(var(--px-ui) * 3);
}

.inv__chip-rarity.rpg-chip {
  color: var(--rarity);
  box-shadow:
    0 0 0 var(--px-ui) var(--wood-900),
    inset 0 0 0 var(--px-ui) var(--rarity);
}

.inv__chip-worn.rpg-chip {
  background: var(--xp-lo);
  color: var(--xp-hi);
}

.inv__stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: calc(var(--px-ui) * 3);
}

.inv__stat {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 3);
  padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 4);
  background: var(--wood-800);
  box-shadow: 0 0 0 var(--px-ui) var(--wood-900);
  font-size: 1rem;
}

.inv__stat img {
  width: calc(var(--px-ui) * 9);
  height: calc(var(--px-ui) * 9);
  object-fit: contain;
  image-rendering: pixelated;
}

.inv__stat-label {
  color: var(--text-dim);
  font-size: 0.8rem;
  font-weight: 700;
}

.inv__stat strong {
  font-size: 1.1rem;
}

.inv__delta {
  margin-left: auto;
  font-size: 0.85rem;
  font-weight: 700;
}

.inv .is-up {
  color: var(--xp-hi);
}

.inv .is-down {
  color: var(--hp-hi);
}

.inv .inv__desc {
  margin: 0;
  color: var(--text-dim);
  font-size: 0.92rem;
  line-height: 1.3;
}

.inv .inv__affixes {
  display: grid;
  gap: calc(var(--px-ui) * 1.5);
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 0.9rem;
  line-height: 1.25;
}

.inv .inv__affixes li {
  margin: 0;
  padding: 0 0 0 calc(var(--px-ui) * 7);
  border: 0;
  background: none;
  position: relative;
}

.inv__affixes li::before {
  content: '';
  position: absolute;
  left: calc(var(--px-ui) * 1);
  top: 0.42em;
  width: calc(var(--px-ui) * 3);
  height: calc(var(--px-ui) * 3);
  background: var(--gold);
  rotate: 45deg;
}

.inv__versus {
  display: grid;
  gap: calc(var(--px-ui) * 3);
  padding-top: calc(var(--px-ui) * 4);
  border-top: var(--px-ui) solid var(--wood-500);
}

.inv .inv__versus-title {
  margin: 0;
  color: var(--text-faint);
  font-size: 0.82rem;
}

.inv__versus-rows {
  display: flex;
  flex-wrap: wrap;
  gap: calc(var(--px-ui) * 2) calc(var(--px-ui) * 6);
  font-size: 0.86rem;
}

.inv__actions {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  gap: calc(var(--px-ui) * 4);
  padding: calc(var(--px-ui) * 4);
  background: rgba(10, 6, 3, 0.45);
  box-shadow: 0 calc(var(--px-ui) * -1) 0 var(--wood-900);
}

.inv__action-wrap {
  display: inline-flex;
}

.inv__foot {
  grid-area: foot;
  display: flex;
  justify-content: flex-end;
}

/* ───────── Écrans étroits : la fiche passe sous le sac ───────── */
@media (max-width: 760px) {
  .inv {
    --slot: clamp(40px, 13vw, 56px);
    --inv-min-rows: 3;
    gap: calc(var(--px-ui) * 4);
  }

  .inv__detail {
    min-height: 0;
  }

  .inv__detail-inner {
    position: static;
  }

  .inv__sheet {
    overflow: visible;
  }

  .inv__body {
    grid-template-columns: minmax(0, 1fr);
    gap: calc(var(--px-ui) * 4);
  }

  .inv__bag {
    max-height: calc(var(--slot) * 3.45 + var(--px-ui) * 14);
  }

  .inv__worn {
    padding-left: 0;
    border-left: 0;
  }

  .inv .inv__slot--big {
    width: var(--slot);
  }

  .inv__actions .rpg-btn {
    flex: 1 1 auto;
  }
}

/* Paysage mobile : sac et fiche côte à côte, hauteur comptée */
@media (max-height: 520px) and (orientation: landscape) {
  .inv {
    --slot: clamp(40px, 6.4vw, 52px);
    --inv-min-rows: 3;
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas:
      'head head'
      'bar foot'
      'body body';
    gap: calc(var(--px-ui) * 3) calc(var(--px-ui) * 6);
  }

  .inv__foot {
    align-items: flex-end;
  }

  .inv__body {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  }

  .inv__bag {
    max-height: calc(100dvh - 196px);
  }

  .inv__detail {
    min-height: 0;
  }

  .inv__detail-inner {
    position: absolute;
  }

  .inv__sheet {
    overflow-y: auto;
    gap: calc(var(--px-ui) * 3);
  }

  .inv .inv__slot--big {
    width: var(--slot);
  }

  .inv__actions {
    padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 4);
  }
}

@media (prefers-reduced-motion: reduce) {
  .inv__dot,
  .inv__slot.is-perfect::after {
    animation: none;
  }
}
</style>
