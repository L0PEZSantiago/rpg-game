<script setup>
/**
 * Choisir une quantité entre 1 et `max` : « − », le nombre (qu'on peut aussi taper), « + », et « Tout ».
 * Sert à donner une partie d'une pile (potions, matériaux) à un allié.
 */
import { computed } from 'vue'
import RpgButton from './RpgButton.vue'

const props = defineProps({
  modelValue: { type: Number, default: 1 },
  max: { type: Number, required: true },
  label: { type: String, default: 'Quantité' },
})
const emit = defineEmits(['update:modelValue'])

const top = computed(() => Math.max(1, Math.floor(props.max) || 1))
const clampQty = (raw) => Math.min(Math.max(1, Math.floor(Number(raw)) || 1), top.value)
const value = computed(() => clampQty(props.modelValue))

function set(next) {
  emit('update:modelValue', clampQty(next))
}

/** Un nombre tapé à la main : ramené entre 1 et le maximum, et le champ le montre aussitôt. */
function typed(event) {
  const next = clampQty(event.target.value)
  event.target.value = String(next)
  set(next)
}
</script>

<template>
  <span class="rpg-qty" role="group" :aria-label="label">
    <RpgButton size="sm" class="rpg-qty__step" :disabled="value <= 1" aria-label="Un de moins" @click="set(value - 1)">−</RpgButton>
    <input class="rpg-input rpg-qty__input" type="number" inputmode="numeric" min="1" :max="top" :value="value" :aria-label="label" @change="typed" />
    <RpgButton size="sm" class="rpg-qty__step" :disabled="value >= top" aria-label="Un de plus" @click="set(value + 1)">+</RpgButton>
    <RpgButton size="sm" :disabled="value >= top" @click="set(top)">Tout</RpgButton>
  </span>
</template>

<style>
.rpg-qty {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.rpg-qty .rpg-qty__step {
  min-width: 40px;
  font-size: 1.2rem;
}

.rpg-qty .rpg-qty__input {
  width: 68px;
  min-height: 40px;
  text-align: center;
}
</style>
