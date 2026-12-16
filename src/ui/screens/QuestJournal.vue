<script setup>
import RpgBar from '../components/RpgBar.vue'
import RpgButton from '../components/RpgButton.vue'
import { GLYPHS } from '../icons/glyphs'
import { MENU_ICONS } from '../icons/generated-icons'

/**
 * Journal de quêtes (volet latéral) : quêtes en cours avec jauge et
 * récompenses, puis quêtes terminées.
 *
 *   active : [{ id, name, description, isComplete, progress: { current, target },
 *               rewards: [{ key, icon | style, text, tip }] }]
 *   done   : [{ id, name }]
 */
defineProps({
  active: { type: Array, default: () => [] },
  done: { type: Array, default: () => [] },
})

const emit = defineEmits(['turn-in', 'close'])
</script>

<template>
  <div class="quests">
    <header class="rpg-win-head">
      <h2 class="rpg-win-head__title"><img :src="MENU_ICONS.quests" alt="" />Quêtes</h2>
      <button type="button" class="rpg-modal__close" aria-label="Fermer" @click="emit('close')"></button>
    </header>

    <section class="quests__list" aria-label="Quêtes en cours">
      <article v-for="quest in active" :key="quest.id" class="quests__card rpg-well-dark" :class="{ 'is-ready': quest.isComplete }">
        <header>
          <img :src="quest.isComplete ? GLYPHS.check : GLYPHS.scroll" alt="" />
          <h3>{{ quest.name }}</h3>
        </header>
        <p>{{ quest.description }}</p>
        <div class="quests__progress" v-tip="`${quest.progress.current} / ${quest.progress.target}`">
          <RpgBar kind="xp" :value="Math.min(quest.progress.current, quest.progress.target)" :max="quest.progress.target" label="Progression" />
          <strong>{{ Math.min(quest.progress.current, quest.progress.target) }}/{{ quest.progress.target }}</strong>
        </div>
        <div v-if="quest.rewards?.length" class="quests__rewards" aria-label="Récompenses">
          <span v-for="reward in quest.rewards" :key="reward.key" class="rpg-chip" v-tip="reward.tip">
            <img v-if="reward.icon" :src="reward.icon" alt="" /><i v-else-if="reward.style" class="rpg-mat" :style="reward.style"></i>{{ reward.text }}
          </span>
        </div>
        <RpgButton v-if="quest.isComplete" variant="green" size="sm" block :icon="GLYPHS.check" data-sfx="confirm" @click="emit('turn-in', quest.id)">
          Récupérer la récompense
        </RpgButton>
      </article>
      <p v-if="!active.length" class="quests__none">Aucune quête en cours.</p>
    </section>

    <section v-if="done.length" class="quests__done" aria-label="Quêtes terminées">
      <h3>Terminées</h3>
      <ul>
        <li v-for="quest in done" :key="quest.id"><img :src="GLYPHS.check" alt="" />{{ quest.name }}</li>
      </ul>
    </section>
  </div>
</template>

<style>
.quests {
  display: grid;
  gap: calc(var(--px-ui) * 6);
  color: var(--text);
  font-family: var(--font-ui);
  text-align: left;
}

.quests__list {
  display: grid;
  gap: calc(var(--px-ui) * 5);
}

.quests__card {
  display: grid;
  gap: calc(var(--px-ui) * 4);
  padding: calc(var(--px-ui) * 5);
}

.quests__card.is-ready {
  box-shadow: inset 0 0 0 var(--px-ui) var(--xp);
}

.quests__card > header {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 4);
}

.quests__card > header img {
  width: calc(var(--px-ui) * 10);
  height: calc(var(--px-ui) * 10);
  flex: none;
  image-rendering: pixelated;
}

.quests.quests .quests__card h3 {
  margin: 0;
  color: var(--gold-hi);
  font: 700 1.05rem/1.15 var(--font-ui);
  letter-spacing: 0;
  text-shadow: var(--shadow-text);
}

.quests.quests .quests__card p {
  margin: 0;
  color: var(--text-dim);
  font-size: 0.95rem;
  line-height: 1.35;
}

.quests__progress {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 4);
}

.quests__progress .rpg-bar {
  flex: 1 1 auto;
}

.quests__progress strong {
  color: var(--xp-hi);
  font-size: 0.95rem;
}

.quests__rewards {
  display: flex;
  flex-wrap: wrap;
  gap: calc(var(--px-ui) * 3);
}

.quests.quests .quests__none {
  margin: 0;
  padding: calc(var(--px-ui) * 6) 0;
  color: var(--text-faint);
  text-align: center;
}

.quests.quests .quests__done h3 {
  margin: 0 0 calc(var(--px-ui) * 3);
  color: var(--text-dim);
  font: 700 0.9rem/1.2 var(--font-ui);
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.quests__done ul {
  display: grid;
  gap: calc(var(--px-ui) * 2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.quests__done li {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 3);
  color: var(--text-dim);
  font-size: 1rem;
  line-height: 1.3;
}

.quests__done li img {
  width: calc(var(--px-ui) * 8);
  height: calc(var(--px-ui) * 8);
  flex: none;
  image-rendering: pixelated;
}
</style>
