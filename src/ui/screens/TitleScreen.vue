<script setup>
/**
 * Écran-titre : création du héros, campagnes enregistrées (reprise, export, import), tutoriel.
 * Purement présentatif — toute la logique de partie reste dans App.vue,
 * qui reçoit les intentions via les événements émis.
 */
import { computed, ref, watch } from 'vue'
import { CampaignCard, RpgButton, RpgIconButton, RpgModal, RpgPanel, RpgSelect } from '../components'
import { trimmedIcon } from '../icons/trimIcon'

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
  /**
   * Campagnes enregistrées sur l'appareil, la dernière jouée en premier :
   * { id, title, players, difficultyLabel, where, playTime, savedAt, isTutorial, ended }.
   */
  campaigns: { type: Array, default: () => [] },
  maxCampaigns: { type: Number, default: 6 },
  /** Vrai quand tous les emplacements sont pris : « Jouer » ouvre alors la liste des campagnes. */
  slotsFull: { type: Boolean, default: false },
  /**
   * Export ou import en cours : { message, error, exportText, preview }.
   * `preview` décrit la campagne lue dans un fichier, avant confirmation :
   * { campaign, exportedAt, replaces: null | { campaign, localIsAhead } }.
   */
  transfer: { type: Object, default: () => ({}) },
  /** Faux là où télécharger un fichier n'est pas possible (application Android) : il reste le code à copier. */
  canDownload: { type: Boolean, default: true },
  runHistory: { type: Array, default: () => [] },
  dbError: { type: String, default: '' },
  exportMessage: { type: String, default: '' },
})
const emit = defineEmits([
  'start',
  'continue',
  'tutorial',
  'export',
  'delete-campaign',
  'export-open',
  'export-copy',
  'export-file',
  'import-read',
  'import-confirm',
  'import-cancel',
])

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
    // une campagne à plusieurs se raconte avec tous ses personnages
    who: entry.party?.length > 1 ? entry.party.map((member) => props.classLabel(member.classId)).join(', ') : props.classLabel(entry.classId),
  })),
)

/** Icône recadrée sur son dessin : lisible même petite, dans un bouton. */
const icon = (name) => trimmedIcon(`${ICON}/${name}`)

function dateLabel(iso) {
  const date = new Date(iso)
  if (!iso || Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })
}

const loreOpen = ref(false)
const historyOpen = ref(false)

/* ── Campagnes enregistrées ── */
const latest = computed(() => props.campaigns[0] ?? null)
const usedSlots = computed(() => props.campaigns.filter((entry) => !entry.isTutorial).length)

const campaignsOpen = ref(false)
/** Ce que montre la fenêtre des campagnes : 'list' | 'delete' | 'export' | 'import' */
const view = ref('list')
/** La campagne visée par l'effacement ou l'export. */
const selected = ref(null)
/** Vrai quand la fenêtre s'est ouverte parce qu'il n'y a plus d'emplacement libre. */
const fullNotice = ref(false)
const importText = ref('')
const fileError = ref('')
const fileInput = ref(null)

const VIEW_TITLE = {
  list: 'Campagnes',
  delete: 'Effacer',
  export: 'Exporter',
  import: 'Importer',
}
const preview = computed(() => props.transfer.preview ?? null)

function requestStart() {
  if (props.slotsFull) openCampaigns(true)
  else emit('start')
}

function openCampaigns(full = false) {
  emit('import-cancel')
  view.value = 'list'
  selected.value = null
  fullNotice.value = full
  campaignsOpen.value = true
}

function backToList() {
  // efface l'export préparé, l'aperçu d'import et leurs messages
  emit('import-cancel')
  view.value = 'list'
  selected.value = null
}

function closeCampaigns() {
  backToList()
  campaignsOpen.value = false
}

function resume(campaign) {
  campaignsOpen.value = false
  emit('continue', campaign.id)
}

function askDelete(campaign) {
  selected.value = campaign
  view.value = 'delete'
}

