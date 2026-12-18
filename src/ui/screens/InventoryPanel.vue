<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import ItemSheet from '../components/ItemSheet.vue'
import ItemSlot from '../components/ItemSlot.vue'
import RpgButton from '../components/RpgButton.vue'
import { trimmedIcon } from '../icons/trimIcon'
import { MENU_ICONS } from '../icons/generated-icons'

/**
 * Inventaire en grille d'icônes.
 *
 * Composant de présentation : il ne connaît ni le moteur ni la sauvegarde.
 * App.vue lui fournit des objets déjà « prêts à afficher » et réagit aux événements.
 *
 *   groups   : [{ id, label, icon, hasNew, items: [Case] }]
 *   equipped : [{ id, label, icon, item: Case | null }]   (arme, armure, anneau)
 *   detail   : fiche de l'objet sélectionné (voir ItemSheet) ou null ; pour une pierre d'esprit non
 *              identifiée, `loupe` : { count, ok, reason } — la lire avec une Loupe de sertisseur
 *   ration   : sur un étage, la ration de route qu'on peut y préparer —
 *              { ok, made, max, reason, icon, costs: [{ key, label, need, have, style }] } ; null ailleurs
 */
const props = defineProps({
  groups: { type: Array, required: true },
  activeGroupId: { type: String, default: '' },
  equipped: { type: Array, default: () => [] },
  selectedId: { type: String, default: null },
  detail: { type: Object, default: null },
  total: { type: Number, default: 0 },
  /** Sans bandeau (titre, fermeture) : pour l'afficher dans une page. */
  embedded: { type: Boolean, default: false },
  ration: { type: Object, default: null },
})

const emit = defineEmits(['tab', 'select', 'seen', 'equip', 'unequip', 'use', 'recycle', 'sell', 'sell-all', 'close', 'cook', 'identify'])

/** Les noms en infobulle ne servent qu'à la souris : au toucher, la fiche suffit. */
const canHover = typeof matchMedia === 'function' && matchMedia('(hover: hover)').matches

const grid = ref(null)
const actions = ref(null)
const columns = ref(6)
const minRows = ref(3)
let observer = null

const activeGroup = computed(() => props.groups.find((group) => group.id === props.activeGroupId) ?? null)
const items = computed(() => activeGroup.value?.items ?? [])

/** Cases vides : complètent la dernière rangée et donnent au sac sa taille minimale. */
const fillers = computed(() => {
  const cols = Math.max(1, columns.value)
  const count = items.value.length
  // le sac garde sa forme même presque vide (--inv-min-rows, selon l'écran)
  const rows = Math.max(minRows.value, Math.ceil(count / cols))
  return rows * cols - count
})

function measure() {
  if (!grid.value) return
  const style = getComputedStyle(grid.value)
  const count = style.gridTemplateColumns.split(' ').filter(Boolean).length
  if (count > 0) columns.value = count
  minRows.value = Number.parseInt(style.getPropertyValue('--inv-min-rows'), 10) || 3
}

onMounted(() => {
  measure()
  // clavier / manette : on part de la case sélectionnée, pas du bouton de fermeture
  grid.value?.querySelector('.is-selected')?.focus({ preventScroll: true })
  if (typeof ResizeObserver !== 'undefined' && grid.value) {
    observer = new ResizeObserver(measure)
    observer.observe(grid.value)
  }
})

onBeforeUnmount(() => observer?.disconnect())

watch(() => props.activeGroupId, () => nextTick(measure))

function tip(text) {
  return canHover ? text : ''
}

function onSlotClick(item, event) {
  emit('select', item.id)
  // Clavier / manette (clic synthétique) : valider une case amène sur ses actions.
  if (event.detail === 0) {
    nextTick(() => actions.value?.querySelector('button:not(:disabled)')?.focus())
  }
}

function primaryAction(item) {
  if (!props.detail || props.detail.id !== item.id || props.detail.equipped) return
  // une arme d'une autre classe : le moteur refuse et dit pourquoi
  if (props.detail.kind === 'equipment') emit('equip', item.id)
  else if (props.detail.kind === 'consumable' && props.detail.canUse) emit('use', item.id)
}
</script>

