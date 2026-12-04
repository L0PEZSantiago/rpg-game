<script setup>
/**
 * Écran-titre : création du héros, reprise de sauvegarde, tutoriel.
 * Purement présentatif — toute la logique de partie reste dans App.vue,
 * qui reçoit les intentions via les événements émis.
 */
import { computed, ref } from 'vue'
import { RpgButton, RpgIconButton, RpgModal, RpgPanel, RpgSelect } from '../components'

const heroName = defineModel('name', { type: String, required: true })
const classId = defineModel('classId', { type: String, required: true })
const difficulty = defineModel('difficulty', { type: String, required: true })

const props = defineProps({
  title: { type: String, default: 'Chroniques du Voile Brisé' },
  lore: { type: String, default: '' },
  classes: { type: Array, required: true },
  difficulties: { type: Array, required: true },
  /** Planche de sprites « idle » de la classe sélectionnée. */
  classSprite: { type: String, default: '' },
  /** (source, frames, pace) => style CSS animant la planche de sprites. */
  spriteStyle: { type: Function, required: true },
  classLabel: { type: Function, required: true },
  hasSave: { type: Boolean, default: false },
  saveTimestamp: { type: String, default: '' },
  runHistory: { type: Array, default: () => [] },
  dbError: { type: String, default: '' },
  exportMessage: { type: String, default: '' },
})
const emit = defineEmits(['start', 'continue', 'erase', 'tutorial', 'export'])

const ICON = '/assets/Icons'
const DIFFICULTY_META = {
  normal: { icon: `${ICON}/ui/shield.png`, hint: 'L’aventure telle qu’elle est contée' },
  hard: { icon: `${ICON}/ui/skull.png`, hint: 'Ennemis plus coriaces, butin plus riche' },
  hardcore: { icon: `${ICON}/ui/skull_red.png`, hint: 'La mort est définitive' },
}
const RESULT_META = {
  victory: { icon: `${ICON}/quality_perfect.svg`, label: 'Victoire' },
  hardcore_death: { icon: `${ICON}/ui/skull_red.png`, label: 'Mort définitive' },
  retired: { icon: `${ICON}/ui/scroll.png`, label: 'Abandon' },
}

const difficultyOptions = computed(() =>
  props.difficulties.map((entry) => ({
    value: entry.id,
    label: entry.label,
    icon: DIFFICULTY_META[entry.id]?.icon,
    hint: DIFFICULTY_META[entry.id]?.hint,
  })),
)
const selectedClass = computed(() => props.classes.find((entry) => entry.id === classId.value) ?? props.classes[0])
const innate = computed(() => selectedClass.value?.innatePassive ?? null)
const history = computed(() =>
  props.runHistory.map((entry) => ({
    ...entry,
    meta: RESULT_META[entry.result] ?? { icon: `${ICON}/ui/scroll.png`, label: entry.result },
    difficultyLabel: props.difficulties.find((d) => d.id === entry.difficulty)?.label ?? entry.difficulty,
  })),
)

const saveLabel = computed(() => {
  const date = new Date(props.saveTimestamp)
  if (!props.saveTimestamp || Number.isNaN(date.getTime())) return props.saveTimestamp
  return date.toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })
})

const loreOpen = ref(false)
const historyOpen = ref(false)
/** Action destructrice en attente de confirmation : 'start' | 'tutorial' | 'erase' | null */
const pending = ref(null)

const CONFIRM = {
  start: { title: 'Nouvelle campagne', action: 'Lancer', icon: `${ICON}/sword.png` },
  tutorial: { title: 'Tutoriel', action: 'Lancer', icon: `${ICON}/ui/book_green.png` },
  erase: { title: 'Effacer', action: 'Effacer', icon: `${ICON}/ui/skull_red.png` },
}

function request(action) {
  if (props.hasSave) pending.value = action
  else emit(action)
}

function confirmPending() {
  const action = pending.value
  pending.value = null
  if (action) emit(action)
}
</script>

