<script setup>
import ItemSlot from './ItemSlot.vue'

/**
 * La vieille malle du campement : ce que contenait le coffre commun d'une ancienne campagne, et le
 * sac de celui qui regarde. On touche un objet de la malle pour le reprendre ; on n'y range plus rien.
 *
 *   chest : { used, items: [fiche d'objet], bag: [fiche d'objet] }
 *   moved : l'identifiant de l'objet qui vient d'arriver dans le sac (sa case s'illumine)
 */
defineProps({
  chest: { type: Object, required: true },
  moved: { type: String, default: '' },
})

const emit = defineEmits(['take'])
</script>

<template>
  <div class="chest">
    <section class="chest__side rpg-well-dark" aria-label="Vieille malle">
      <header class="chest__head">
        <img src="/assets/sprites/camp/icon_chest.svg" alt="" />
        <strong>Malle</strong>
        <span class="rpg-chip chest__count">{{ chest.used }}</span>
      </header>
      <div class="chest__grid rpg-scroll">
        <ItemSlot
          v-for="item in chest.items"
          :key="item.id"
          :item="item"
          :class="{ 'is-moved': moved === item.id }"
          :label="`Reprendre : ${item.name}`"
          v-tip="item.name"
          data-sfx="none"
          @click="emit('take', item.id)"
        />
        <ItemSlot v-for="n in Math.max(0, 6 - chest.items.length)" :key="`vide-${n}`" as="span" />
      </div>
    </section>

    <section class="chest__side rpg-well-dark" aria-label="Ton sac">
      <header class="chest__head">
        <img src="/assets/Icons/backpack.png" alt="" />
        <strong>Sac</strong>
      </header>
      <div class="chest__grid rpg-scroll">
        <ItemSlot v-for="item in chest.bag" :key="item.id" as="span" :item="item" :class="{ 'is-moved': moved === item.id }" v-tip="item.name" />
        <ItemSlot v-for="n in Math.max(0, 6 - chest.bag.length)" :key="`vide-${n}`" as="span" />
      </div>
    </section>
  </div>
</template>

<style>
.chest {
  --slot: clamp(46px, 5.6vw, 60px);
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
  gap: calc(var(--px-ui) * 5);
  min-width: 0;
  color: var(--text);
  font-family: var(--font-ui);
  text-align: left;
}

.chest__side {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  gap: calc(var(--px-ui) * 4);
  min-width: 0;
  min-height: 0;
  padding: calc(var(--px-ui) * 4);
}

.chest__head {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 3);
  color: var(--gold-hi);
  font: 700 1.1rem/1.2 var(--font-ui);
  text-shadow: var(--shadow-text);
}

.chest__head img {
  width: 28px;
  height: 28px;
  object-fit: contain;
  image-rendering: pixelated;
}

.chest__count {
  margin-left: auto;
  font: 700 1rem/1.2 var(--font-ui);
}

.chest__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(var(--slot), 1fr));
  align-content: start;
  gap: calc(var(--px-ui) * 3);
  max-height: calc(var(--slot) * 5 + var(--px-ui) * 16);
  overflow-y: auto;
  padding: calc(var(--px-ui) * 1);
}

.chest .rpg-slot.is-moved {
  animation: chest-moved 420ms steps(6) both;
}

@keyframes chest-moved {
  0% { transform: scale(0.7); filter: brightness(2.2); }
  60% { transform: scale(1.1); filter: brightness(1.4); }
  100% { transform: scale(1); filter: none; }
}

@media (max-width: 760px) {
  .chest {
    --slot: 44px;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: repeat(2, minmax(0, 1fr));
    gap: calc(var(--px-ui) * 3);
    height: 100%;
  }

  .chest__side {
    gap: calc(var(--px-ui) * 2);
    padding: calc(var(--px-ui) * 3);
  }

  .chest__grid {
    max-height: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .chest .rpg-slot.is-moved {
    animation: none;
  }
}
</style>