function confirmDelete() {
  emit('delete-campaign', selected.value.id)
  backToList()
}

function openExport(campaign) {
  selected.value = campaign
  view.value = 'export'
  emit('export-open', campaign.id)
}

function openImport() {
  emit('import-cancel')
  importText.value = ''
  fileError.value = ''
  view.value = 'import'
}

async function onFilePicked(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  fileError.value = ''
  if (file.size > 8 * 1024 * 1024) {
    fileError.value = 'Ce fichier est trop gros pour être une campagne.'
    return
  }
  try {
    emit('import-read', await file.text())
  } catch {
    fileError.value = 'Impossible de lire ce fichier.'
  }
}

// l'import confirmé (ou annulé) fait disparaître l'aperçu : retour à la liste
watch(preview, (now, before) => {
  if (before && !now && view.value === 'import') {
    importText.value = ''
    view.value = 'list'
  }
})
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
          <RpgButton variant="gold" size="lg" block :icon="`${ICON}/sword.png`" @click="requestStart">
            Jouer
          </RpgButton>
          <RpgButton block :icon="`${ICON}/ui/key.png`" :disabled="!latest" @click="emit('continue')">
            Continuer
          </RpgButton>
          <p v-if="latest" class="title-actions__save">{{ latest.title }} · {{ dateLabel(latest.savedAt) }}</p>
          <RpgButton block variant="slate" :icon="icon('firecamp.png')" class="title-actions__campaigns" @click="openCampaigns()">
            Campagnes
            <span class="title-actions__count">{{ usedSlots }} / {{ maxCampaigns }}</span>
          </RpgButton>
          <div class="title-actions__row">
            <RpgIconButton :icon="`${ICON}/ui/book_green.png`" label="Tutoriel" tip-side="top" @click="emit('tutorial')" />
            <RpgIconButton :icon="`${ICON}/ui/book.png`" label="Légende du Voile" tip-side="top" @click="loreOpen = true" />
            <RpgIconButton
              :icon="`${ICON}/ui/scroll.png`"
              label="Chroniques des runs"
              tip-side="top"
              :badge="runHistory.length"
              @click="historyOpen = true"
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
            <strong>{{ entry.who }}</strong>
            <small>{{ dateLabel(entry.createdAt) || entry.createdAt }}</small>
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

    <!-- Campagnes enregistrées : reprise, export, import, effacement -->
    <RpgModal :open="campaignsOpen" :title="VIEW_TITLE[view]" width="820px" @close="closeCampaigns">
      <div class="title-camps" :data-view="view">
        <template v-if="view === 'list'">
          <p v-if="fullNotice" class="title-camps__note title-camps__note--warn" role="alert">
            <img :src="`${ICON}/ui/skull_red.png`" alt="" />
            <span>Les {{ maxCampaigns }} emplacements sont pris. Efface une campagne (exporte-la d’abord pour la garder) avant d’en commencer une nouvelle.</span>
          </p>
          <ul v-if="campaigns.length" class="title-camps__list">
            <li v-for="campaign in campaigns" :key="campaign.id">
              <CampaignCard :campaign="campaign" :date-label="`Jouée le ${dateLabel(campaign.savedAt)}`">
                <RpgButton size="sm" variant="gold" :icon="icon('ui/key.png')" @click="resume(campaign)">Reprendre</RpgButton>
                <RpgButton v-if="!campaign.isTutorial" size="sm" variant="slate" :icon="icon('ui/scroll.png')" @click="openExport(campaign)">
                  Exporter
                </RpgButton>
                <RpgButton size="sm" variant="red" :icon="icon('ui/skull_red.png')" @click="askDelete(campaign)">Effacer</RpgButton>
              </CampaignCard>
            </li>
          </ul>
          <p v-else class="title-history__empty">
            <img :src="`${ICON}/ui/candle.png`" alt="" />
            Aucune campagne enregistrée sur cet appareil.
          </p>
          <p v-if="transfer.message" class="title-camps__status" role="status">{{ transfer.message }}</p>
        </template>

        <template v-else-if="view === 'delete' && selected">
          <CampaignCard :campaign="selected" :date-label="`Jouée le ${dateLabel(selected.savedAt)}`" />
          <p class="title-camps__note title-camps__note--warn">
            <img :src="`${ICON}/ui/skull_red.png`" alt="" />
            <span>Cette campagne sera <strong>effacée</strong> de cet appareil. C’est irréversible : exporte-la d’abord si tu veux la garder.</span>
          </p>
        </template>

        <template v-else-if="view === 'export' && selected">
          <CampaignCard :campaign="selected" :date-label="`Jouée le ${dateLabel(selected.savedAt)}`" />
          <p class="title-camps__note">
            <img :src="`${ICON}/ui/scroll.png`" alt="" />
            <span>
              Donne {{ canDownload ? 'ce fichier ou ce code' : 'ce code' }} à la personne qui continuera la campagne sur un autre appareil.
              Elle l’ajoute depuis «&nbsp;Campagnes&nbsp;», puis «&nbsp;Importer&nbsp;».
            </span>
          </p>
          <label class="rpg-field">
            <span class="rpg-label">Code de la campagne</span>
            <textarea class="rpg-input title-camps__code" readonly rows="4" :value="transfer.exportText" @focus="$event.target.select()"></textarea>
          </label>
          <p v-if="transfer.message" class="title-camps__status" role="status">{{ transfer.message }}</p>
          <p v-if="transfer.error" class="title-camps__status title-camps__status--bad" role="alert">{{ transfer.error }}</p>
        </template>

        <template v-else-if="view === 'import'">
          <template v-if="preview">
            <div class="rpg-field">
              <span class="rpg-label">Dans le fichier</span>
              <CampaignCard :campaign="preview.campaign" :date-label="preview.exportedAt ? `Exportée le ${dateLabel(preview.exportedAt)}` : ''" />
            </div>
            <template v-if="preview.replaces">
              <p class="title-camps__note" :class="{ 'title-camps__note--warn': preview.replaces.localIsAhead }">
                <img :src="`${ICON}/ui/${preview.replaces.localIsAhead ? 'skull_red' : 'scroll'}.png`" alt="" />
                <span v-if="preview.replaces.localIsAhead">
                  Cette campagne existe déjà ici, et <strong>ta version est plus avancée</strong> que celle du fichier.
                  L’importer la remplacera : tu perdras ce que tu as joué depuis.
                </span>
                <span v-else>Cette campagne existe déjà sur cet appareil. Celle du fichier la remplacera.</span>
              </p>
              <div class="rpg-field">
                <span class="rpg-label">Sur cet appareil</span>
                <CampaignCard :campaign="preview.replaces.campaign" :date-label="`Jouée le ${dateLabel(preview.replaces.campaign.savedAt)}`" />
              </div>
            </template>
            <p v-else class="title-camps__note">
              <img :src="`${ICON}/ui/scroll.png`" alt="" />
              <span>Elle sera ajoutée à tes campagnes. Rien d’autre n’est modifié.</span>
            </p>
          </template>
          <template v-else>
            <p class="title-camps__note">
              <img :src="`${ICON}/ui/scroll.png`" alt="" />
              <span>Choisis le fichier de campagne qu’on t’a donné, ou colle son code ci-dessous.</span>
            </p>
            <input ref="fileInput" class="title-camps__file" type="file" accept=".txt,.json,text/plain,application/json" @change="onFilePicked" />
            <RpgButton block variant="slate" :icon="icon('ui/book.png')" @click="fileInput?.click()">Choisir un fichier</RpgButton>
            <label class="rpg-field">
              <span class="rpg-label">Ou coller le code</span>
              <textarea v-model="importText" class="rpg-input title-camps__code" rows="4" placeholder="CVB1:…" spellcheck="false" autocomplete="off"></textarea>
            </label>
          </template>
          <p v-if="fileError || transfer.error" class="title-camps__status title-camps__status--bad" role="alert">{{ fileError || transfer.error }}</p>
        </template>
      </div>

      <template #actions>
        <template v-if="view === 'list'">
          <span class="title-camps__count">{{ usedSlots }} / {{ maxCampaigns }} emplacements</span>
          <RpgButton variant="slate" :icon="icon('ui/book.png')" @click="openImport">Importer une campagne</RpgButton>
        </template>
        <template v-else-if="view === 'delete'">
          <RpgButton variant="slate" @click="backToList">Annuler</RpgButton>
          <RpgButton variant="red" :icon="icon('ui/skull_red.png')" @click="confirmDelete">Effacer</RpgButton>
        </template>
        <template v-else-if="view === 'export'">
          <RpgButton variant="slate" @click="backToList">Retour</RpgButton>
          <RpgButton :variant="canDownload ? 'slate' : 'gold'" :icon="icon('ui/scroll.png')" :disabled="!transfer.exportText" @click="emit('export-copy')">
            Copier le code
          </RpgButton>
          <RpgButton v-if="canDownload" variant="gold" :icon="icon('ui/book.png')" :disabled="!transfer.exportText" @click="emit('export-file')">
            Télécharger le fichier
          </RpgButton>
        </template>
        <template v-else-if="preview">
          <RpgButton variant="slate" @click="backToList">Annuler</RpgButton>
          <RpgButton :variant="preview.replaces?.localIsAhead ? 'red' : 'gold'" :icon="icon('ui/key.png')" @click="emit('import-confirm')">
            {{ preview.replaces ? 'Remplacer' : 'Importer' }}
          </RpgButton>
        </template>
        <template v-else>
          <RpgButton variant="slate" @click="backToList">Retour</RpgButton>
          <RpgButton variant="gold" :icon="icon('ui/key.png')" :disabled="!importText.trim()" @click="emit('import-read', importText)">
            Lire le code
          </RpgButton>
        </template>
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
  color: var(--text-dim);
  overflow-wrap: anywhere;
}

