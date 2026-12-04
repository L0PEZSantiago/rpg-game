<script setup>
import ItemPicker from '../components/ItemPicker.vue'
import RpgButton from '../components/RpgButton.vue'

/**
 * Étal d'un marchand : cases avec étiquette de prix, fiche comparée à
 * l'équipement porté, achat. Le portrait animé est fourni par le parent (slot `avatar`).
 *
 *   stock : fiches d'objets + { price, sold, affordable }
 */
defineProps({
  name: { type: String, default: 'Marchand' },
  tagline: { type: String, default: '' },
  gold: { type: Number, default: 0 },
  stock: { type: Array, required: true },
})

const emit = defineEmits(['buy', 'close'])

function buy(item) {
  if (!item.sold && item.affordable) emit('buy', item.id)
}
</script>

<template>
  <div class="merchant">
    <header class="rpg-win-head">
      <div v-if="$slots.avatar" class="merchant__avatar rpg-inset"><slot name="avatar" /></div>
      <div class="merchant__who">
        <h2 class="rpg-win-head__title">{{ name }}</h2>
        <span v-if="tagline" class="rpg-win-head__sub">{{ tagline }}</span>
      </div>
      <span class="merchant__purse" v-tip="'Ton or'">
        <img src="/assets/Icons/gold_coin.png" alt="" />{{ gold }}
      </span>
      <button type="button" class="rpg-modal__close" aria-label="Fermer" @click="emit('close')"></button>
    </header>

    <ItemPicker :items="stock" layout="side" :min-slots="8" label="Étal du marchand" autofocus @activate="buy">
      <template #actions="{ item }">
        <RpgButton v-if="item.sold" variant="slate" size="sm" disabled>Vendu</RpgButton>
        <span v-else class="merchant__buy" v-tip="item.affordable ? '' : `Il te manque ${item.price - gold} or`">
          <RpgButton variant="gold" size="sm" icon="/assets/Icons/gold_coin.png" :disabled="!item.affordable" @click="buy(item)">
            Acheter {{ item.price }}
          </RpgButton>
        </span>
      </template>
      <template #empty>Étal vide</template>
    </ItemPicker>
  </div>
</template>

<style>
.merchant {
  display: grid;
  gap: calc(var(--px-ui) * 5);
  color: var(--text);
  font-family: var(--font-ui);
}

.merchant__avatar {
  width: calc(var(--px-ui) * 30);
  height: calc(var(--px-ui) * 30);
  flex: none;
  overflow: hidden;
}

.merchant__who {
  display: grid;
  gap: calc(var(--px-ui) * 1);
  flex: 1;
  min-width: 0;
}

.merchant__purse {
  display: inline-flex;
  align-items: center;
  gap: calc(var(--px-ui) * 2);
  padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 5);
  background: var(--wood-900);
  box-shadow: 0 0 0 var(--px-ui) var(--gold-lo);
  color: var(--gold-hi);
  font: 700 1.1rem/1.2 var(--font-ui);
}

.merchant__purse img {
  width: calc(var(--px-ui) * 9);
  height: calc(var(--px-ui) * 9);
  image-rendering: pixelated;
}

.merchant__buy {
  display: inline-flex;
}

@media (max-width: 760px) {
  .merchant .rpg-win-head__sub {
    display: none;
  }

  .merchant__avatar {
    width: calc(var(--px-ui) * 22);
    height: calc(var(--px-ui) * 22);
  }

  .merchant__buy,
  .merchant__buy .rpg-btn {
    flex: 1 1 auto;
  }
}
</style>
