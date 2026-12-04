<script setup>
/**
 * Panneau encadré (9-slice pixel-art).
 * variant : wood (défaut) | parchment | ornate | stone | scroll | inset
 */
defineProps({
  variant: { type: String, default: 'wood' },
  title: { type: String, default: '' },
  tag: { type: String, default: 'section' },
})
</script>

<template>
  <component :is="tag" class="rpg-panel" :class="`rpg-panel--${variant}`">
    <header v-if="title || $slots.title" class="rpg-panel__title">
      <slot name="title">{{ title }}</slot>
    </header>
    <slot />
  </component>
</template>
