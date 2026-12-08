<script setup>
import { computed } from 'vue'
import { GLYPHS } from '../icons/glyphs'
import { trimmedIcon } from '../icons/trimIcon'

/**
 * Case d'objet : cadre creusé, icône recadrée, liseré à la couleur de rareté.
 *
 *   item        : { id, icon, name, color, rarity, quantity?, isNew?, perfect?, qualityIcon?, unusable? } ou null (case vide)
 *                 `unusable` : arme que le héros ne peut pas manier — la case porte un cadenas
 *                 `upgrade`  : meilleur que l'objet porté au même emplacement — la case porte une flèche
 *   as          : 'button' (défaut, cliquable) | 'div' | 'span' (décor)
 *   placeholder : icône grisée affichée quand la case est vide (emplacement d'équipement)
 *   price       : étiquette de prix (marchands) ; `sold` barre la case ; `dim` l'éteint (hors de portée)
 *
 * La taille vient du parent (largeur ou colonne de grille) : la case est toujours carrée.
 */
const props = defineProps({
  item: { type: Object, default: null },
  as: { type: String, default: 'button' },
  selected: { type: Boolean, default: false },
  placeholder: { type: String, default: '' },
  price: { type: [Number, String], default: null },
  affordable: { type: Boolean, default: true },
  sold: { type: Boolean, default: false },
  dim: { type: Boolean, default: false },
  label: { type: String, default: '' },
})

const isButton = computed(() => props.as === 'button')
const icon = computed(() => (props.item ? props.item.icon : props.placeholder))
</script>

<template>
  <component
    :is="as"
    class="rpg-slot"
    :class="{
      'is-empty': !item,
      'is-selected': selected,
      'is-perfect': item?.perfect,
      'is-unusable': item?.unusable,
      'is-sold': sold,
      'is-dim': dim,
      'rpg-slot--static': !isButton,
    }"
    :style="item ? { '--rarity': item.color } : null"
    :type="isButton ? 'button' : undefined"
    :disabled="isButton ? !item : undefined"
    :aria-label="isButton ? label || (item ? `${item.name}${item.unusable ? ' (non maniable)' : ''}${item.upgrade ? ' (mieux que ton équipement)' : ''}` : 'Case vide') : undefined"
    :aria-pressed="isButton && item ? selected : undefined"
  >
    <img v-if="icon" class="rpg-slot__icon" :src="trimmedIcon(icon)" :data-rarity="item?.rarity" alt="" />
    <span v-if="item && item.quantity != null" class="rpg-slot__qty">{{ item.quantity }}</span>
    <img v-if="item?.qualityIcon" class="rpg-slot__quality" :src="item.qualityIcon" alt="" />
    <img v-if="item?.unusable" class="rpg-slot__lock" :src="GLYPHS.lock" alt="" />
    <img v-else-if="item?.upgrade" class="rpg-slot__up" :src="GLYPHS.up" alt="" />
    <span v-if="item?.isNew" class="rpg-slot__dot" aria-hidden="true"></span>
    <span v-if="price != null && !sold" class="rpg-slot__price" :class="{ 'is-short': !affordable }">
      {{ price }}<img src="/assets/Icons/gold_coin.png" alt="" />
    </span>
    <slot />
  </component>
</template>

<style>
.rpg-slot.rpg-slot {
  position: relative;
  display: grid;
  place-items: center;
  aspect-ratio: 1;
  min-width: 0;
  min-height: 0;
  box-sizing: border-box;
  border: solid transparent;
  border-width: calc(var(--px-ui) * 4);
  border-image: var(--img-panel-inset) 4 fill / calc(var(--px-ui) * 4) / 0 repeat;
  border-radius: 0;
  margin: 0;
  padding: calc(var(--px-ui) * 1);
  background: none;
  box-shadow: none;
  color: inherit;
  opacity: 1;
  overflow: visible;
  transform: none;
}

/* Rareté : liseré + lueur montante. En pseudo-élément, car un box-shadow inset
   serait recouvert par le remplissage du border-image. */
.rpg-slot::before {
  content: '';
  position: absolute;
  inset: calc(var(--px-ui) * -1);
  background: linear-gradient(to top, color-mix(in srgb, var(--rarity, transparent) 30%, transparent), transparent 62%);
  box-shadow: inset 0 0 0 var(--px-ui) var(--rarity, transparent);
  pointer-events: none;
}

button.rpg-slot.rpg-slot {
  cursor: pointer;
  transition: filter 90ms steps(2), translate 90ms steps(2);
}

button.rpg-slot.rpg-slot:hover:enabled {
  background: none;
  filter: brightness(1.22);
  translate: 0 calc(var(--px-ui) * -1);
}

button.rpg-slot.rpg-slot:disabled {
  cursor: default;
  filter: none;
}

.rpg-slot.rpg-slot.is-selected {
  box-shadow:
    0 0 0 var(--px-ui) var(--wood-900),
    0 0 0 calc(var(--px-ui) * 2.5) var(--gold-hi);
  z-index: 1;
}

.rpg-slot.rpg-slot:focus-visible {
  outline: var(--px-ui) solid var(--gold-glint);
  outline-offset: calc(var(--px-ui) * 2);
}

/* Icône en absolu : sa hauteur en % reste définie même pour une image très haute (torche). */
.rpg-slot__icon {
  position: absolute;
  inset: 10%;
  width: 80%;
  height: 80%;
  object-fit: contain;
  image-rendering: pixelated;
  pointer-events: none;
}