.title-actions__count {
  margin-left: auto;
  font: 600 0.86rem/1 var(--font-ui);
  opacity: 0.85;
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

.title-history__empty {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 0;
}

.title-history__empty img {
  flex: none;
  width: 40px;
  height: 40px;
}

/* ── Fenêtre des campagnes ── */
.title-camps {
  display: grid;
  gap: calc(var(--px-ui) * 6);
}

.title-camps__list {
  display: grid;
  gap: calc(var(--px-ui) * 4);
  margin: 0;
  padding: 0;
  list-style: none;
}

.title-camps__note {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  margin: 0;
  line-height: 1.4;
}

.title-camps__note img {
  flex: none;
  width: 36px;
  height: 36px;
}

.title-camps__note--warn {
  padding: 8px 10px;
  background: rgba(74, 16, 12, 0.6);
  box-shadow: inset 0 0 0 var(--px-ui) #a8472f;
}

.title-camps__note--warn strong {
  color: #ffb39c;
}

/* sur le bois sombre de la fenêtre, l'étiquette de champ s'éclaircit */
.title-camps .rpg-label {
  color: var(--text-dim);
}

.title-camps__code.title-camps__code {
  min-height: 6.5rem;
  resize: vertical;
  font: 500 0.86rem/1.35 ui-monospace, 'Cascadia Mono', Consolas, monospace;
  word-break: break-all;
}

.title-camps__file {
  display: none;
}

.title-camps__status {
  margin: 0;
  color: #b9e6a0;
}

.title-camps__status--bad {
  color: #ffb39c;
}

.title-camps__count {
  margin-right: auto;
  align-self: center;
  color: var(--text-dim);
  font-size: 0.9rem;
}

.title-history__msg {
  margin-right: auto;
  align-self: center;
  font-size: 0.9rem;
  color: var(--text-dim);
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
