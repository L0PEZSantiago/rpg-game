<script setup>
import { computed } from 'vue'
import ItemSlot from './ItemSlot.vue'
import RpgButton from './RpgButton.vue'
import { GLYPHS } from '../icons/glyphs'

/**
 * Établi de sertissage : on choisit un équipement, on prend une pierre
 * d'esprit dans le plateau, on la pose sur un emplacement vide.
 * Toucher/cliquer suffit (pierre puis emplacement) ; le glisser-déposer marche aussi.
 *
 *   items   : cases d'équipement (+ `equipped`)        selectedId : celui qu'on travaille
 *   sockets : null (rien de choisi) | [{ name, color, rarity, affixes: [] } | null]
 *   stones  : [{ id, name, color, rarity, icon, affixesText, identified, successRate }]
 *   armedId : pierre en main
 *   addSocket : { enabled, stock, cap } | null   (burin d'esprit : ajouter un emplacement)
 */
const props = defineProps({
  items: { type: Array, required: true },
  selectedId: { type: String, default: null },
  sockets: { type: Array, default: null },
  stones: { type: Array, default: () => [] },
  armedId: { type: String, default: null },
  addSocket: { type: Object, default: null },
})

const emit = defineEmits(['select', 'arm', 'insert', 'remove', 'add-socket'])

const STONE_ICON = '/assets/Icons/spirit_stone.svg'
const armed = computed(() => props.stones.find((stone) => stone.id === props.armedId) ?? null)

function rateClass(rate) {
  return rate >= 0.8 ? 'is-good' : rate >= 0.5 ? 'is-mid' : 'is-risky'
}

function onDragStart(stone, event) {
  if (!stone.identified) {
    event.preventDefault()
    return
  }
  if (props.armedId !== stone.id) emit('arm', stone.id)
  event.dataTransfer?.setData('text/plain', stone.id)
}
</script>

<template>
  <div class="bench">
    <section class="bench__items rpg-well-dark" aria-label="Équipement à travailler">
      <ItemSlot
        v-for="item in items"
        :key="item.id"
        :item="item"
        :selected="item.id === selectedId"
        :label="`${item.name}${item.equipped ? ' (équipé)' : ''}`"
        v-tip="item.name"
        @click="emit('select', item.id)"
      >
        <span v-if="item.equipped" class="bench__worn" aria-hidden="true">E</span>
      </ItemSlot>
      <p v-if="!items.length" class="bench__empty">Aucun équipement.</p>
    </section>

    <p v-if="!sockets" class="bench__hint">Choisis un équipement pour voir ses emplacements.</p>

    <template v-else>
      <section class="bench__sockets" aria-label="Emplacements">
        <div v-for="(socket, index) in sockets" :key="index" class="bench__socket" :class="{ 'is-filled': socket }">
          <button
            v-if="!socket"
            type="button"
            class="rpg-node bench__hole"
            :class="{ 'is-available': armed }"
            :disabled="!armed"
            :aria-label="armed ? `Poser ${armed.name} ici` : 'Emplacement vide'"
            v-tip="armed ? '' : 'Prends d’abord une pierre'"
            @click="emit('insert', index)"
            @dragover.prevent
            @drop.prevent="emit('insert', index)"
          >
            <img :src="GLYPHS.plus" alt="" />
          </button>
          <template v-else>
            <span class="rpg-node is-on bench__gem" :style="{ '--rarity': socket.color }"><img :src="STONE_ICON" :data-rarity="socket.rarity" alt="" /></span>
            <strong :style="{ color: socket.color }">{{ socket.name }}</strong>
            <small>{{ socket.affixes.join(' · ') }}</small>
            <RpgButton variant="slate" size="sm" @click="emit('remove', index)">Retirer</RpgButton>
          </template>
          <small v-if="!socket" class="bench__vacant">Vide</small>
        </div>
        <p v-if="!sockets.length" class="bench__hint">Aucun emplacement sur cet objet.</p>
        <span v-if="addSocket" class="bench__add" v-tip="`Burin d’esprit : ${addSocket.stock} en stock · ${addSocket.cap} emplacement(s) au plus`">
          <RpgButton variant="wood" size="sm" icon="/assets/Icons/spirit_chisel.svg" :disabled="!addSocket.enabled" @click="emit('add-socket')">
            Graver ×{{ addSocket.stock }}
          </RpgButton>
        </span>
      </section>

      <section class="bench__tray rpg-well-dark" aria-label="Tes pierres d’esprit">
        <div class="bench__stones">
          <ItemSlot
            v-for="stone in stones"
            :key="stone.id"
            :item="stone"
            :selected="stone.id === armedId"
            :dim="!stone.identified"
            :draggable="stone.identified ? 'true' : 'false'"
            v-tip="stone.name"
            @click="emit('arm', stone.id)"
            @dragstart="onDragStart(stone, $event)"
          >
            <img v-if="!stone.identified" class="bench__lock" :src="GLYPHS.lock" alt="" />
          </ItemSlot>
          <p v-if="!stones.length" class="bench__empty">Aucune pierre d’esprit.</p>
        </div>
        <div v-if="armed" class="bench__armed" aria-live="polite">
          <strong :style="{ color: armed.color }">{{ armed.name }}</strong>
          <small>{{ armed.affixesText }}</small>
          <span class="rpg-chip bench__rate" :class="rateClass(armed.successRate)" v-tip="'Chance de réussite — en cas d’échec, la pierre se brise'">
            <img :src="GLYPHS.dice" alt="" />{{ Math.round(armed.successRate * 100) }} %
          </span>
        </div>
        <p v-else-if="stones.length" class="bench__hint">Prends une pierre, puis pose-la sur un emplacement vide.</p>
      </section>
    </template>
  </div>
