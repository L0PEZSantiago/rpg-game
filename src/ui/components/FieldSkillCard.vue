<script setup>
import { GLYPHS } from '../icons/glyphs'

/**
 * La fiche d'un sort de terrain (un par classe, lancé hors combat) : son médaillon, ce qu'il fait,
 * quand il se recharge — et, en jeu, où il en est.
 *
 *   skill    : { name, icon, text }
 *   recharge : la phrase qui dit quand il redevient prêt
 *   state    : { ready, spent, reason } — en jeu seulement
 */
defineProps({
  skill: { type: Object, required: true },
  recharge: { type: String, default: '' },
  state: { type: Object, default: null },
})
</script>

<template>
  <section class="fskill">
    <header class="fskill__head">
      <span class="rpg-node fskill__node is-on"><img :src="skill.icon" alt="" /></span>
      <div class="fskill__title">
        <h3>{{ skill.name }}</h3>
        <div class="fskill__chips">
          <span class="rpg-chip fskill__kind">Sort de terrain · hors combat</span>
          <span v-if="state" class="rpg-chip fskill__state" :class="state.ready ? 'is-ready' : state.spent ? 'is-spent' : 'is-blocked'">
            <img v-if="!state.ready" :src="state.spent ? GLYPHS.hourglass : GLYPHS.lock" alt="" />{{ state.ready ? 'Prêt' : state.spent ? 'En recharge' : 'Pas maintenant' }}
          </span>
        </div>
      </div>
    </header>
    <p class="fskill__text">{{ skill.text }}</p>
    <p v-if="state && !state.ready && !state.spent && state.reason" class="fskill__why"><img :src="GLYPHS.lock" alt="" />{{ state.reason }}</p>
    <p v-if="recharge" class="fskill__recharge"><img :src="GLYPHS.hourglass" alt="" />{{ recharge }}</p>
  </section>
</template>

<style>
.fskill {
  display: grid;
  gap: calc(var(--px-ui) * 5);
  color: var(--text);
  font-family: var(--font-ui);
  text-align: left;
}

.fskill__head {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 6);
}

.fskill .fskill__node.rpg-node {
  --node: 64px;
  background-image: var(--img-medallion-gold);
  filter: drop-shadow(0 0 calc(var(--px-ui) * 3) rgba(140, 222, 255, 0.75));
}

.fskill .fskill__node > img {
  width: 62%;
  height: 62%;
  filter: none;
}

.fskill__title {
  display: grid;
  gap: calc(var(--px-ui) * 3);
  min-width: 0;
}

.fskill__title h3 {
  margin: 0;
  color: var(--gold-hi);
  font: 700 1.35rem/1.1 var(--font-title, var(--font-ui));
}

.fskill__chips {
  display: flex;
  flex-wrap: wrap;
  gap: calc(var(--px-ui) * 3);
}

.fskill .rpg-chip {
  display: inline-flex;
  align-items: center;
  gap: calc(var(--px-ui) * 2);
  font: 700 0.84rem/1.2 var(--font-ui);
}

.fskill .rpg-chip img {
  width: 1em;
  height: 1em;
  image-rendering: pixelated;
}

.fskill .fskill__kind {
  color: #9fd6ff;
}

.fskill .fskill__state.is-ready {
  color: #a6e3a1;
}

.fskill .fskill__state.is-spent {
  color: var(--text-dim);
}

.fskill .fskill__state.is-blocked {
  color: #ffb39c;
}

.fskill__text {
  margin: 0;
  font-size: 1rem;
  line-height: 1.4;
}

.fskill__why,
.fskill__recharge {
  display: flex;
  align-items: flex-start;
  gap: calc(var(--px-ui) * 3);
  margin: 0;
  font-size: 0.9rem;
  line-height: 1.35;
}

.fskill__why {
  color: #ffb39c;
}

.fskill__recharge {
  color: var(--text-dim);
}

.fskill__why img,
.fskill__recharge img {
  flex: none;
  width: 1.1em;
  height: 1.1em;
  margin-top: 0.1em;
  image-rendering: pixelated;
}
</style>