.rpg-slot__icon[data-rarity='legendary'] {
  filter: drop-shadow(0 0 3px rgba(255, 200, 70, 0.9));
}

.rpg-slot__icon[data-rarity='mythic'] {
  filter: drop-shadow(0 0 3px rgba(255, 110, 200, 0.9));
}

.rpg-slot__icon[data-rarity='unique'] {
  filter: drop-shadow(0 0 3px rgba(255, 110, 20, 0.95)) drop-shadow(0 0 7px rgba(255, 60, 0, 0.6));
}

.rpg-slot.is-empty .rpg-slot__icon {
  filter: grayscale(1) brightness(0.55);
  opacity: 0.45;
}

.rpg-slot.rpg-slot--filler {
  opacity: 0.5;
}

.rpg-slot__qty {
  position: absolute;
  right: 0;
  bottom: calc(var(--px-ui) * -1);
  padding: 0 calc(var(--px-ui) * 1.5);
  background: rgba(15, 8, 4, 0.82);
  color: var(--gold-glint);
  font: 700 0.9rem/1.2 var(--font-ui);
  text-shadow: var(--shadow-text);
}

/* avec une étiquette de prix en bas, la quantité monte dans le coin haut */
.rpg-slot:has(.rpg-slot__price) .rpg-slot__qty {
  top: calc(var(--px-ui) * -1);
  bottom: auto;
}

.rpg-slot__quality {
  position: absolute;
  left: 0;
  bottom: 0;
  width: 34%;
  height: 34%;
  object-fit: contain;
}

.rpg-slot__dot,
.rpg-dot {
  position: absolute;
  top: calc(var(--px-ui) * 0.5);
  right: calc(var(--px-ui) * 0.5);
  width: calc(var(--px-ui) * 4);
  height: calc(var(--px-ui) * 4);
  background: var(--ember);
  box-shadow: 0 0 0 var(--px-ui) #4a1806;
  animation: rpg-dot-blink 1.1s steps(2) infinite;
}

@keyframes rpg-dot-blink {
  50% {
    background: var(--gold-glint);
  }
}

/* Étiquette de prix : accrochée sous la case */
.rpg-slot__price {
  position: absolute;
  left: 50%;
  bottom: calc(var(--px-ui) * -5);
  translate: -50% 0;
  display: inline-flex;
  align-items: center;
  gap: calc(var(--px-ui) * 1);
  padding: 0 calc(var(--px-ui) * 2);
  background: var(--wood-900);
  box-shadow: 0 0 0 var(--px-ui) var(--gold-lo);
  color: var(--gold-hi);
  font: 700 0.86rem/1.35 var(--font-ui);
  white-space: nowrap;
}

.rpg-slot__price.is-short {
  box-shadow: 0 0 0 var(--px-ui) var(--hp-lo);
  color: var(--hp-hi);
}

.rpg-slot__price img {
  width: calc(var(--px-ui) * 6);
  height: calc(var(--px-ui) * 6);
  image-rendering: pixelated;
}

.rpg-slot.is-dim .rpg-slot__icon {
  filter: grayscale(0.85) brightness(0.6);
}

/* Arme d'une autre classe : icône éteinte, cadenas dans le coin */
.rpg-slot.is-unusable .rpg-slot__icon {
  filter: grayscale(0.75) brightness(0.7);
}

.rpg-slot__up {
  position: absolute;
  top: calc(var(--px-ui) * 1);
  left: calc(var(--px-ui) * 1);
  z-index: 1;
  width: 34%;
  max-width: 22px;
  aspect-ratio: 1;
  image-rendering: pixelated;
  filter: drop-shadow(0 0 2px #000) drop-shadow(0 0 4px rgba(120, 255, 140, 0.9)) hue-rotate(70deg) saturate(1.6);
  pointer-events: none;
}

.rpg-slot__lock {
  position: absolute;
  top: 0;
  left: 0;
  width: 36%;
  height: 36%;
  object-fit: contain;
  filter: drop-shadow(0 var(--px-ui) 0 rgba(0, 0, 0, 0.7));
}

.rpg-slot.is-sold .rpg-slot__icon {
  filter: grayscale(1) brightness(0.5);
  opacity: 0.5;
}

.rpg-slot.is-sold::after {
  content: '';
  position: absolute;
  inset: 12%;
  background:
    linear-gradient(45deg, transparent 46%, var(--hp) 46%, var(--hp) 54%, transparent 54%),
    linear-gradient(-45deg, transparent 46%, var(--hp) 46%, var(--hp) 54%, transparent 54%);
  opacity: 0.85;
  pointer-events: none;
}

/* Qualité parfaite : reflet qui balaie la case */
.rpg-slot.is-perfect:not(.is-sold)::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(115deg, transparent 38%, rgba(255, 244, 200, 0.5) 50%, transparent 62%);
  background-size: 300% 100%;
  animation: rpg-slot-shine 2.8s steps(14) infinite;
  pointer-events: none;
}

@keyframes rpg-slot-shine {
  from {
    background-position: 120% 0;
  }
  to {
    background-position: -60% 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .rpg-slot__dot,
  .rpg-dot,
  .rpg-slot.is-perfect::after {
    animation: none;
  }
}
</style>
