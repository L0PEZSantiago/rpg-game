<script setup>
import ItemPicker from './ItemPicker.vue'
import RpgButton from './RpgButton.vue'
import { GLYPHS } from '../icons/glyphs'
import { trimmedIcon } from '../icons/trimIcon'

/**
 * Atelier : recettes en cases (éteintes quand il manque des matériaux), fiche
 * du résultat, coûts en pastilles « possédé / requis », bouton de fabrication.
 *
 *   recipes : fiches d'objets + { costs: [{ material, label, needed, owned, enough, style }],
 *                                 craftable, forge, dim }
 *   tabs    : [{ value, label, icon? }] (filtre) ; filter : valeur active
 */
defineProps({
  recipes: { type: Array, required: true },
  tabs: { type: Array, default: () => [] },
  filter: { type: String, default: 'all' },
  layout: { type: String, default: 'side' },
  minSlots: { type: Number, default: 8 },
  autofocus: { type: Boolean, default: false },
})

const emit = defineEmits(['craft', 'filter'])

function craft(recipe) {
  if (recipe.craftable) emit('craft', recipe.id)
}
</script>

<template>
  <div class="recipes">
    <div v-if="tabs.length > 1" class="recipes__tabs" role="group" aria-label="Filtrer les recettes">
      <button
        v-for="tab in tabs"
        :key="tab.value"
        type="button"
        class="rpg-tab"
        :class="{ 'is-active': tab.value === filter }"
        :aria-pressed="tab.value === filter"
        :aria-label="tab.label"
        v-tip="tab.label"
        @click="emit('filter', tab.value)"
      >
        <img :src="tab.icon ? trimmedIcon(tab.icon) : GLYPHS.star" alt="" />
      </button>
    </div>

    <ItemPicker :items="recipes" :layout="layout" :min-slots="minSlots" label="Recettes" :autofocus="autofocus" @activate="craft">
      <template #extra="{ item }">
        <div class="recipes__costs" aria-label="Matériaux requis">
          <span
            v-for="cost in item.costs"
            :key="cost.material"
            class="rpg-cost"
            :class="{ 'is-short': !cost.enough }"
            v-tip="`${cost.label} : ${cost.owned} / ${cost.needed}`"
          >
            <i class="rpg-mat" :style="cost.style"></i>
            <b>{{ cost.owned }}</b>/{{ cost.needed }}
          </span>
        </div>
      </template>
      <template #actions="{ item }">
        <span class="recipes__go" v-tip="item.craftable ? '' : 'Il manque des matériaux'">
          <RpgButton variant="gold" size="sm" :icon="GLYPHS.hammer" :disabled="!item.craftable" @click="craft(item)">
            {{ item.forge ? 'Forger' : 'Fabriquer' }}
          </RpgButton>
        </span>
      </template>
      <template #empty>Aucune recette</template>
    </ItemPicker>
  </div>
</template>

<style>
.recipes {
  display: grid;
  gap: calc(var(--px-ui) * 4);
  min-height: 0;
}

.recipes__tabs {
  display: flex;
  gap: calc(var(--px-ui) * 3);
}

.recipes__costs {
  display: flex;
  flex-wrap: wrap;
  gap: calc(var(--px-ui) * 3);
}

.recipes__go {
  display: inline-flex;
  flex: 1 1 auto;
}

.recipes__go .rpg-btn {
  flex: 1 1 auto;
}
</style>
