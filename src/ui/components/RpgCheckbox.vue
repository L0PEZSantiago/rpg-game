<script setup>
/** Case à cocher gravée (remplace <input type="checkbox"> natif à l'écran). */
const model = defineModel({ type: Boolean, default: false })
defineProps({
  disabled: { type: Boolean, default: false },
})
</script>

<template>
  <label class="rpg-check">
    <input v-model="model" class="rpg-check__input" type="checkbox" :disabled="disabled" />
    <span class="rpg-check__box" aria-hidden="true"></span>
    <span class="rpg-check__label"><slot /></span>
  </label>
</template>
