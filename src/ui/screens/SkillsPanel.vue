<script setup>
import { computed, nextTick, onMounted, ref } from 'vue'
import { GLYPHS } from '../icons/glyphs'
import { MENU_ICONS } from '../icons/generated-icons'
import FieldSkillCard from '../components/FieldSkillCard.vue'

/**
 * Compétences de classe : une frise de médaillons rangés par niveau de
 * déblocage, et la fiche de celle qu'on regarde (coûts en pastilles).
 *
 *   skills : [{ id, name, description, icon, unlocked, unlockLevel,
 *               apCost, manaCost, cooldown }]
 *   field  : le sort de terrain de la classe (hors combat), au bout de la frise —
 *            { skill: { name, icon, text }, recharge, state } ou null
 */
const props = defineProps({
  className: { type: String, default: '' },
  level: { type: Number, default: 1 },
  skills: { type: Array, required: true },
  field: { type: Object, default: null },
})

const emit = defineEmits(['select', 'close'])

const root = ref(null)
const selectedId = ref('')
const FIELD_ID = '__field'
const fieldSelected = computed(() => Boolean(props.field) && selectedId.value === FIELD_ID)
const selected = computed(() => (fieldSelected.value ? null : props.skills.find((skill) => skill.id === selectedId.value) ?? props.skills[0] ?? null))

function selectField() {
  selectedId.value = FIELD_ID
}

function select(skill) {
  if (selectedId.value !== skill.id) emit('select', skill.id)
  selectedId.value = skill.id
}

onMounted(() => {
  selectedId.value = props.skills[0]?.id ?? ''
  nextTick(() => root.value?.querySelector('.skills__step .rpg-node')?.focus({ preventScroll: true }))
})
</script>

<template>
  <div ref="root" class="skills">
    <header class="rpg-win-head">
      <h2 class="rpg-win-head__title"><img :src="MENU_ICONS.skills" alt="" />Compétences</h2>
      <span v-if="className" class="rpg-win-head__sub">{{ className }}</span>
      <span class="skills__spacer"></span>
      <button type="button" class="rpg-modal__close" aria-label="Fermer" @click="emit('close')"></button>
    </header>

    <ol class="skills__track" aria-label="Compétences de classe">
      <li
        v-for="skill in skills"
        :key="skill.id"
        class="skills__step"
        :class="{ 'is-on': skill.unlocked, 'is-selected': skill.id === selected?.id }"
      >
        <button
          type="button"
          class="rpg-node"
          :class="{ 'is-on': skill.unlocked, 'is-selected': skill.id === selected?.id }"
          :aria-label="`${skill.name} — ${skill.unlocked ? 'débloquée' : `niveau ${skill.unlockLevel} requis`}`"
          :aria-pressed="skill.id === selected?.id"
          @click="select(skill)"
          @focus="select(skill)"
        >
          <img :src="skill.icon" alt="" />
          <img v-if="!skill.unlocked" class="rpg-node__mark" :src="GLYPHS.lock" alt="" />
        </button>
        <small class="skills__level">Niv. {{ skill.unlockLevel }}</small>
      </li>
      <!-- le sort de terrain : à part de la frise des niveaux, il se lance hors combat -->
      <li v-if="field" class="skills__step skills__step--field is-on" :class="{ 'is-selected': fieldSelected }">
        <button
          type="button"
          class="rpg-node is-on"
          :class="{ 'is-selected': fieldSelected }"
          :aria-label="`${field.skill.name} — sort de terrain, hors combat`"
          :aria-pressed="fieldSelected"
          @click="selectField"
          @focus="selectField"
        >
          <img :src="field.skill.icon" alt="" />
        </button>
        <small class="skills__level">Terrain</small>
      </li>
    </ol>

    <section v-if="fieldSelected" class="skills__detail rpg-well-dark" aria-live="polite">
      <FieldSkillCard :skill="field.skill" :recharge="field.recharge" :state="field.state" />
    </section>

    <section v-else-if="selected" class="skills__detail rpg-well-dark" aria-live="polite">
      <header class="skills__card">
        <span class="rpg-node skills__card-node" :class="{ 'is-on': selected.unlocked }"><img :src="selected.icon" alt="" /></span>
        <div class="skills__card-title">
          <h3>{{ selected.name }}</h3>
          <div class="skills__chips">
            <span v-if="selected.unlocked" class="rpg-chip skills__chip-on">Débloquée</span>
            <span v-else class="rpg-chip skills__chip-off"><img :src="GLYPHS.lock" alt="" />Niveau {{ selected.unlockLevel }}</span>
          </div>
        </div>
      </header>
      <p class="skills__desc">{{ selected.description }}</p>
      <div class="skills__costs">
        <span class="skills__cost" v-tip="'Points d’action'"><img :src="GLYPHS.ap" alt="" /><strong>{{ selected.apCost }}</strong><small>PA</small></span>
        <span class="skills__cost" v-tip="'Coût en mana'"><img :src="GLYPHS.mana" alt="" /><strong>{{ selected.manaCost }}</strong><small>mana</small></span>
        <span class="skills__cost" v-tip="'Temps de recharge'">
          <img :src="GLYPHS.cooldown" alt="" /><strong>{{ selected.cooldown }}</strong><small>tour{{ selected.cooldown > 1 ? 's' : '' }}</small>
        </span>
      </div>
    </section>
  </div>
</template>

<style>
.skills {
  --skill-node: 56px;
  display: grid;
  gap: calc(var(--px-ui) * 6);
  color: var(--text);
  font-family: var(--font-ui);
  text-align: left;
}

