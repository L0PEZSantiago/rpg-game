<script setup>
import ItemPicker from '../components/ItemPicker.vue'
import RpgButton from '../components/RpgButton.vue'

/**
 * Butin : ce qui vient d'être gagné (XP, or, matériaux) et les objets ramassés,
 * avec les gestes rapides (équiper, recycler, vendre) sans passer par le sac.
 *
 *   loot = { source, banner, xp, gold, materials: [{ key, label, quantity, style }], items: [fiche] }
 */
defineProps({
  loot: { type: Object, required: true },
})

const emit = defineEmits(['equip', 'recycle', 'sell', 'close'])
</script>

<template>
  <div class="loot">
    <header class="rpg-win-head">
      <h2 class="rpg-win-head__title">
        <img :src="loot.chestIcon ?? '/assets/world/treasure-chest-open.png'" alt="" class="loot__chest" :class="{ 'loot__chest--opening': loot.chestIcon }" />
        Butin
      </h2>
      <span class="rpg-win-head__sub">{{ loot.source }}</span>
    </header>

    <div v-if="loot.xp > 0 || loot.gold > 0 || loot.materials.length" class="loot__gains">
      <span v-if="loot.xp > 0" class="loot__gain loot__gain--xp" v-tip="'Expérience gagnée'">
        <b>XP</b>+{{ loot.xp }}
      </span>
      <span v-if="loot.gold > 0" class="loot__gain loot__gain--gold" v-tip="'Or gagné'">
        <img src="/assets/Icons/gold_coin.png" alt="" />+{{ loot.gold }}
      </span>
      <span v-for="entry in loot.materials" :key="entry.key" class="loot__gain" v-tip="entry.label">
        <i class="loot__mat" :style="entry.style"></i>+{{ entry.quantity }}
      </span>
    </div>

    <Transition name="loot-banner">
      <p v-if="loot.banner" class="loot__banner" role="status">{{ loot.banner }}</p>
    </Transition>

    <ItemPicker v-if="loot.items.length" :items="loot.items" layout="stack" label="Objets ramassés">
      <template #actions="{ item }">
        <span v-if="item.kind === 'equipment'" class="loot__action-wrap" v-tip="item.wield?.ok === false ? item.wield.text : ''">
          <RpgButton variant="gold" size="sm" :icon="item.slotIcon" :disabled="item.wield?.ok === false" @click="emit('equip', item.id)">
            Équiper
          </RpgButton>
        </span>
        <RpgButton v-if="item.kind === 'equipment'" variant="slate" size="sm" icon="/assets/Icons/recycle.png" @click="emit('recycle', item.id)">
          Recycler
        </RpgButton>
        <RpgButton size="sm" icon="/assets/Icons/gold_coin.png" @click="emit('sell', item.id)">Vendre {{ item.sellPrice }}</RpgButton>
      </template>
    </ItemPicker>

    <footer class="loot__foot">
      <RpgButton class="loot__continue" variant="gold" icon="/assets/Icons/backpack.png" @click="emit('close')">
        {{ loot.items.length ? 'Tout garder' : 'Continuer' }}
      </RpgButton>
    </footer>
  </div>
</template>

<style>
.loot {
  display: grid;
  gap: calc(var(--px-ui) * 5);
  color: var(--text);
  font-family: var(--font-ui);
}

.loot .loot__chest {
  image-rendering: pixelated;
  width: calc(var(--px-ui) * 16);
  height: calc(var(--px-ui) * 16);
  object-fit: cover;
  object-position: left center;
}

.loot .loot__chest--opening { object-position: right center; }
@media (prefers-reduced-motion: no-preference) {
  .loot .loot__chest--opening { animation: loot-lid 840ms steps(7) both; }
}
@keyframes loot-lid {
  from { object-position: left center; }
  to { object-position: right center; }
}

.loot__gains {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: calc(var(--px-ui) * 4);
  padding: calc(var(--px-ui) * 5) calc(var(--px-ui) * 4);
  background: rgba(10, 6, 3, 0.42);
  box-shadow: inset 0 0 0 var(--px-ui) var(--wood-900);
}

.loot__gain {
  display: inline-flex;
  align-items: center;
  gap: calc(var(--px-ui) * 3);
  padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 5);
  background: var(--wood-700);
  box-shadow:
    0 0 0 var(--px-ui) var(--wood-900),
    inset 0 var(--px-ui) 0 var(--wood-500);
  font: 700 1.15rem/1.2 var(--font-ui);
  text-shadow: var(--shadow-text);
  animation: loot-pop 280ms steps(5) both;
}

.loot__gain:nth-child(2) { animation-delay: 70ms; }
.loot__gain:nth-child(3) { animation-delay: 140ms; }
.loot__gain:nth-child(4) { animation-delay: 210ms; }
.loot__gain:nth-child(n + 5) { animation-delay: 280ms; }

@keyframes loot-pop {
  from {
    opacity: 0;
    translate: 0 calc(var(--px-ui) * 4);
  }
}

.loot__gain img,
.loot__mat {
  width: calc(var(--px-ui) * 11);
  height: calc(var(--px-ui) * 11);
  flex: none;
  image-rendering: pixelated;
}

.loot__mat {
  display: block;
  background-repeat: no-repeat;
}

.loot__gain--xp {
  color: var(--xp-hi);
}

.loot__gain--xp b {
  padding: 0 calc(var(--px-ui) * 2);
  background: var(--xp-lo);
  color: var(--xp-hi);
  font-size: 0.86rem;
}

.loot__gain--gold {
  color: var(--gold-hi);
}

.loot .loot__banner {
  margin: 0;
  padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 4);
  background: var(--xp-lo);
  box-shadow: 0 0 0 var(--px-ui) var(--wood-900);
  color: var(--xp-hi);
  font: 600 1rem/1.3 var(--font-ui);
  text-align: center;
}

.loot-banner-enter-active,
.loot-banner-leave-active {
  transition: opacity 160ms steps(4);
}

.loot-banner-enter-from,
.loot-banner-leave-to {
  opacity: 0;
}

.loot__action-wrap {
  display: inline-flex;
}

.loot__foot {
  display: flex;
  justify-content: center;
}

.loot .loot__continue {
  min-width: min(100%, 240px);
}

@media (prefers-reduced-motion: reduce) {
  .loot__gain {
    animation: none;
  }
}
</style>
