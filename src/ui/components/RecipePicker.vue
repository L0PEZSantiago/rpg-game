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
 *                                 craftable, forge, dim, locked }
 *             locked : ce qu'il faut pour l'apprendre (« Niveau 2 ») — la recette se voit, sous clé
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
        <p v-if="item.locked" class="recipes__locked"><img :src="GLYPHS.lock" alt="" />{{ item.locked }}</p>
        <span v-else class="recipes__go" v-tip="item.craftable ? '' : 'Il manque des matériaux'">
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

/* la fiche d'une recette porte ses coûts sous la description : plus haute que celle d'un simple objet,
   pour qu'une pièce d'équipement à cinq matériaux les montre tous sans défiler */
@media (min-width: 761px) and (min-height: 521px) {
  .recipes .picker--side .picker__detail {
    min-height: clamp(360px, calc(100dvh - 450px), 450px);
  }
}

/* au campement, sur un téléphone bas : deux rangées de recettes (la suite défile), pour que la fiche
   et son bouton restent à l'écran même quand la forge propose une vingtaine de pièces */
@media (max-width: 760px) and (max-height: 700px) {
  .camp .recipes .picker--side .picker__bag {
    max-height: calc(var(--slot) * 2.35 + var(--px-ui) * 14);
  }
}

/* au campement, sur un téléphone debout : l'atelier prend la hauteur du cadre, la fiche (plus haute depuis
   qu'elle se compare à la pièce portée) défile dans sa case et le bouton « Forger » reste dessous, à l'écran */
@media (max-width: 760px) and (orientation: portrait) {
  .camp__body > .recipes {
    grid-template-rows: minmax(min-content, 1fr);
  }

  .camp__body > .recipes .picker--side {
    grid-template-rows: auto minmax(13rem, 1fr);
  }

  .camp__body > .recipes .picker--side .picker__detail-inner {
    position: absolute;
  }

  .camp__body > .recipes .picker__sheet {
    overflow-y: auto;
  }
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

.recipes__locked {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 3);
  margin: 0;
  color: var(--text-dim);
  font: 700 1rem/1.2 var(--font-ui);
}

.recipes__locked img {
  width: 20px;
  height: 20px;
  image-rendering: pixelated;
}
</style>