<template>
  <div class="inv" :class="{ 'inv--embedded': embedded }">
    <header v-if="!embedded" class="inv__head">
      <h2 class="inv__title">
        <img :src="MENU_ICONS.bag" alt="" />
        Inventaire
      </h2>
      <span class="inv__count" v-tip="'Objets dans le sac'">
        <img :src="MENU_ICONS.bag" alt="" />{{ total }}
      </span>
      <button type="button" class="rpg-modal__close inv__close" aria-label="Fermer" @click="emit('close')"></button>
    </header>

    <div class="inv__bar">
      <div class="inv__tabs" role="tablist" aria-label="Catégories">
        <button
          v-for="group in groups"
          :key="group.id"
          type="button"
          role="tab"
          class="rpg-tab"
          :class="{ 'is-active': group.id === activeGroupId }"
          :aria-selected="group.id === activeGroupId"
          :aria-label="`${group.label} (${group.items.length})`"
          v-tip="tip(group.label)"
          @click="emit('tab', group.id)"
        >
          <img :src="trimmedIcon(group.icon)" alt="" />
          <span class="rpg-tab__count">{{ group.items.length }}</span>
          <span v-if="group.hasNew" class="rpg-dot rpg-tab__dot" aria-hidden="true"></span>
        </button>
      </div>

      <div class="inv__worn" aria-label="Équipement porté">
        <ItemSlot
          v-for="slot in equipped"
          :key="slot.id"
          class="inv__worn-slot"
          :item="slot.item"
          :placeholder="slot.icon"
          :selected="Boolean(slot.item) && slot.item.id === selectedId"
          :label="slot.item ? `${slot.label} équipé : ${slot.item.name}` : `${slot.label} : vide`"
          v-tip="tip(slot.item ? `${slot.label} : ${slot.item.name}` : `${slot.label} : vide`)"
          @click="onSlotClick(slot.item, $event)"
        />
      </div>
    </div>

    <div class="inv__body">
      <section class="inv__bag">
        <div v-if="activeGroup" ref="grid" class="inv__grid" role="group" :aria-label="activeGroup.label">
          <ItemSlot
            v-for="item in items"
            :key="item.id"
            :item="item"
            :selected="item.id === selectedId"
            v-tip="tip(item.name)"
            @click="onSlotClick(item, $event)"
            @dblclick="primaryAction(item)"
            @focus="emit('select', item.id)"
            @mouseenter="emit('seen', item.id)"
          />
          <ItemSlot v-for="index in fillers" :key="`empty-${index}`" as="span" class="rpg-slot--filler" aria-hidden="true" />
        </div>
        <p v-else class="inv__empty">
          <img src="/assets/Icons/backpack.png" alt="" />
          Sac vide
        </p>
      </section>

      <aside class="inv__detail" aria-live="polite">
        <div v-if="detail" class="inv__detail-inner">
          <div class="inv__sheet">
            <ItemSheet :detail="detail" />
          </div>

          <div ref="actions" class="inv__actions">
            <span v-if="detail.kind === 'equipment' && !detail.equipped" class="inv__action-wrap" v-tip="detail.wield?.ok === false ? detail.wield.text : ''">
              <RpgButton
                variant="gold"
                size="sm"
                :icon="detail.slotIcon"
                :disabled="detail.wield?.ok === false"
                @click="emit('equip', detail.id)"
              >
                Équiper
              </RpgButton>
            </span>
            <RpgButton
              v-if="detail.equipped"
              variant="slate"
              size="sm"
              :icon="detail.slotIcon"
              @click="emit('unequip', detail.slot)"
            >
              Retirer
            </RpgButton>
            <span v-if="detail.kind === 'consumable'" class="inv__action-wrap" v-tip="detail.useReason">
              <RpgButton
                variant="green"
                size="sm"
                icon="/assets/Icons/use_action.svg"
                :disabled="!detail.canUse"
                @click="emit('use', detail.id)"
              >
                Utiliser
              </RpgButton>
            </span>
            <!-- une pierre d'esprit non identifiée : la lire avec une Loupe de sertisseur -->
            <span v-if="detail.loupe" class="inv__action-wrap" v-tip="detail.loupe.reason">
              <RpgButton
                variant="gold"
                size="sm"
                icon="/assets/Icons/materials/jeweler_loupe.svg"
                :disabled="!detail.loupe.ok"
                @click="emit('identify', detail.id)"
              >
                Identifier <span class="inv__own">×{{ detail.loupe.count }}</span>
              </RpgButton>
            </span>
            <RpgButton
              v-if="detail.kind === 'equipment' && !detail.equipped"
              variant="slate"
              size="sm"
              icon="/assets/Icons/recycle.png"
              @click="emit('recycle', detail.id)"
            >
              Recycler
            </RpgButton>
            <RpgButton v-if="!detail.equipped" size="sm" icon="/assets/Icons/gold_coin.png" @click="emit('sell', detail.id)">
              Vendre {{ detail.sellPrice }}
            </RpgButton>
          </div>
        </div>
        <p v-else class="inv__empty inv__empty--detail">
          <img src="/assets/Icons/backpack.png" alt="" />
          Choisis un objet
        </p>
      </aside>
    </div>

    <footer class="inv__foot">
      <!-- sur un étage : préparer une ration de route (quatre par étage), avec ce qu'elle coûte -->
      <span v-if="ration" class="inv__ration" v-tip="ration.reason">
        <RpgButton variant="green" size="sm" :icon="ration.icon" :disabled="!ration.ok" @click="emit('cook')">
          Ration {{ ration.made }}/{{ ration.max }}
        </RpgButton>
        <span class="inv__ration-costs" aria-label="Coût d’une ration">
          <span
            v-for="cost in ration.costs"
            :key="cost.key"
            class="rpg-cost"
            :class="{ 'is-short': cost.have < cost.need }"
            v-tip="`${cost.label} : ${cost.have} / ${cost.need}`"
          >
            <i class="rpg-mat" :style="cost.style"></i>
            <b>{{ cost.have }}</b>/{{ cost.need }}
          </span>
        </span>
      </span>
      <RpgButton
        v-if="activeGroup"
        variant="red"
        size="sm"
        icon="/assets/Icons/gold_coin.png"
        :disabled="!items.length"
        @click="emit('sell-all')"
      >
        Tout vendre : {{ activeGroup.label }}
      </RpgButton>
    </footer>
  </div>
