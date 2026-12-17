<script setup>
import RpgBar from './RpgBar.vue'

defineEmits(['character'])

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
  /** Vie basse : la jauge palpite, pour le voir du coin de l'œil avant d'engager un monstre. */
  low: { type: Boolean, default: false },
  torchSteps: { type: Number, default: 0 },
  portrait: { type: String, default: '' },
  /** (source, frames, pace) => style animant la planche de sprites. */
  spriteStyle: { type: Function, required: true },
})

const ICON = '/assets/Icons'
</script>

<template>
  <header class="rpg-hud" :class="{ 'is-low': low }">
    <button
      type="button" class="rpg-hud__portrait"
      :aria-label="`Fiche de ${name}, ${className}, niveau ${level}`"
      v-tip="'Caractéristiques'" @click="$emit('character')"
    >
      <span class="rpg-hud__sprite">
        <span><img :src="portrait" alt="" :style="spriteStyle(portrait, 4, 1)" /></span>
      </span>
      <span class="rpg-hud__level">{{ level }}</span>
    </button>

    <div class="rpg-hud__identity">
      <h1 class="rpg-hud__name">{{ name }}</h1>
      <span class="rpg-hud__class">{{ className }}</span>
    </div>

    <div class="rpg-hud__bars">
      <div v-tip="'Points de vie'" class="rpg-hud__bar rpg-hud__bar--hp">
        <img :src="`${ICON}/heart.png`" alt="" />
        <RpgBar :value="hp" :max="maxHp" size="lg" show-value label="Points de vie" />
      </div>
      <div v-tip="'Mana'" class="rpg-hud__bar rpg-hud__bar--mana">
        <img :src="`${ICON}/mana_drop.svg`" alt="" />
        <RpgBar :value="mana" :max="maxMana" kind="mana" size="lg" show-value label="Mana" />
      </div>
      <div v-tip="`Expérience : ${xp} / ${nextXp}`" class="rpg-hud__bar rpg-hud__bar--xp">
        <RpgBar :value="xp" :max="nextXp" kind="xp" label="Expérience" />
      </div>
    </div>

    <div class="rpg-hud__purse">
      <span v-tip="'Ton or'" class="rpg-chip rpg-hud__gold"><img :src="`${ICON}/gold_coin.png`" alt="Or" />{{ gold }}</span>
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
.rpg-hud {
  --medal: 90px;
  --rim: linear-gradient(135deg, #f8d481, #8b5129 29%, #ffe1a0 47%, #9a622e 67%, #523218 80%, #ebae51);
  display: grid;
  align-items: center;
  grid-template-columns: var(--medal) minmax(0, 1fr);
  grid-template-areas: "portrait name" "portrait stats";
  grid-template-rows: 27px 61px;
  color: #fff3cc;
  isolation: isolate;
}

.rpg-hud button.rpg-hud__portrait {
  grid-area: portrait;
  position: relative;
  width: var(--medal);
  height: var(--medal);
  min-width: 0;
  padding: 0;
  border: 0;
  cursor: pointer;
  touch-action: manipulation;
  z-index: 1;
  background: var(--rim);
  border-radius: 50%;
  box-shadow: 0 0 0 2px #190e0c, inset 0 0 0 1px #ffda7c, inset 0 0 0 3px #502815, 0 4px 8px #000b;
}

.rpg-hud__portrait:focus-visible { outline: 3px solid #fff3ae; outline-offset: 3px; }
.rpg-hud__portrait:hover, .rpg-hud__portrait:active { filter: brightness(1.18); }

.rpg-hud__sprite {
  position: absolute;
  inset: 8%;
  overflow: hidden;
  border-radius: 50%;
  box-shadow: 0 0 0 2px #211412, 0 0 0 3px #e6aa51, inset 0 0 12px #08080b;
  background: radial-gradient(ellipse at 50% 70%, #9e6d32, #462624 57%, #180e14 85%);
}

/* Planche de face 64 × 64. Le médaillon cadre la tête et les épaules. */
.rpg-hud__sprite > span { position: absolute; inset: -67% -97% -127%; }
.rpg-hud__sprite img { display: block; height: 100%; max-width: none; image-rendering: pixelated; }

.rpg-hud__level {
  position: absolute;
  left: 50%;
  bottom: -5px;
  translate: -50% 0;
  min-width: 27px;
  padding: 1px 5px;
  background: linear-gradient(#522c1b, #1d1011);
  border: 2px solid #edba61;
  box-shadow: 0 0 0 2px #23120f, inset 0 0 0 1px #744022;
  color: #ffe797;
  font: 800 1rem/1.1 var(--font-ui);
  text-align: center;
}
.rpg-hud__level::before, .rpg-hud__level::after {
  content: "";
  position: absolute;
  width: 7px;
  height: 7px;
  background: #d78c37;
  border: 1px solid #411e0f;
  rotate: 45deg;
  top: calc(50% - 4px);
}
.rpg-hud__level::before { left: -7px; }
.rpg-hud__level::after { right: -7px; }

.rpg-hud__identity {
  grid-area: name;
  display: flex;
  align-items: baseline;
  padding: 0 25px 3px 28px;
  margin-left: -20px;
  gap: 12px;
  min-width: 0;
  background: linear-gradient(90deg, #140e10fa 60%, transparent);
  text-shadow: 0 2px 2px #090508;
}
.rpg-hud__name {
  margin: 0;
  font: 700 1.14rem/1.32 var(--font-heading);
  color: #ffe29d;
  text-overflow: ellipsis;
  overflow: hidden;
  white-space: nowrap;
}
.rpg-hud__class { color: #edcc91; font-size: .9rem; }
.rpg-hud__bars {
  grid-area: stats;
  display: grid;
  gap: 2px;
  margin-left: -18px;
  min-width: 0;
  filter: drop-shadow(0 2px 1px #10090a) drop-shadow(0 0 1px #090609);
}

.rpg-hud__bar {
  --tip: polygon(0 0, calc(100% - 12px) 0, 100% 50%, calc(100% - 12px) 100%, 0 100%);
  position: relative;
  height: 26px;
  background: var(--rim);
  clip-path: var(--tip);
  padding: 2px;
}
.rpg-hud__bar--mana { margin-right: 12px; height: 23px; }
.rpg-hud__bar--xp { margin-right: 27px; height: 8px; padding: 1px; }
.rpg-hud__bar > img {
  position: absolute;
  z-index: 1;
  left: 23px;
  top: 50%;
  translate: 0 -50%;
  height: 17px;
  width: 17px;
  filter: drop-shadow(1px 1px 1px #10080b);
  image-rendering: pixelated;
}
.rpg-hud__bar .rpg-bar {
  height: 100%;
  clip-path: var(--tip);
  border: 2px solid #150d11;
  background: #1d1824;
  border-image: none;
  padding-left: 18px;
}
.rpg-hud__bar .rpg-bar__fill, .rpg-hud__bar .rpg-bar__ghost {
  left: 18px;
  width: calc(var(--ratio) * (100% - 18px));
}
.rpg-hud__bar .rpg-bar__fill {
  background:
    linear-gradient(#fff9 0 1px, #ffffff26 1px 35%, transparent 36% 75%, #18050f4f 75%),
    linear-gradient(90deg, #8e1726, #cf2833 52%, #ff5342);
}
.rpg-hud__bar--mana .rpg-bar__fill {
  background:
    linear-gradient(#fff9 0 1px, #ffffff26 1px 35%, transparent 36% 75%, #0808224f 75%),
    linear-gradient(90deg, #173577, #1e65c2 48%, #4fc4f2);
}
.rpg-hud__bar--xp .rpg-bar { border-width: 1px; }
.rpg-hud__bar--xp .rpg-bar__fill { background: linear-gradient(#ffffae, #ffae26); }
.rpg-hud__bar--xp .rpg-bar::after {
  content: "";
  position: absolute;
  inset: 0 0 0 18px;
  background: repeating-linear-gradient(90deg, transparent 0 calc(10% - 2px), #89633b 0 10%);
}
.rpg-hud__bar .rpg-bar__label {
  padding-left: 27px;
  font: 800 .95rem/1 var(--font-ui);
  text-shadow: 0 1px 1px #000, 1px 1px 2px #000, -1px -1px 2px #000;
  color: white;
}
.rpg-hud__bar--hp .rpg-bar__label { font-size: 1.03rem; }
.rpg-hud.is-low .rpg-hud__bar--hp { background: #ff6446; }
@media (prefers-reduced-motion: no-preference) {
  .rpg-hud.is-low .rpg-hud__bar--hp img { animation: rpg-hud-beat .9s steps(2) infinite; }
}
@keyframes rpg-hud-beat { 50% { scale: 1.25; } }

.rpg-hud__purse {
  position: absolute;
  left: calc(var(--medal) + 4px);
  top: calc(100% + 17px);
  display: flex;
  gap: 9px;
}
.rpg-hud__purse .rpg-chip {
  font: 700 .94rem/1 var(--font-ui);
  padding: 1px 7px;
  min-height: 23px;
  background: #201415eb;
  color: #ffdf91;
  box-shadow: 0 0 0 1px #a2703d, 0 0 0 2px #1a110c;
}
.rpg-hud__purse img { width: 17px; height: 17px; }
.rpg-hud__dock { display: flex; align-items: center; }
.rpg-hud__dock:empty { display: none; }
@media (max-width: 900px), (max-width: 1100px) and (max-height: 520px) {
  .rpg-hud { --medal: 64px; grid-template-areas: "portrait stats"; grid-template-rows: auto; }
  .rpg-hud__identity { display: none; }
  .rpg-hud__bar { height: 24px; }
  .rpg-hud__bar--mana { height: 22px; margin-right: 7px; }
  .rpg-hud__bar--xp { height: 8px; margin-right: 18px; }
  .rpg-hud__bar > img { width: 14px; height: 14px; left: 21px; }
  .rpg-hud__bar .rpg-bar__label { font-size: .91rem; }
  .rpg-hud__bar--hp .rpg-bar__label { font-size: .98rem; }
  .rpg-hud__purse { top: calc(100% - 1px); }
  .rpg-hud__purse .rpg-chip { font-size: .85rem; min-height: 21px; padding: 0 4px; }
}
</style>