<template>
  <section class="title-screen">
    <header class="title-logo">
      <span class="title-logo__torch title-logo__torch--left" aria-hidden="true"></span>
      <h1 class="title-logo__name">{{ title }}</h1>
      <span class="title-logo__torch title-logo__torch--right" aria-hidden="true"></span>
      <div class="rpg-divider title-logo__rule"></div>
    </header>

    <p v-if="dbError" class="title-error" role="alert">{{ dbError }}</p>

    <div class="title-layout">
      <!-- Création du héros -->
      <RpgPanel variant="parchment" title="Nouveau héros" class="title-hero">
        <label class="rpg-field">
          <span class="rpg-label">Nom</span>
          <input v-model="heroName" class="rpg-input" type="text" maxlength="24" autocomplete="off" spellcheck="false" />
        </label>

        <div class="rpg-field" role="radiogroup" aria-label="Classe">
          <span class="rpg-label">Classe</span>
          <div class="title-classes">
            <button
              v-for="entry in classes"
              :key="entry.id"
              type="button"
              class="title-class"
              :class="{ 'is-active': classId === entry.id }"
              role="radio"
              :aria-checked="classId === entry.id"
              @click="classId = entry.id"
            >
              <span class="title-class__medal">
                <img :src="`${ICON}/class_${entry.id}.svg`" alt="" />
              </span>
              <span class="title-class__name">{{ entry.name }}</span>
            </button>
          </div>
        </div>

        <div class="rpg-field">
          <span class="rpg-label">Difficulté</span>
          <RpgSelect v-model="difficulty" :options="difficultyOptions" label="Difficulté" />
        </div>
      </RpgPanel>

      <!-- Aperçu & actions -->
      <RpgPanel class="title-side">
        <div class="title-stage">
          <div class="title-stage__arch" aria-hidden="true"></div>
          <div class="title-stage__sprite">
            <img :src="classSprite" alt="" :style="spriteStyle(classSprite, 4, 1)" />
          </div>
          <div class="title-stage__plinth" aria-hidden="true"></div>
        </div>

        <h2 class="rpg-heading title-side__class">{{ selectedClass.name }}</h2>
        <p class="title-side__fantasy">{{ selectedClass.fantasy }}</p>
        <p v-if="innate" class="title-side__innate">
          <img :src="`${ICON}/skills.png`" alt="" />
          <span><strong>{{ innate.name }}</strong> · {{ innate.description }}</span>
        </p>

        <div class="title-actions">
          <RpgButton variant="gold" size="lg" block :icon="`${ICON}/sword.png`" @click="request('start')">
            Jouer
          </RpgButton>
          <RpgButton block :icon="`${ICON}/ui/key.png`" :disabled="!hasSave" @click="emit('continue')">
            Continuer
          </RpgButton>
          <p v-if="saveTimestamp" class="title-actions__save">Sauvegarde du {{ saveLabel }}</p>
          <div class="title-actions__row">
            <RpgIconButton :icon="`${ICON}/ui/book_green.png`" label="Tutoriel" tip-side="top" @click="request('tutorial')" />
            <RpgIconButton :icon="`${ICON}/ui/book.png`" label="Légende du Voile" tip-side="top" @click="loreOpen = true" />
            <RpgIconButton
              :icon="`${ICON}/ui/scroll.png`"
              label="Chroniques des runs"
              tip-side="top"
              :badge="runHistory.length"
              @click="historyOpen = true"
            />
            <RpgIconButton
              :icon="`${ICON}/ui/skull_red.png`"
              label="Effacer la sauvegarde"
              tip-side="top"
              :disabled="!hasSave"
              @click="request('erase')"
            />
          </div>
        </div>
      </RpgPanel>
    </div>

    <!-- Légende -->
    <RpgModal :open="loreOpen" title="Légende du Voile" variant="parchment" width="620px" @close="loreOpen = false">
      <p class="title-lore">{{ lore }}</p>
    </RpgModal>

    <!-- Historique -->
    <RpgModal :open="historyOpen" title="Chroniques" width="520px" @close="historyOpen = false">
      <ul v-if="history.length" class="title-history">
        <li v-for="entry in history" :key="`${entry.createdAt}-${entry.result}`" class="title-history__row">
          <img class="title-history__icon" :src="entry.meta.icon" :alt="entry.meta.label" :title="entry.meta.label" />
          <span class="title-history__main">
            <strong>{{ classLabel(entry.classId) }}</strong>
            <small>{{ entry.createdAt }}</small>
          </span>
          <span class="rpg-chip">Niv. {{ entry.level }}</span>
          <span class="rpg-chip">{{ entry.difficultyLabel }}</span>
        </li>
      </ul>
      <p v-else class="title-history__empty">
        <img :src="`${ICON}/ui/candle.png`" alt="" />
        Aucune chronique pour l’instant.
      </p>
      <template #actions>
        <span v-if="exportMessage" class="title-history__msg" role="status">{{ exportMessage }}</span>
        <RpgButton size="sm" variant="slate" :icon="`${ICON}/ui/scroll.png`" @click="emit('export')">
          Copier l’export SQLite
        </RpgButton>
      </template>
    </RpgModal>

    <!-- Confirmation d'une action qui écrase la sauvegarde -->
    <RpgModal :open="pending != null" :title="CONFIRM[pending]?.title ?? ''" width="440px" @close="pending = null">
      <p class="title-confirm">
        <img :src="`${ICON}/ui/skull_red.png`" alt="" />
        <span>La sauvegarde en cours sera <strong>effacée</strong>. Cette action est irréversible.</span>
      </p>
      <template #actions>
        <RpgButton variant="slate" @click="pending = null">Annuler</RpgButton>
        <RpgButton variant="red" :icon="CONFIRM[pending]?.icon" @click="confirmPending">
          {{ CONFIRM[pending]?.action }}
        </RpgButton>
      </template>
    </RpgModal>
  </section>