</template>

<style>
.inv {
  --slot: clamp(46px, 5.6vw, 64px);
  --inv-min-rows: 6;
  --sheet-icon: calc(var(--slot) * 1.25);
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-areas:
    'head'
    'bar'
    'body'
    'foot';
  gap: calc(var(--px-ui) * 5);
  min-height: 0;
  color: var(--text);
  font-family: var(--font-ui);
}

/* ───────── En-tête ───────── */
/* sans bandeau : on rattrape l'écart de la rangée vide */
.inv--embedded {
  margin-top: calc(var(--px-ui) * -5);
}

.inv__head {
  grid-area: head;
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 5);
}

/* sceau de fermeture : dans l'en-tête (la fenêtre héritée rogne ce qui dépasse) */
.inv .inv__close.rpg-modal__close {
  position: static;
  flex: none;
}

.inv .inv__title {
  display: inline-flex;
  align-items: center;
  gap: calc(var(--px-ui) * 4);
  margin: 0;
  flex: 1;
}

.inv__title img,
.inv__count img {
  width: calc(var(--px-ui) * 12);
  height: calc(var(--px-ui) * 12);
  object-fit: contain;
  image-rendering: pixelated;
}

.inv__count {
  display: inline-flex;
  align-items: center;
  gap: calc(var(--px-ui) * 2);
  color: var(--text-dim);
  font: 700 1rem/1 var(--font-ui);
}

.inv__count img {
  width: calc(var(--px-ui) * 8);
  height: calc(var(--px-ui) * 8);
  opacity: 0.8;
}

/* ───────── Onglets + équipement porté ───────── */
.inv__bar {
  grid-area: bar;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: calc(var(--px-ui) * 6);
  flex-wrap: wrap;
}

.inv__tabs {
  --tab: calc(var(--slot) * 0.92);
  display: flex;
  gap: calc(var(--px-ui) * 3);
}

.inv__worn {
  display: flex;
  gap: calc(var(--px-ui) * 3);
  padding-left: calc(var(--px-ui) * 6);
  border-left: var(--px-ui) solid var(--wood-500);
}

.inv .inv__worn-slot {
  width: calc(var(--slot) * 0.92);
}

/* ───────── Corps : sac + fiche ───────── */
.inv__body {
  grid-area: body;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 340px);
  gap: calc(var(--px-ui) * 6);
  min-height: 0;
}

.inv__bag {
  min-height: 0;
  max-height: min(64dvh, 520px);
  overflow-y: auto;
  padding: calc(var(--px-ui) * 4);
  background: rgba(10, 6, 3, 0.42);
  box-shadow: inset 0 0 0 var(--px-ui) var(--wood-900);
  scrollbar-width: thin;
  scrollbar-color: var(--copper) var(--wood-900);
}

.inv__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(var(--slot), 1fr));
  gap: calc(var(--px-ui) * 3);
}

.inv .inv__empty {
  display: grid;
  justify-items: center;
  gap: calc(var(--px-ui) * 4);
  margin: 0;
  padding: calc(var(--px-ui) * 16) 0;
  color: var(--text-faint);
  font-size: 1rem;
}

