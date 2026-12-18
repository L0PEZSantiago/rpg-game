<script setup>
import ItemSlot from './ItemSlot.vue'
import { GLYPHS } from '../icons/glyphs'

/**
 * Fiche d'un objet : grande icône, nom, pastilles, stats avec écart face à
 * l'objet porté, description, bonus. Sans action : le parent place ses boutons.
 *
 *   detail = Case + { rarityLabel, quality, typeLabel, equipped, description,
 *                     stats: [{ id, label, icon, tip, value, delta, deltaText?, deltaTone? }], affixes: [],
 *                       (deltaText : un écart en fourchette, « ▲5–8 » ; deltaTone 'mixed' : mieux ou moins bien)
 *                     versus: { name, color, deltas: [{ id, label, text, delta }] } | null,
 *                     wield: { ok, text } | null — pour une arme : qui la manie, et si le héros le peut }
 */
defineProps({
  detail: { type: Object, required: true },
  compact: { type: Boolean, default: false },
})
</script>

<template>
  <div class="rpg-sheet" :class="{ 'rpg-sheet--compact': compact }">
    <header class="rpg-sheet__card">
      <ItemSlot as="div" class="rpg-sheet__icon" :item="{ ...detail, quantity: null, isNew: false, qualityIcon: '' }" />
      <div class="rpg-sheet__title">
        <h3 class="rpg-sheet__name" :style="{ color: detail.color }">{{ detail.name }}</h3>
        <div class="rpg-sheet__chips">
          <span v-if="detail.rarityLabel" class="rpg-chip rpg-sheet__rarity" :style="{ '--rarity': detail.color }">{{ detail.rarityLabel }}</span>
          <span v-if="detail.quality" class="rpg-chip"><img :src="detail.quality.icon" alt="" />{{ detail.quality.label }}</span>
          <span v-if="detail.typeLabel" class="rpg-chip">{{ detail.typeLabel }}</span>
          <span v-if="detail.quantity != null" class="rpg-chip">×{{ detail.quantity }}</span>
          <span v-if="detail.equipped" class="rpg-chip rpg-sheet__worn">Équipé</span>
        </div>
      </div>
    </header>

    <p v-if="detail.wield" class="rpg-sheet__wield" :class="{ 'is-bad': !detail.wield.ok }">
      <img :src="detail.wield.ok ? GLYPHS.check : GLYPHS.lock" alt="" />
      <span>{{ detail.wield.text }}</span>
    </p>

    <div v-if="detail.stats?.length" class="rpg-sheet__stats" :class="{ 'rpg-sheet__stats--ranges': detail.stats.some((stat) => stat.deltaText || typeof stat.value === 'string') }">
      <div v-for="stat in detail.stats" :key="stat.id" class="rpg-sheet__stat" v-tip="stat.tip">
        <img :src="stat.icon" alt="" />
        <span class="rpg-sheet__stat-label">{{ stat.label }}</span>
        <strong>{{ stat.value }}</strong>
        <span v-if="stat.deltaText" class="rpg-sheet__delta" :class="stat.deltaTone === 'mixed' ? 'is-mixed' : stat.delta > 0 ? 'is-up' : 'is-down'">
          {{ stat.deltaText }}
        </span>
        <span v-else-if="stat.delta" class="rpg-sheet__delta" :class="stat.delta > 0 ? 'is-up' : 'is-down'">
          {{ stat.delta > 0 ? '▲' : '▼' }}{{ Math.abs(stat.delta) }}
        </span>
      </div>
    </div>

    <p v-if="detail.description" class="rpg-sheet__desc">{{ detail.description }}</p>

    <ul v-if="detail.affixes?.length" class="rpg-sheet__affixes">
      <li v-for="affix in detail.affixes" :key="affix">{{ affix }}</li>
    </ul>

    <div v-if="detail.versus" class="rpg-sheet__versus">
      <p class="rpg-sheet__versus-title">
        Face à
        <strong :style="{ color: detail.versus.color }">{{ detail.versus.name }}</strong>
      </p>
      <div v-if="detail.versus.deltas.length" class="rpg-sheet__versus-rows">
        <span v-for="row in detail.versus.deltas" :key="row.id" :class="row.delta > 0 ? 'is-up' : 'is-down'">
          {{ row.label }} <b>{{ row.text }}</b>
        </span>
      </div>
    </div>

    <slot />
  </div>
</template>

<style>
.rpg-sheet {
  display: flex;
  flex-direction: column;
  gap: calc(var(--px-ui) * 5);
  min-width: 0;
  color: var(--text);
  font-family: var(--font-ui);
  text-align: left;
}

.rpg-sheet__card {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 5);
}

