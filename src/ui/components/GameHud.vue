<script setup>
import RpgBar from './RpgBar.vue'

/**
 * Bandeau d'état du héros : portrait animé, jauges PV / mana / XP, bourse.
 * Le slot par défaut accueille les médaillons d'action (sac, compétences…).
 */
defineProps({
  name: { type: String, required: true },
  className: { type: String, default: '' },
  level: { type: Number, default: 1 },
  hp: { type: Number, required: true },
  maxHp: { type: Number, required: true },
  mana: { type: Number, required: true },
  maxMana: { type: Number, required: true },
  xp: { type: Number, default: 0 },
  nextXp: { type: Number, default: 1 },
  gold: { type: Number, default: 0 },
  torchSteps: { type: Number, default: 0 },
  portrait: { type: String, default: '' },
  /** (source, frames, pace) => style animant la planche de sprites. */
  spriteStyle: { type: Function, required: true },
})

const ICON = '/assets/Icons'
</script>

<template>
  <header class="rpg-hud rpg-panel rpg-panel--stone">
    <div class="rpg-hud__portrait" aria-hidden="true">
      <div class="rpg-hud__sprite">
        <img :src="portrait" alt="" :style="spriteStyle(portrait, 4, 1)" />
      </div>
      <span class="rpg-hud__level">{{ level }}</span>
    </div>

    <div class="rpg-hud__identity">
      <h1 class="rpg-hud__name">{{ name }}</h1>
      <span class="rpg-hud__class">{{ className }} · niv. {{ level }}</span>
    </div>

    <div class="rpg-hud__bars">
      <div v-tip="'Points de vie'" class="rpg-hud__bar">
        <img :src="`${ICON}/heart.png`" alt="" />
        <RpgBar :value="hp" :max="maxHp" size="lg" show-value label="Points de vie" />
      </div>
      <div v-tip="'Mana'" class="rpg-hud__bar">
        <img :src="`${ICON}/mana_drop.svg`" alt="" />
        <RpgBar :value="mana" :max="maxMana" kind="mana" size="lg" show-value label="Mana" />
      </div>
      <div v-tip="`Expérience : ${xp} / ${nextXp}`" class="rpg-hud__bar rpg-hud__bar--xp">
        <span class="rpg-hud__xp-tag" aria-hidden="true">XP</span>
        <RpgBar :value="xp" :max="nextXp" kind="xp" label="Expérience" />
      </div>
    </div>

    <div class="rpg-hud__purse">
      <span v-tip="'Or'" class="rpg-chip"><img :src="`${ICON}/gold_coin.png`" alt="Or" />{{ gold }}</span>
      <span v-if="torchSteps > 0" v-tip="'Torche : pas restants'" class="rpg-chip rpg-hud__torch">
        <img :src="`${ICON}/torche-runique.png`" alt="Torche" />{{ torchSteps }}
      </span>
    </div>

    <nav class="rpg-hud__dock" aria-label="Menus">
      <slot />
    </nav>
  </header>
</template>

<style>
.rpg-hud.rpg-hud {
  display: grid;
  grid-template-columns: auto minmax(0, auto) minmax(180px, 1fr) auto auto;
  align-items: center;
  gap: calc(var(--px-ui) * 4) calc(var(--px-ui) * 8);
  padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 4);
}

.rpg-hud__portrait {
  position: relative;
  width: calc(var(--px-ui) * 28);
  height: calc(var(--px-ui) * 28);
  background: var(--img-medallion-gold) center / 100% 100% no-repeat;
}

.rpg-hud__sprite {
  position: absolute;
  inset: 16%;
  overflow: hidden;
  border-radius: 50%;
}

.rpg-hud__sprite img {
  display: block;
  height: 100%;
  image-rendering: pixelated;
}

.rpg-hud__level {
  position: absolute;
  right: calc(var(--px-ui) * -2);
  bottom: calc(var(--px-ui) * -1);
  min-width: calc(var(--px-ui) * 10);
  padding: 0 calc(var(--px-ui) * 2);
  box-sizing: border-box;
  background: var(--gold);
  box-shadow:
    0 0 0 var(--px-ui) var(--wood-900),
    inset var(--px-ui) var(--px-ui) 0 var(--gold-glint);
  color: #3a1d08;
  font: 700 0.9rem/1.25 var(--font-ui);
  text-align: center;
}

