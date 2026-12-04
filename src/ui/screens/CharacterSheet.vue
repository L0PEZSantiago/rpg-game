<script setup>
import ItemSlot from '../components/ItemSlot.vue'
import RpgBar from '../components/RpgBar.vue'

/**
 * Fiche de personnage : portrait animé (slot `avatar`), niveau, expérience,
 * objets portés et caractéristiques en tuiles illustrées.
 *
 *   stats    : [{ id, label, value, icon, tip? }]
 *   equipped : [{ id, label, icon, item: Case | null }]
 */
defineProps({
  name: { type: String, default: '' },
  className: { type: String, default: '' },
  level: { type: Number, default: 1 },
  xp: { type: Number, default: 0 },
  nextXp: { type: Number, default: 0 },
  stats: { type: Array, required: true },
  equipped: { type: Array, default: () => [] },
  /** Sans bandeau (titre, fermeture) : pour l'afficher dans une page. */
  embedded: { type: Boolean, default: false },
})

const emit = defineEmits(['close'])
</script>

<template>
  <div class="sheet">
    <header v-if="!embedded" class="rpg-win-head">
      <h2 class="rpg-win-head__title"><img src="/assets/Icons/armor.png" alt="" />Personnage</h2>
      <span class="sheet__spacer"></span>
      <button type="button" class="rpg-modal__close" aria-label="Fermer" @click="emit('close')"></button>
    </header>

    <section class="sheet__hero rpg-well-dark">
      <div class="sheet__portrait">
        <div class="sheet__portrait-clip rpg-inset"><slot name="avatar" /></div>
        <span class="sheet__level" v-tip="'Niveau'">{{ level }}</span>
      </div>
      <div class="sheet__who">
        <h3>{{ name }}</h3>
        <span class="sheet__class">{{ className }}</span>
        <div v-if="nextXp" class="sheet__xp" v-tip="`Expérience : ${xp} / ${nextXp}`">
          <RpgBar kind="xp" :value="xp" :max="nextXp" />
        </div>
      </div>
      <div v-if="equipped.length" class="sheet__worn" aria-label="Équipement porté">
        <ItemSlot
          v-for="slot in equipped"
          :key="slot.id"
          as="div"
          :item="slot.item"
          :placeholder="slot.icon"
          :label="slot.label"
          v-tip="slot.item ? slot.item.name : `${slot.label} : vide`"
        />
      </div>
    </section>

    <dl class="sheet__stats">
      <div v-for="stat in stats" :key="stat.id" class="sheet__stat" v-tip="stat.tip ?? ''">
        <img :src="stat.icon" alt="" />
        <dt>{{ stat.label }}</dt>
        <dd>{{ stat.value }}</dd>
      </div>
    </dl>
  </div>
</template>

<style>
.sheet {
  display: grid;
  gap: calc(var(--px-ui) * 6);
  color: var(--text);
  font-family: var(--font-ui);
  text-align: left;
}

.sheet__spacer {
  flex: 1;
}

.sheet__hero {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: calc(var(--px-ui) * 7);
  padding: calc(var(--px-ui) * 6);
}

.sheet__portrait {
  position: relative;
  width: 96px;
  height: 96px;
}

.sheet__portrait-clip {
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  overflow: hidden;
}

/* le cadrage du sprite (échelle, décalage) est calculé par App.vue : avatarFitStyle */
.sheet .sheet__portrait-clip > .animated-avatar {
  width: 100%;
  height: 100%;
  border: 0;
  background: none;
}

.sheet__level {
  position: absolute;
  right: -10px;
  bottom: -10px;
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  background: var(--img-medallion-gold) center / 100% 100% no-repeat;
  color: var(--wood-900);
  font: 700 0.95rem/1 var(--font-ui);
  image-rendering: pixelated;
}

.sheet__who {
  display: grid;
  gap: calc(var(--px-ui) * 2);
  min-width: 0;
}

.sheet.sheet .sheet__who h3 {
  margin: 0;
  overflow: hidden;
  color: var(--gold-hi);
  font: 700 1.3rem/1.15 var(--font-ui);
  letter-spacing: 0;
  text-overflow: ellipsis;
  text-shadow: var(--shadow-text);
  white-space: nowrap;
}

.sheet__class {
  color: var(--text-dim);
  font-size: 0.95rem;
  font-weight: 700;
}

.sheet__xp {
  max-width: 260px;
  margin-top: calc(var(--px-ui) * 2);
}

.sheet__worn {
  display: flex;
  gap: calc(var(--px-ui) * 4);
}

.sheet__worn .rpg-slot {
  width: 56px;
}

.sheet.sheet .sheet__stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: calc(var(--px-ui) * 4);
  margin: 0;
}

.sheet__stat {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  grid-template-areas: 'icon value' 'icon label';
  align-items: center;
  column-gap: calc(var(--px-ui) * 5);
  padding: calc(var(--px-ui) * 4) calc(var(--px-ui) * 5);
  background: var(--wood-800);
  box-shadow: 0 0 0 var(--px-ui) var(--wood-900), inset 0 var(--px-ui) 0 rgba(255, 255, 255, 0.05);
}

.sheet__stat img {
  grid-area: icon;
  width: 32px;
  height: 32px;
  object-fit: contain;
  image-rendering: pixelated;
}

.sheet.sheet .sheet__stat dd {
  grid-area: value;
  margin: 0;
  color: var(--text);
  font: 700 1.3rem/1.1 var(--font-ui);
  text-shadow: var(--shadow-text);
}

.sheet.sheet .sheet__stat dt {
  grid-area: label;
  overflow: hidden;
  color: var(--text-dim);
  font-size: 0.78rem;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (max-width: 760px) {
  .sheet {
    gap: calc(var(--px-ui) * 5);
  }

  .sheet__hero {
    grid-template-columns: auto minmax(0, 1fr);
    gap: calc(var(--px-ui) * 6);
    padding: calc(var(--px-ui) * 5);
  }

  .sheet__portrait {
    width: 72px;
    height: 72px;
  }

  .sheet__worn {
    grid-column: 1 / -1;
    justify-content: center;
  }

  .sheet.sheet .sheet__stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .sheet__stat img {
    width: 26px;
    height: 26px;
  }

  .sheet.sheet .sheet__stat dd {
    font-size: 1.15rem;
  }
}

@media (max-height: 520px) and (min-width: 761px) {
  .sheet {
    gap: calc(var(--px-ui) * 4);
  }

  .sheet__hero {
    padding: calc(var(--px-ui) * 4) calc(var(--px-ui) * 6);
  }

  .sheet__portrait {
    width: 64px;
    height: 64px;
  }

  .sheet__stat {
    padding-block: calc(var(--px-ui) * 2);
  }
}
</style>
