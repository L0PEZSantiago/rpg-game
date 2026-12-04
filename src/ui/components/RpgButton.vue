<script setup>
/**
 * Bouton pixel-art.
 * variant : wood (défaut) | gold | red | green | slate — size : sm | md | lg
 * `icon` : URL d'une icône affichée avant le libellé.
 */
defineProps({
  variant: { type: String, default: 'wood' },
  size: { type: String, default: 'md' },
  icon: { type: String, default: '' },
  block: { type: Boolean, default: false },
  type: { type: String, default: 'button' },
})
</script>

<template>
  <button
    :type="type"
    class="rpg-btn"
    :class="[`rpg-btn--${variant}`, size !== 'md' && `rpg-btn--${size}`, block && 'rpg-btn--block']"
  >
    <img v-if="icon" class="rpg-btn__icon" :src="icon" alt="" />
    <slot />
  </button>
</template>
