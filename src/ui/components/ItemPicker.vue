<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import ItemSheet from './ItemSheet.vue'
import ItemSlot from './ItemSlot.vue'

/**
 * Grille de cases + fiche de l'objet choisi + actions (slot `actions`).
 * Brique commune du butin, des marchands, de la forge…
 *
 *   items  : fiches d'objets (voir ItemSheet) ; champs optionnels `price`, `sold`, `affordable`, `dim`
 *   slots  : `actions` (boutons, { item }), `extra` (suite de la fiche, { item }), `empty`
 *   layout : 'side' (fiche à droite, repliée dessous sur écran étroit) | 'stack' (fiche dessous)
 *   minSlots : nombre minimal de cases affichées (les manquantes sont vides)
 *
 * La sélection est tenue ici : première case au départ, et la voisine prend le
 * relais quand l'objet choisi disparaît (vendu, acheté, équipé).
 */
const props = defineProps({
  items: { type: Array, required: true },
  layout: { type: String, default: 'side' },
  minSlots: { type: Number, default: 0 },
  label: { type: String, default: 'Objets' },
  autofocus: { type: Boolean, default: false },
})

const emit = defineEmits(['select', 'activate'])

const canHover = typeof matchMedia === 'function' && matchMedia('(hover: hover)').matches
const grid = ref(null)
const actions = ref(null)
const selectedId = ref(null)
let selectedIndex = 0

const selected = computed(() => props.items.find((item) => item.id === selectedId.value) ?? null)
const fillers = computed(() => Math.max(0, props.minSlots - props.items.length))

function select(item) {
  if (selectedId.value !== item.id) {
    selectedId.value = item.id
    emit('select', item)
  }
}

watch(
  () => props.items.map((item) => item.id).join('|'),
  () => {
    const index = props.items.findIndex((item) => item.id === selectedId.value)
    if (index >= 0) {
      selectedIndex = index
      return
    }
    const next = props.items[Math.min(selectedIndex, props.items.length - 1)] ?? null
    selectedId.value = next?.id ?? null
    if (next) emit('select', next)
  },
  { immediate: true },
)

onMounted(() => {
  if (props.autofocus) grid.value?.querySelector('.is-selected')?.focus({ preventScroll: true })
})

function onClick(item, event) {
  select(item)
  // clavier / manette : valider une case amène sur ses actions
  if (event.detail === 0) nextTick(() => actions.value?.querySelector('button:not(:disabled)')?.focus())
}

defineExpose({ selected })
</script>

<template>
  <div class="picker" :class="`picker--${layout}`">
    <div class="picker__bag rpg-well-dark rpg-scroll">
      <div ref="grid" class="picker__grid" role="group" :aria-label="label">
        <ItemSlot
          v-for="item in items"
          :key="item.id"
          :item="item"
          :selected="item.id === selectedId"
          :price="item.price ?? null"
          :sold="Boolean(item.sold)"
          :affordable="item.affordable !== false"
          :dim="Boolean(item.dim)"
          v-tip="canHover ? item.name : ''"
          @click="onClick(item, $event)"
          @focus="select(item)"
          @dblclick="emit('activate', item)"
        />
        <ItemSlot v-for="index in fillers" :key="`empty-${index}`" as="span" class="rpg-slot--filler" aria-hidden="true" />
      </div>
    </div>

    <aside class="picker__detail rpg-inset" aria-live="polite">
      <div v-if="selected" class="picker__detail-inner">
        <div class="picker__sheet rpg-scroll">
          <ItemSheet :detail="selected"><slot name="extra" :item="selected" /></ItemSheet>
        </div>
        <div v-if="$slots.actions" ref="actions" class="picker__actions">
          <slot name="actions" :item="selected" />
        </div>
      </div>
      <p v-else class="picker__empty"><slot name="empty">Plus rien ici</slot></p>
    </aside>
  </div>
</template>

<style>
.picker {
  --slot: clamp(46px, 5.6vw, 64px);
  --sheet-icon: calc(var(--slot) * 1.2);
  display: grid;
  gap: calc(var(--px-ui) * 5);
  min-height: 0;
}

.picker--side {
  grid-template-columns: minmax(0, 1fr) minmax(0, 340px);
}

.picker__bag {
  min-height: 0;
  max-height: min(52dvh, 420px);
}

.picker--stack .picker__bag {
  max-height: calc(var(--slot) * 2.6 + var(--px-ui) * 16);
}

.picker__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(var(--slot), 1fr));
  gap: calc(var(--px-ui) * 3);
}

/* place pour l'étiquette de prix accrochée sous chaque case */
.picker__grid:has(.rpg-slot__price) {
  row-gap: calc(var(--px-ui) * 9);
  padding-bottom: calc(var(--px-ui) * 6);
}

.picker__detail {
  position: relative;
  min-width: 0;
}

.picker--side .picker__detail {
  min-height: 240px;
}

.picker__detail-inner {
  display: flex;
  flex-direction: column;
}

.picker--side .picker__detail-inner {
  position: absolute;
  inset: 0;
}

.picker__sheet {
  flex: 1;
  min-height: 0;
  padding: calc(var(--px-ui) * 4);
}

.picker__actions {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  gap: calc(var(--px-ui) * 4);
  padding: calc(var(--px-ui) * 4);
  background: rgba(10, 6, 3, 0.45);
  box-shadow: 0 calc(var(--px-ui) * -1) 0 var(--wood-900);
}

.picker .picker__empty {
  display: grid;
  place-items: center;
  min-height: 96px;
  margin: 0;
  color: var(--text-faint);
  font: 600 1rem/1.3 var(--font-ui);
}

@media (max-width: 760px) {
  .picker {
    --slot: clamp(40px, 13vw, 56px);
    --sheet-icon: var(--slot);
    gap: calc(var(--px-ui) * 4);
  }

  .picker--side {
    grid-template-columns: minmax(0, 1fr);
  }

  .picker--side .picker__detail {
    min-height: 0;
  }

  .picker--side .picker__detail-inner {
    position: static;
  }

  .picker--side .picker__bag {
    max-height: calc(var(--slot) * 3.4 + var(--px-ui) * 30);
  }

  .picker__actions .rpg-btn {
    flex: 1 1 auto;
  }
}

@media (max-height: 520px) and (orientation: landscape) {
  .picker {
    --slot: clamp(40px, 6.4vw, 52px);
    --sheet-icon: var(--slot);
  }

  .picker--side,
  .picker--stack {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  }

  .picker .picker__bag {
    max-height: calc(100dvh - 190px);
  }

  .picker .picker__detail {
    min-height: 150px;
  }

  .picker .picker__detail-inner {
    position: absolute;
    inset: 0;
  }

  .picker__sheet {
    overflow-y: auto;
  }
}
</style>