</template>

<style scoped>
.title-screen {
  display: flex;
  flex-direction: column;
  justify-content: center;
  box-sizing: border-box;
  max-width: 1080px;
  min-height: calc(100dvh - 40px);
  margin: 0 auto;
  padding-bottom: 24px;
}

/* ── Logo ── */
.title-logo {
  position: relative;
  display: grid;
  justify-items: center;
  padding: clamp(8px, 3vh, 28px) 0 calc(var(--px) * 12);
  text-align: center;
}

.title-logo__name {
  margin: 0;
  max-width: 14ch;
  font-size: clamp(2.6rem, 8.5vw, 5.2rem);
  line-height: 0.95;
  color: var(--gold-hi);
  text-shadow:
    0 var(--px) 0 var(--gold-lo),
    0 calc(var(--px) * 2) 0 #3a1d08,
    0 0 32px rgba(255, 150, 50, 0.55);
  animation: rpg-torch-flicker 5s steps(6) infinite;
}

@media (min-width: 761px) {
  .title-logo__name {
    max-width: none;
  }
}

.title-logo__rule {
  width: min(460px, 80%);
  margin-bottom: 0;
}

/* halos de torche de part et d'autre du titre */
.title-logo__torch {
  position: absolute;
  top: 10%;
  width: 42vmin;
  height: 42vmin;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(255, 150, 60, 0.2), transparent 65%);
  pointer-events: none;
  animation: rpg-torch-flicker 2.6s steps(5) infinite;
}

.title-logo__torch--left {
  left: -18vmin;
}

.title-logo__torch--right {
  right: -18vmin;
  animation-delay: -1.1s;
}

.title-error {
  margin: 0 0 20px;
  padding: 8px 12px;
  background: #4a100c;
  box-shadow: 0 0 0 var(--px-ui) #f39a78;
  color: #ffe3c8;
}

/* ── Mise en page ── */
.title-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(280px, 0.9fr);
  gap: calc(var(--px) * 8);
  align-items: start;
}

.title-hero {
  display: grid;
  gap: calc(var(--px-ui) * 8);
}

/* ── Sélecteur de classe ── */
.title-classes {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(6.2rem, 1fr));
  gap: calc(var(--px-ui) * 4) calc(var(--px-ui) * 2);
}

.title-class.title-class {
  display: grid;
  justify-items: center;
  gap: calc(var(--px-ui) * 2);
  border: 0;
  border-radius: 0;
  padding: calc(var(--px-ui) * 2) 0;
  background: none;
  box-shadow: none;
  color: var(--ink-soft);
  font: 600 0.95rem/1 var(--font-ui);
  cursor: pointer;
}

.title-class.title-class:hover:enabled {
  filter: none;
}

.title-class__medal {
  display: grid;
  place-items: center;
  width: calc(var(--px-ui) * 28);
  height: calc(var(--px-ui) * 28);
  background: var(--img-medallion) center / 100% 100% no-repeat;
  transition:
    translate 120ms steps(3),
    filter 120ms steps(3);
}

.title-class__medal img {
  width: 50%;
  height: 50%;
  object-fit: contain;
  opacity: 0.7;
}

.title-class:hover .title-class__medal {
  translate: 0 calc(var(--px-ui) * -1);
  filter: brightness(1.2);
}

.title-class.is-active {
  color: var(--ink-accent);
  font-weight: 700;
}

.title-class.is-active .title-class__medal {
  background-image: var(--img-medallion-gold);
  translate: 0 calc(var(--px-ui) * -2);
  filter: drop-shadow(0 0 7px rgba(255, 170, 60, 0.9));
}