.skills .rpg-win-head__title {
  flex: none;
}

.skills__spacer {
  flex: 1;
}

.skills .rpg-node > img:first-child {
  width: 68%;
  height: 68%;
}

.skills.skills .skills__track {
  display: flex;
  align-items: flex-start;
  margin: 0;
  padding: calc(var(--px-ui) * 4) calc(var(--px-ui) * 3) 0;
  list-style: none;
}

.skills.skills .skills__step {
  position: relative;
  display: grid;
  flex: 1 1 0;
  justify-items: end;
  gap: calc(var(--px-ui) * 3);
  margin: 0;
  padding: 0;
  border: 0;
  background: none;
}

.skills.skills .skills__step:first-child {
  flex: 0 0 auto;
}

.skills__step:not(:first-child)::before {
  content: '';
  position: absolute;
  top: calc(var(--skill-node) / 2 - var(--px-ui));
  left: 0;
  right: var(--skill-node);
  height: calc(var(--px-ui) * 2);
  background: var(--wood-500);
  box-shadow: 0 var(--px-ui) 0 rgba(0, 0, 0, 0.45);
}

.skills__step.is-on:not(:first-child)::before {
  background: var(--gold);
}

.skills .skills__step .rpg-node {
  --node: var(--skill-node);
}

/* le sort de terrain : au bout de la rangée, sans trait qui le relie aux niveaux, en bleu */
.skills.skills .skills__step--field {
  flex: 0 0 auto;
  justify-items: center;
  margin-left: calc(var(--px-ui) * 6);
}

.skills__step--field .skills__level {
  width: auto;
  min-width: var(--skill-node);
}

.skills__step--field::before {
  display: none;
}

.skills .skills__step--field .rpg-node {
  filter: drop-shadow(0 0 calc(var(--px-ui) * 3) rgba(140, 222, 255, 0.8));
}

.skills__step.skills__step--field .skills__level {
  color: #9fd6ff;
}

.skills__level {
  width: var(--skill-node);
  color: var(--text-faint);
  font-size: 0.86rem;
  font-weight: 700;
  text-align: center;
}

.skills__step.is-on .skills__level {
  color: var(--gold-hi);
}

.skills__detail {
  display: grid;
  align-content: start;
  gap: calc(var(--px-ui) * 5);
  min-height: 11.5rem;
  padding: calc(var(--px-ui) * 6);
}

.skills__card {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 5);
}

.skills__card .skills__card-node {
  --node: 60px;
}

.skills__card-title {
  display: grid;
  gap: calc(var(--px-ui) * 3);
  min-width: 0;
}

.skills.skills .skills__card-title h3 {
  margin: 0;
  color: var(--gold-hi);
  font: 700 1.15rem/1.15 var(--font-ui);
  letter-spacing: 0;
  text-shadow: var(--shadow-text);
}

.skills__chips {
  display: flex;
  gap: calc(var(--px-ui) * 3);
}

.skills__chip-on.rpg-chip {
  background: var(--xp-lo);
  color: var(--xp-hi);
}

.skills__chip-off.rpg-chip {
  color: var(--text-dim);
}

.skills.skills .skills__desc {
  margin: 0;
  color: var(--text);
  font-size: 1rem;
  line-height: 1.35;
}

.skills__costs {
  display: flex;
  flex-wrap: wrap;
  gap: calc(var(--px-ui) * 4);
}

.skills__cost {
  display: inline-flex;
  align-items: center;
  gap: calc(var(--px-ui) * 2);
  padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 5);
  background: var(--wood-800);
  box-shadow: 0 0 0 var(--px-ui) var(--wood-900);
}

.skills__cost img {
  width: calc(var(--px-ui) * 9);
  height: calc(var(--px-ui) * 9);
  image-rendering: pixelated;
}

.skills__cost strong {
  font-size: 1.1rem;
}

.skills__cost small {
  color: var(--text-dim);
  font-size: 0.86rem;
  font-weight: 700;
}

@media (max-width: 760px) {
  .skills {
    --skill-node: 44px;
    gap: calc(var(--px-ui) * 5);
  }

  .skills.skills .skills__track {
    padding-inline: 0;
  }

  .skills__detail {
    padding: calc(var(--px-ui) * 5);
  }

  .skills__card .skills__card-node {
    --node: 48px;
  }
}

/* Laisser la fermeture accessible même pour les noms de classe longs. */
@media (max-width: 480px) {
  .skills .rpg-win-head {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    row-gap: 0;
  }
  .skills .rpg-win-head__title { font-size: clamp(1.05rem, 5.7vw, 1.45rem); }
  .skills .rpg-win-head__sub { margin-left: calc(var(--px-ui) * 16); }
  .skills .skills__spacer { display: none; }
  .skills .rpg-modal__close { grid-area: 1 / 2 / 3 / 3; }
}

@media (max-height: 520px) and (min-width: 761px) {
  .skills {
    --skill-node: 44px;
    grid-template-columns: auto minmax(0, 1fr);
    gap: calc(var(--px-ui) * 4);
  }

  .skills > .rpg-win-head {
    grid-column: 1 / -1;
  }

  .skills.skills .skills__track {
    flex-direction: column;
    align-items: stretch;
    gap: calc(var(--px-ui) * 2);
    padding: 0;
  }

  .skills.skills .skills__step,
  .skills.skills .skills__step:first-child {
    display: flex;
    flex: none;
    align-items: center;
  }

  .skills__step:not(:first-child)::before {
    display: none;
  }

  .skills__level {
    width: auto;
  }

  .skills__detail {
    min-height: 0;
  }
}
</style>
