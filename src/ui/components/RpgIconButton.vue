<script setup>
/**
 * Médaillon cliquable : une icône, pas de texte visible.
 * `label` est obligatoire (nom accessible + infobulle au survol / focus).
 */
import { GLYPHS } from '../icons/glyphs'
import { trimmedIcon } from '../icons/trimIcon'

defineProps({
  icon: { type: String, required: true },
  label: { type: String, required: true },
  active: { type: Boolean, default: false },
  badge: { type: [Number, String], default: 0 },
  /** 'up' : la pastille signale quelque chose de mieux (dorée, flèche, elle palpite). */
  badgeTone: { type: String, default: '' },
  size: { type: String, default: 'md' },
  tipSide: { type: String, default: 'bottom' },
})
</script>

<template>
  <button
    type="button"
    class="rpg-ibtn"
    :class="[size === 'lg' && 'rpg-ibtn--lg', active && 'is-active', badge && badgeTone === 'up' && 'has-upgrade']"
    :aria-label="label"
    :aria-pressed="active || undefined"
  >
    <img class="rpg-ibtn__icon" :src="trimmedIcon(icon)" alt="" />
    <span v-if="badge" class="rpg-badge" :class="{ 'rpg-badge--up': badgeTone === 'up' }">
      <img v-if="badgeTone === 'up'" :src="GLYPHS.up" alt="" />{{ badge }}
    </span>
    <span class="rpg-ibtn__tip" :class="`rpg-ibtn__tip--${tipSide}`" aria-hidden="true">{{ label }}</span>
  </button>
</template>

<style>
/* pastille « mieux que ce que tu portes » : dorée, avec une flèche, et le médaillon palpite */
.rpg-badge.rpg-badge--up {
  display: inline-flex;
  align-items: center;
  gap: calc(var(--px-ui) * 1);
  min-width: calc(var(--px-ui) * 13);
  height: calc(var(--px-ui) * 11);
  background: var(--gold);
  box-shadow:
    0 0 0 var(--px-ui) var(--wood-900),
    inset var(--px-ui) var(--px-ui) 0 var(--gold-glint),
    0 0 10px rgba(255, 200, 80, 0.8);
  color: #3a1d08;
  font-size: 0.9rem;
  animation: rpg-badge-up 1s steps(4) infinite;
}

.rpg-badge--up img {
  width: calc(var(--px-ui) * 6);
  height: calc(var(--px-ui) * 6);
  image-rendering: pixelated;
  filter: brightness(0.25);
}

.rpg-ibtn.has-upgrade .rpg-ibtn__icon {
  filter: drop-shadow(0 0 5px rgba(255, 205, 90, 0.95));
}

@keyframes rpg-badge-up {
  50% { translate: 0 calc(var(--px-ui) * -2); }
}

@media (prefers-reduced-motion: reduce) {
  .rpg-badge.rpg-badge--up {
    animation: none;
  }
}

.rpg-ibtn__tip {
  position: absolute;
  left: 50%;
  z-index: var(--z-popover);
  translate: -50% 0;
  padding: calc(var(--px-ui) * 1) calc(var(--px-ui) * 4);
  background: var(--parchment);
  box-shadow:
    0 0 0 var(--px-ui) var(--wood-900),
    0 calc(var(--px-ui) * 3) 0 rgba(0, 0, 0, 0.35);
  color: var(--ink);
  font: 600 0.86rem/1.3 var(--font-ui);
  text-shadow: none;
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  transition: opacity 100ms steps(2);
}

.rpg-ibtn__tip--bottom {
  top: calc(100% + var(--px-ui) * 3);
}

.rpg-ibtn__tip--top {
  bottom: calc(100% + var(--px-ui) * 3);
}

@media (hover: hover) {
  .rpg-ibtn:hover .rpg-ibtn__tip {
    opacity: 1;
    transition-delay: 350ms;
  }
}

.rpg-ibtn:focus-visible .rpg-ibtn__tip {
  opacity: 1;
}
</style>