.title-class.is-active .title-class__medal img {
  opacity: 1;
}

/* ── Colonne d'aperçu ── */
.title-side {
  display: grid;
  justify-items: center;
  text-align: center;
}

.title-stage {
  position: relative;
  width: calc(var(--px) * 40);
  height: calc(var(--px) * 38);
  margin-top: calc(var(--px) * 2);
}

.title-stage__arch {
  position: absolute;
  inset: 0 0 calc(var(--px) * 4);
  border-radius: 50% 50% 0 0 / 38% 38% 0 0;
  background:
    radial-gradient(ellipse at 50% 78%, rgba(255, 160, 60, 0.5), transparent 62%),
    linear-gradient(#0e0805, #24150d);
  box-shadow:
    inset 0 0 0 var(--px) var(--wood-900),
    0 0 0 var(--px) var(--copper),
    0 0 0 calc(var(--px) * 2) var(--wood-900);
  animation: rpg-torch-flicker 3.2s steps(5) infinite;
}

.title-stage__sprite {
  position: absolute;
  left: 50%;
  bottom: calc(var(--px) * 6);
  width: calc(var(--px) * 26);
  height: calc(var(--px) * 26);
  translate: -50% 0;
  overflow: hidden;
}

.title-stage__sprite img {
  display: block;
  height: 100%;
  image-rendering: pixelated;
}

.title-stage__plinth {
  position: absolute;
  inset: auto calc(var(--px) * 3) 0;
  height: calc(var(--px) * 6);
  background: linear-gradient(
    var(--stone-300) 0 var(--px),
    var(--stone-500) var(--px) calc(var(--px) * 4),
    var(--stone-700) calc(var(--px) * 4)
  );
  box-shadow: 0 0 0 var(--px) var(--stone-900);
}

.title-side__class {
  margin-top: calc(var(--px) * 4);
  font-size: 2rem;
}

.title-side__fantasy {
  margin: 2px 0 0;
  color: var(--text-dim);
  font-style: italic;
}

.title-side__innate {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 10px 0 0;
  padding: 6px 10px;
  background: rgba(0, 0, 0, 0.28);
  box-shadow: inset 0 0 0 var(--px-ui) var(--wood-900);
  font-size: 0.95rem;
  line-height: 1.25;
  text-align: left;
}

.title-side__innate img {
  flex: none;
  width: 24px;
  height: 24px;
}

.title-side__innate strong {
  color: var(--gold-hi);
}

.title-actions {
  display: grid;
  gap: calc(var(--px-ui) * 4);
  width: 100%;
  margin-top: calc(var(--px) * 5);
}

.title-actions__save {
  margin: -4px 0 0;
  font-size: 0.86rem;
  color: var(--text-faint);
}

.title-actions__row {
  display: flex;
  justify-content: center;
  gap: calc(var(--px-ui) * 6);
  margin-top: calc(var(--px-ui) * 2);
}

/* ── Modales ── */
.title-lore {
  margin: 0;
  font-size: 1.1rem;
  line-height: 1.45;
}

.title-lore::first-letter {
  float: left;
  margin: 4px 8px 0 0;
  font: 400 3.4rem/0.8 var(--font-display);
  color: var(--ink-accent);
}

.title-history {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.title-history__row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 8px;
  background: rgba(0, 0, 0, 0.25);
  box-shadow: inset 0 0 0 var(--px-ui) var(--wood-900);
}

.title-history__icon {
  flex: none;
  width: 32px;
  height: 32px;
}

.title-history__main {
  flex: 1;
  min-width: 0;
  display: grid;
}

.title-history__main small {
  color: var(--text-faint);
}

.title-history__empty,
.title-confirm {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 0;
}

.title-history__empty img,
.title-confirm img {
  flex: none;
  width: 40px;
  height: 40px;
}

.title-history__msg {
  margin-right: auto;
  align-self: center;
  font-size: 0.9rem;
  color: var(--text-dim);
}

.title-confirm strong {
  color: #ff9a80;
}

/* ── Mobile ── */
@media (max-width: 760px) {
  /* « Nécromancien » doit tenir dans une colonne sur trois */
  .title-class.title-class {
    font-size: 0.86rem;
  }

  .title-layout {
    grid-template-columns: minmax(0, 1fr);
    gap: calc(var(--px) * 14);
  }

  .title-logo {
    padding-bottom: calc(var(--px) * 8);
  }

  .title-logo__name {
    max-width: 11ch;
  }
}
</style>
