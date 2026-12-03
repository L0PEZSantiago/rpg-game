<script setup>
import { computed } from 'vue'

/**
 * Jauge (PV, mana, XP…). Une traînée claire suit la baisse de valeur
 * pour rendre les pertes lisibles sans texte.
 * kind : hp (défaut) | mana | xp | gold
 */
const props = defineProps({
  value: { type: Number, required: true },
  max: { type: Number, required: true },
  kind: { type: String, default: 'hp' },
  size: { type: String, default: 'md' },
  showValue: { type: Boolean, default: false },
  label: { type: String, default: '' },
})

const ratio = computed(() => {
  if (!(props.max > 0)) return 0
  return Math.min(1, Math.max(0, props.value / props.max))
})
</script>

<template>
  <div
    class="rpg-bar"
    :class="[`rpg-bar--${kind}`, size === 'lg' && 'rpg-bar--lg']"
    role="meter"
    :aria-label="label || kind"
    :aria-valuenow="value"
    aria-valuemin="0"
    :aria-valuemax="max"
    :style="{ '--ratio': ratio }"
  >
    <span class="rpg-bar__ghost"></span>
    <span class="rpg-bar__fill"></span>
    <span v-if="showValue" class="rpg-bar__label">{{ value }} / {{ max }}</span>
  </div>
</template>