.rpg-sheet .rpg-sheet__icon {
  width: var(--sheet-icon, 80px);
  flex: none;
}

.rpg-sheet--compact .rpg-sheet__icon {
  width: var(--sheet-icon, 56px);
}

.rpg-sheet__title {
  min-width: 0;
  display: grid;
  gap: calc(var(--px-ui) * 3);
}

.rpg-sheet.rpg-sheet .rpg-sheet__name {
  margin: 0;
  font: 700 1.12rem/1.15 var(--font-ui);
  letter-spacing: 0;
  text-shadow: var(--shadow-text);
  overflow-wrap: anywhere;
}

.rpg-sheet__chips {
  display: flex;
  flex-wrap: wrap;
  gap: calc(var(--px-ui) * 3);
}

.rpg-sheet__rarity.rpg-chip {
  color: var(--rarity);
  box-shadow:
    0 0 0 var(--px-ui) var(--wood-900),
    inset 0 0 0 var(--px-ui) var(--rarity);
}

.rpg-sheet__worn.rpg-chip {
  background: var(--xp-lo);
  color: var(--xp-hi);
}

/* Arme : qui la manie. En rouge quand le héros n'en fait pas partie. */
.rpg-sheet__wield {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 3);
  margin: 0;
  color: var(--text-dim);
  font-size: 0.92rem;
  line-height: 1.25;
}

.rpg-sheet__wield img {
  flex: none;
  width: calc(var(--px-ui) * 9);
  height: calc(var(--px-ui) * 9);
  object-fit: contain;
}

.rpg-sheet__wield.is-bad {
  padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 4);
  background: rgba(74, 16, 12, 0.6);
  box-shadow: inset 0 0 0 var(--px-ui) #a8472f;
  color: #ffc9b8;
}

.rpg-sheet__stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: calc(var(--px-ui) * 3);
}

/* (des fourchettes, « 10–13 ▲5–8 » : une tuile par ligne, rien ne se coupe) */
.rpg-sheet__stats--ranges {
  grid-template-columns: minmax(0, 1fr);
}

.rpg-sheet__stat strong,
.rpg-sheet__delta {
  white-space: nowrap;
}

.rpg-sheet__stat {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 3);
  padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 4);
  background: var(--wood-800);
  box-shadow: 0 0 0 var(--px-ui) var(--wood-900);
  font-size: 1rem;
}

.rpg-sheet__stat img {
  width: calc(var(--px-ui) * 9);
  height: calc(var(--px-ui) * 9);
  object-fit: contain;
  image-rendering: pixelated;
}

.rpg-sheet__stat-label {
  color: var(--text-dim);
  font-size: 0.86rem;
  font-weight: 700;
}

.rpg-sheet__stat strong {
  font-size: 1.1rem;
}

.rpg-sheet__delta {
  margin-left: auto;
  font-size: 0.9rem;
  font-weight: 700;
}

.rpg-sheet .is-up {
  color: var(--xp-hi);
}

.rpg-sheet .is-mixed {
  color: var(--gold, #e2a93f);
}

.rpg-sheet .is-down {
  color: var(--hp-hi);
}

.rpg-sheet.rpg-sheet .rpg-sheet__desc {
  margin: 0;
  color: var(--text-dim);
  font-size: 0.95rem;
  line-height: 1.3;
}

.rpg-sheet.rpg-sheet .rpg-sheet__affixes {
  display: grid;
  gap: calc(var(--px-ui) * 1.5);
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 0.95rem;
  line-height: 1.25;
}

.rpg-sheet.rpg-sheet .rpg-sheet__affixes li {
  position: relative;
  display: block;
  margin: 0;
  padding: 0 0 0 calc(var(--px-ui) * 7);
  border: 0;
  background: none;
}

.rpg-sheet__affixes li::before {
  content: '';
  position: absolute;
  left: calc(var(--px-ui) * 1);
  top: 0.42em;
  width: calc(var(--px-ui) * 3);
  height: calc(var(--px-ui) * 3);
  background: var(--gold);
  rotate: 45deg;
}

.rpg-sheet__versus {
  display: grid;
  gap: calc(var(--px-ui) * 3);
  padding-top: calc(var(--px-ui) * 4);
  border-top: var(--px-ui) solid var(--wood-500);
}

.rpg-sheet.rpg-sheet .rpg-sheet__versus-title {
  margin: 0;
  color: var(--text-faint);
  font-size: 0.9rem;
}

.rpg-sheet__versus-rows {
  display: flex;
  flex-wrap: wrap;
  gap: calc(var(--px-ui) * 2) calc(var(--px-ui) * 6);
  font-size: 0.9rem;
}
</style>