.rpg-hud__identity {
  display: grid;
  min-width: 0;
}

.rpg-hud__name {
  margin: 0;
  overflow: hidden;
  font-family: var(--font-heading);
  font-size: 1.6rem;
  line-height: 1.2;
  color: var(--gold-hi);
  text-overflow: ellipsis;
  text-shadow: var(--shadow-text);
  white-space: nowrap;
}

.rpg-hud__class {
  color: var(--text-dim);
  font-size: 0.95rem;
  white-space: nowrap;
}

.rpg-hud__bars {
  display: grid;
  gap: calc(var(--px-ui) * 2);
  min-width: 0;
  max-width: 420px;
}

.rpg-hud__bar {
  display: grid;
  grid-template-columns: calc(var(--px-ui) * 10) minmax(0, 1fr);
  align-items: center;
  gap: calc(var(--px-ui) * 3);
}

.rpg-hud__bar > img {
  width: calc(var(--px-ui) * 10);
  height: calc(var(--px-ui) * 10);
  object-fit: contain;
}

.rpg-hud__xp-tag {
  font: 700 0.7rem/1 var(--font-ui);
  letter-spacing: -0.02em;
  color: var(--xp-hi);
  text-align: center;
  white-space: nowrap;
}

.rpg-hud__bar--xp .rpg-bar {
  height: calc(var(--px-ui) * 6);
}

.rpg-hud__purse {
  display: grid;
  gap: calc(var(--px-ui) * 3);
  justify-items: start;
}

.rpg-hud__purse .rpg-chip {
  font-size: 1rem;
}

.rpg-hud__torch {
  color: var(--ember);
}

.rpg-hud__dock {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 4);
}

/* Tablette : les médaillons passent sur une seconde ligne */
@media (max-width: 1100px) {
  .rpg-hud.rpg-hud {
    grid-template-columns: auto minmax(0, 1fr) auto;
  }

  .rpg-hud__identity {
    display: none;
  }

  .rpg-hud__dock {
    grid-column: 1 / -1;
    justify-content: space-between;
  }
}

/* Mobile : le dock est rendu ailleurs (barre basse), le bandeau reste compact */
@media (max-width: 760px) {
  .rpg-hud.rpg-hud {
    gap: calc(var(--px-ui) * 3) calc(var(--px-ui) * 5);
    padding: calc(var(--px-ui) * 1) calc(var(--px-ui) * 2);
  }

  .rpg-hud__portrait {
    width: calc(var(--px-ui) * 24);
    height: calc(var(--px-ui) * 24);
  }

  .rpg-hud__bar--xp .rpg-bar {
    height: calc(var(--px-ui) * 5);
  }

  .rpg-hud__purse .rpg-chip {
    font-size: 0.95rem;
  }

  .rpg-hud__dock:empty {
    display: none;
  }
}

/* Paysage mobile : une seule ligne, jauges côte à côte */
@media (max-width: 900px) and (orientation: landscape) and (max-height: 520px) {
  .rpg-hud.rpg-hud {
    grid-template-columns: auto minmax(0, 1fr) auto;
    padding: 0 calc(var(--px-ui) * 2);
  }

  .rpg-hud__portrait {
    width: calc(var(--px-ui) * 18);
    height: calc(var(--px-ui) * 18);
  }

  .rpg-hud__bars {
    grid-template-columns: 1fr 1fr 0.6fr;
    max-width: none;
    gap: calc(var(--px-ui) * 5);
  }

  .rpg-hud__bar {
    grid-template-columns: calc(var(--px-ui) * 8) minmax(0, 1fr);
    gap: calc(var(--px-ui) * 2);
  }

  .rpg-hud__bar > img {
    width: calc(var(--px-ui) * 8);
    height: calc(var(--px-ui) * 8);
  }

  .rpg-hud__bar .rpg-bar--lg {
    height: calc(var(--px-ui) * 9);
  }

  .rpg-hud__purse {
    grid-auto-flow: column;
  }
}
</style>