.inv__empty img {
  width: calc(var(--px-ui) * 24);
  height: calc(var(--px-ui) * 24);
  image-rendering: pixelated;
  filter: grayscale(1) brightness(0.6);
  opacity: 0.6;
}

.inv__detail {
  position: relative;
  min-width: 0;
  min-height: 220px;
  border: solid transparent;
  border-width: calc(var(--px-ui) * 4);
  border-image: var(--img-panel-inset) 4 fill / calc(var(--px-ui) * 4) / 0 repeat;
}

/* La fiche ne dicte pas la hauteur de la fenêtre : c'est le sac qui la fixe.
   Le texte défile si l'objet a beaucoup de bonus ; les actions restent visibles. */
.inv__detail-inner {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
}

.inv__sheet {
  flex: 1;
  min-height: 0;
  padding: calc(var(--px-ui) * 4);
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--copper) var(--wood-900);
}

.inv__actions {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  gap: calc(var(--px-ui) * 4);
  padding: calc(var(--px-ui) * 4);
  background: rgba(10, 6, 3, 0.45);
  box-shadow: 0 calc(var(--px-ui) * -1) 0 var(--wood-900);
}

.inv__action-wrap {
  display: inline-flex;
}

.inv__foot {
  grid-area: foot;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

/* la ration de route : son bouton à gauche du pied, ce qu'elle coûte juste à côté */
.inv__ration {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-right: auto;
}

.inv__ration-costs {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

/* (combien de loupes il reste, à côté du mot : même encre que le bouton, pour rester lisible sur l'or) */
.inv__own {
  color: inherit;
  opacity: 0.8;
}

/* Écran peu haut : une rangée de moins */
@media (max-height: 760px) {
  .inv {
    --inv-min-rows: 5;
  }
}

/* ───────── Écrans étroits : la fiche passe sous le sac ───────── */
@media (max-width: 760px) {
  .inv {
    --slot: clamp(40px, 13vw, 56px);
    --inv-min-rows: 3;
    --sheet-icon: var(--slot);
    gap: calc(var(--px-ui) * 4);
  }

  .inv__detail {
    min-height: 0;
  }

  .inv__detail-inner {
    position: static;
  }

  .inv__sheet {
    overflow: visible;
  }

  .inv__body {
    grid-template-columns: minmax(0, 1fr);
    gap: calc(var(--px-ui) * 4);
  }

  .inv__bag {
    max-height: calc(var(--slot) * 3.45 + var(--px-ui) * 14);
  }

  .inv__worn {
    padding-left: 0;
    border-left: 0;
  }

  .inv__actions .rpg-btn {
    flex: 1 1 auto;
  }
}

/* Au campement, sur un téléphone debout, le panneau a la hauteur du cadre : la fiche défile dans sa case, ses
   boutons (équiper, recycler, vendre) restent visibles dessous, et « Tout vendre » reste au pied, sans rien
   recouvrir. Si l'écran est trop petit pour tout loger, c'est le panneau entier qui défile dans le cadre. */
@media (max-width: 760px) and (orientation: portrait) {
  .inv--embedded {
    --inv-min-rows: 2;
    grid-template-rows: auto auto minmax(min-content, 1fr) auto;
  }

  /* (deux rangées et l'amorce de la troisième : la place va à la fiche, le sac défile) */
  .inv--embedded .inv__bag {
    max-height: calc(var(--slot) * 2.45 + var(--px-ui) * 11);
  }

  .inv--embedded .inv__body {
    grid-template-rows: auto minmax(13.5rem, 1fr);
    min-height: min-content;
  }

  .inv--embedded .inv__detail-inner {
    position: absolute;
  }

  .inv--embedded .inv__sheet {
    overflow-y: auto;
  }
}

/* Paysage mobile : sac et fiche côte à côte, hauteur comptée */
@media (max-height: 520px) and (orientation: landscape) {
  .inv {
    --slot: clamp(40px, 6.4vw, 52px);
    --inv-min-rows: 3;
    --sheet-icon: var(--slot);
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas:
      'head head'
      'bar foot'
      'body body';
    gap: calc(var(--px-ui) * 3) calc(var(--px-ui) * 6);
  }

  .inv__foot {
    align-items: flex-end;
  }

  .inv__body {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  }

  .inv__bag {
    max-height: calc(100dvh - 196px);
  }

  .inv__detail {
    min-height: 0;
  }

  .inv__detail-inner {
    position: absolute;
  }

  .inv__sheet {
    overflow-y: auto;
  }

  .inv__actions {
    padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 4);
  }
}
</style>