</template>

<style>
.bench {
  --slot: clamp(46px, 5.6vw, 60px);
  display: grid;
  gap: calc(var(--px-ui) * 5);
  min-width: 0;
  color: var(--text);
  font-family: var(--font-ui);
  text-align: left;
}

.bench__items,
.bench__stones {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(var(--slot), 1fr));
  gap: calc(var(--px-ui) * 3);
}

.bench__items {
  max-height: calc(var(--slot) * 2 + var(--px-ui) * 12);
  overflow-y: auto;
}

.bench__worn {
  position: absolute;
  top: calc(var(--px-ui) * -1);
  left: calc(var(--px-ui) * -1);
  padding: 0 calc(var(--px-ui) * 2);
  background: var(--xp-lo);
  color: var(--xp-hi);
  font: 700 0.68rem/1.3 var(--font-ui);
}

.bench__lock {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 42%;
  height: 42%;
  image-rendering: pixelated;
}

.bench.bench .bench__empty,
.bench.bench .bench__hint {
  grid-column: 1 / -1;
  margin: 0;
  color: var(--text-faint);
  font-size: 0.9rem;
  line-height: 1.3;
}

/* ── emplacements ── */
.bench__sockets {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: calc(var(--px-ui) * 6);
  padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 3);
}

.bench__socket {
  display: grid;
  justify-items: center;
  gap: calc(var(--px-ui) * 2);
  width: 116px;
  text-align: center;
}

.bench__socket .rpg-node {
  --node: 60px;
}

.bench__gem.rpg-node {
  filter: drop-shadow(0 0 6px var(--rarity, transparent));
}

.bench__socket strong {
  font-size: 0.86rem;
  line-height: 1.15;
}

.bench__socket small {
  color: var(--text-dim);
  font-size: 0.76rem;
  line-height: 1.2;
}

.bench__socket .bench__vacant {
  color: var(--text-faint);
}

.bench__add {
  display: inline-flex;
  align-self: center;
  margin-left: auto;
}

/* ── plateau de pierres ── */
.bench__tray {
  display: grid;
  gap: calc(var(--px-ui) * 4);
}

.bench__armed {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: calc(var(--px-ui) * 2) calc(var(--px-ui) * 5);
  font-size: 0.92rem;
}

.bench__armed small {
  flex: 1 1 140px;
  color: var(--text-dim);
  font-size: 0.84rem;
}

.bench__rate.rpg-chip {
  font-size: 0.9rem;
}

.bench__rate.is-good {
  color: var(--xp-hi);
}

.bench__rate.is-mid {
  color: var(--gold-hi);
}

.bench__rate.is-risky {
  color: var(--hp-hi);
}

@media (max-width: 760px) {
  .bench__socket {
    width: 96px;
  }

  .bench__socket .rpg-node {
    --node: 52px;
  }
}
</style>
