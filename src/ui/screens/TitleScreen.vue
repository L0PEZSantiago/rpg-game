<script setup>
/**
 * Écran-titre : création du héros, campagnes enregistrées (reprise, export, import), tutoriel.
 * Purement présentatif — toute la logique de partie reste dans App.vue,
 * qui reçoit les intentions via les événements émis.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { CampaignCard, RpgButton, RpgIconButton, RpgModal, RpgPanel, RpgSelect } from '../components'
import { trimmedIcon } from '../icons/trimIcon'
import { MENU_ICONS } from '../icons/generated-icons'
import { passiveIcon } from '../icons/glyphs'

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
  /** (source, { fill }) => style CSS cadrant le héros sur sa zone dessinée, pieds en bas du cadre. */
  spriteFit: { type: Function, default: null },
  /** (classId) => [{ id, label, icon }] : les types d'armes que manie la classe. */
  classWeapons: { type: Function, default: null },
  /** Le sort de terrain de chaque classe : { [classId]: { name, icon, summary } }. */
  fieldSkills: { type: Object, default: () => ({}) },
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
  'coop',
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
const arms = computed(() => props.classWeapons?.(selectedClass.value?.id) ?? [])
const field = computed(() => props.fieldSkills?.[selectedClass.value?.id] ?? null)
/**
 * Ce que la classe a en propre : son passif inné et son sort de terrain. Sur un écran haut, les deux se
 * lisent l'un sous l'autre ; sur un écran bas, un seul à la fois — on passe de l'un à l'autre par leurs icônes.
 */
const trait = ref('field')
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

/*
 * L'écran-titre tient en un seul bloc sur toutes les tailles d'écran : le héros dans son arche en haut,
 * les classes qui glissent (flèches, médaillons, doigt, souris, touches ← →), puis le nom, la
 * difficulté et les actions. Les styles « compact » sont donc ceux de tout le monde.
 */

/* ── Choix de la classe : médaillons, flèches, glissement du doigt ── */
const classIndex = computed(() => Math.max(0, props.classes.findIndex((entry) => entry.id === classId.value)))
/** Côté par lequel le personnage entre en scène : celui vers lequel on a avancé. */
const slideFrom = ref('next')
const stripRef = ref(null)

function pickClass(id) {
  const target = props.classes.findIndex((entry) => entry.id === id)
  if (target < 0 || target === classIndex.value) return
  slideFrom.value = target > classIndex.value ? 'next' : 'prev'
  classId.value = id
}

function stepClass(step) {
  const count = props.classes.length
  if (count < 2) return
  slideFrom.value = step > 0 ? 'next' : 'prev'
  classId.value = props.classes[(classIndex.value + step + count) % count].id
}

let swipe = null

function onSwipeStart(event) {
  // les flèches gardent leur clic ; la souris ne glisse qu'au bouton principal
  if (event.button > 0 || event.target.closest?.('button')) return
  swipe = { id: event.pointerId, x: event.clientX, y: event.clientY }
  // à la souris, le geste peut finir hors de la scène : elle garde le pointeur jusqu'au relâchement
  event.currentTarget.setPointerCapture?.(event.pointerId)
}

function onSwipeEnd(event) {
  if (!swipe || swipe.id !== event.pointerId) return
  const dx = event.clientX - swipe.x
  const dy = event.clientY - swipe.y
  swipe = null
  if (Math.abs(dx) >= 32 && Math.abs(dx) > Math.abs(dy) * 1.5) stepClass(dx < 0 ? 1 : -1)
}

function onSwipeCancel() {
  swipe = null
}

/** Actions secondaires, en médaillons ; chacune porte son nom dessous (pas d'infobulle au doigt). */
const moreActions = computed(() => [
  { id: 'campaigns', icon: MENU_ICONS.campaigns, label: 'Campagnes', short: 'Campagnes', badge: usedSlots.value, run: () => openCampaigns() },
  { id: 'coop', icon: MENU_ICONS.party, label: 'Jouer à plusieurs', short: 'Coop', badge: 0, run: () => emit('coop') },
  { id: 'tutorial', icon: MENU_ICONS.tutorial, label: 'Tutoriel', short: 'Tutoriel', badge: 0, run: () => emit('tutorial') },
  { id: 'lore', icon: MENU_ICONS.lore, label: 'Légende du Voile', short: 'Légende', badge: 0, run: () => (loreOpen.value = true) },
  {
    id: 'history',
    icon: MENU_ICONS.chronicles,
    label: 'Chroniques des runs',
    short: 'Chroniques',
    badge: props.runHistory.length,
    run: () => (historyOpen.value = true),
  },
])

/** Garde le médaillon de la classe choisie au milieu de la rangée quand elle déborde. */
function revealActiveClass(smooth = true) {
  const strip = stripRef.value
  const active = strip?.querySelector('.is-active')
  if (!active || strip.scrollWidth <= strip.clientWidth) return
  const stripBox = strip.getBoundingClientRect()
  const box = active.getBoundingClientRect()
  const left = strip.scrollLeft + box.left - stripBox.left - (stripBox.width - box.width) / 2
  strip.scrollTo({ left, behavior: smooth ? 'smooth' : 'auto' })
}

watch(classId, () => nextTick(() => revealActiveClass()))

/** Flèches du clavier sur la scène ou sur les médaillons : classe précédente, classe suivante. */
function onClassKey(event) {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
  event.preventDefault()
  stepClass(event.key === 'ArrowRight' ? 1 : -1)
  // le focus suit le médaillon de la classe choisie
  nextTick(() => stripRef.value?.querySelector('.is-active')?.focus({ preventScroll: true }))
}

// la fenêtre change de taille : le médaillon choisi revient au milieu de la rangée
const onResize = () => revealActiveClass(false)
onMounted(() => {
  window.addEventListener('resize', onResize)
  revealActiveClass(false)
})
onBeforeUnmount(() => window.removeEventListener('resize', onResize))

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
  <section class="title-screen title-screen--compact">
    <header class="title-logo">
      <span class="title-logo__torch title-logo__torch--left" aria-hidden="true"></span>
      <h1 class="title-logo__name">{{ title }}</h1>
      <span class="title-logo__torch title-logo__torch--right" aria-hidden="true"></span>
      <div class="rpg-divider title-logo__rule"></div>
    </header>

    <p v-if="dbError" class="title-error" role="alert">{{ dbError }}</p>

    <!--
      Un seul bloc : les deux groupes ci-dessous ne sont que des enveloppes, leurs éléments se
      rangent sur la grille du bloc.
    -->
    <RpgPanel class="title-layout">
      <!-- Création du héros -->
      <div class="title-hero">
        <label class="rpg-field title-name">
          <span class="rpg-label">Nom</span>
          <input v-model="heroName" class="rpg-input" type="text" maxlength="24" placeholder="Nom du héros" autocomplete="off" spellcheck="false" />
        </label>

        <div class="rpg-field title-pick" role="radiogroup" aria-label="Classe" @keydown="onClassKey">
          <span class="rpg-label">Classe</span>
          <div ref="stripRef" class="title-classes">
            <button
              v-for="entry in classes"
              :key="entry.id"
              type="button"
              class="title-class"
              :class="{ 'is-active': classId === entry.id }"
              role="radio"
              :aria-checked="classId === entry.id"
              @click="pickClass(entry.id)"
            >
              <span class="title-class__medal">
                <img :src="`${ICON}/class_${entry.id}.svg`" alt="" />
              </span>
              <span class="title-class__name">{{ entry.name }}</span>
            </button>
          </div>
        </div>

        <div class="rpg-field title-diff">
          <span class="rpg-label">Difficulté</span>
          <RpgSelect v-model="difficulty" :options="difficultyOptions" label="Difficulté" />
        </div>
      </div>

      <!-- Aperçu & actions -->
      <div class="title-side">
        <div class="title-show" @pointerdown="onSwipeStart" @pointerup="onSwipeEnd" @pointercancel="onSwipeCancel" @dragstart.prevent>
          <button type="button" class="rpg-ibtn title-nav title-nav--prev" aria-label="Classe précédente" @click="stepClass(-1)">
            <span class="title-nav__arrow" aria-hidden="true"></span>
          </button>
          <div class="title-stage">
            <div class="title-stage__arch" aria-hidden="true"></div>
            <div :key="classId" class="title-stage__actor" :class="`title-stage__actor--${slideFrom}`">
              <div class="title-stage__sprite" :style="spriteFit?.(classSprite, { fill: 0.92 })">
                <img :src="classSprite" alt="" :style="spriteStyle(classSprite, 4, 1)" />
              </div>
            </div>
            <div class="title-stage__plinth" aria-hidden="true"></div>
          </div>
          <button type="button" class="rpg-ibtn title-nav title-nav--next" aria-label="Classe suivante" @click="stepClass(1)">
            <span class="title-nav__arrow" aria-hidden="true"></span>
          </button>
        </div>

        <h2 class="rpg-heading title-side__class">
          <span>{{ selectedClass.name }}</span>
          <span v-if="arms.length" class="title-side__arms">
            <span class="title-sr">, manie :</span>
            <template v-for="arm in arms" :key="arm.id">
              <img v-tip="`Manie : ${arm.label}`" :src="arm.icon" alt="" />
              <span class="title-sr">{{ arm.label }}</span>
            </template>
          </span>
        </h2>
        <p class="title-side__fantasy">{{ selectedClass.fantasy }}</p>
        <div
          v-if="innate || field"
          class="title-traits"
          :class="`is-${field && (trait === 'field' || !innate) ? 'field' : 'innate'}`"
          @click="trait = trait === 'field' ? 'innate' : 'field'"
        >
          <template v-if="innate">
            <button
              type="button"
              class="title-trait__tab title-trait__tab--innate"
              :aria-pressed="trait === 'innate'"
              aria-label="Passif inné de la classe"
              @click.stop="trait = 'innate'"
            >
              <img :src="passiveIcon(innate)" alt="" />
            </button>
            <p class="title-trait__text title-trait__text--innate"><strong>{{ innate.name }}</strong> · {{ innate.description }}</p>
          </template>
          <template v-if="field">
            <button
              type="button"
              class="title-trait__tab title-trait__tab--field"
              :aria-pressed="trait === 'field'"
              aria-label="Sort de terrain de la classe"
              @click.stop="trait = 'field'"
            >
              <img :src="field.icon" alt="" />
            </button>
            <p class="title-trait__text title-trait__text--field"><strong>{{ field.name }}</strong> <i>(sort de terrain)</i> · {{ field.summary }}</p>
          </template>
        </div>

        <div class="title-actions" :class="{ 'has-save': latest }">
          <RpgButton variant="gold" size="lg" block :icon="MENU_ICONS.play" class="title-actions__play" @click="requestStart">
            Jouer
          </RpgButton>
          <RpgButton block :icon="MENU_ICONS.continue" :disabled="!latest" class="title-actions__resume" @click="emit('continue')">
            Continuer
          </RpgButton>
          <p v-if="latest" class="title-actions__save">{{ latest.title }} · {{ dateLabel(latest.savedAt) }}</p>
          <div class="title-actions__row">
            <!-- le nom, sous le médaillon, se touche lui aussi -->
            <span v-for="action in moreActions" :key="action.id" class="title-more" @click="action.run">
              <RpgIconButton :icon="action.icon" :label="action.label" tip-side="top" :badge="action.badge" />
              <span class="title-more__name" aria-hidden="true">{{ action.short }}</span>
            </span>
          </div>
        </div>
      </div>
    </RpgPanel>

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

.title-show {
  display: flex;
  justify-content: center;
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

/* le héros : un carré posé sur le socle, où la planche de sprites est cadrée sur son dessin */
.title-stage__actor {
  position: absolute;
  left: 50%;
  bottom: calc(var(--px) * 4.6);
  width: calc(var(--px) * 26);
  height: calc(var(--px) * 26);
  translate: -50% 0;
}

.title-stage__sprite {
  width: 100%;
  height: 100%;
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
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  margin-top: calc(var(--px) * 4);
  font-size: 2rem;
}

/* Les armes que manie la classe, en petites icônes à côté de son nom */
.title-side__arms {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 6px;
  background: rgba(0, 0, 0, 0.3);
  box-shadow: inset 0 0 0 var(--px-ui) var(--wood-900);
}

.title-side__arms img {
  display: block;
  width: 0.8em;
  height: 0.8em;
  image-rendering: pixelated;
}

.title-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.title-side__fantasy {
  margin: 2px 0 0;
  color: var(--text-dim);
  font-style: italic;
}

/* Ce que la classe a en propre : passif inné et sort de terrain, chacun avec son icône */
.title-traits {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: start;
  gap: 6px 8px;
  margin: 10px 0 0;
  padding: 6px 10px;
  background: rgba(0, 0, 0, 0.28);
  box-shadow: inset 0 0 0 var(--px-ui) var(--wood-900);
  font-size: 0.95rem;
  line-height: 1.25;
  text-align: left;
}

.title-traits .title-trait__tab {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  margin: 0;
  border: 0;
  padding: 0;
  background: none;
  box-shadow: none;
  transform: none;
  /* (écran haut : les deux textes sont là, l'icône n'est qu'une icône) */
  pointer-events: none;
}

.title-trait__tab img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  image-rendering: pixelated;
}

.title-trait__tab--field img {
  filter: drop-shadow(0 0 3px rgba(140, 222, 255, 0.85));
}

.title-trait__text {
  margin: 0;
}

.title-trait__text strong {
  color: var(--gold-hi);
}

.title-trait__text--field strong,
.title-trait__text i {
  color: #9fd6ff;
}

.title-trait__text i {
  font-style: normal;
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

.title-more {
  display: contents;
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

/* ───────── Écran compact (téléphone) : un seul bloc, tout visible sans défiler ─────────
   Le bloc prend la hauteur de l'écran ; la scène du personnage, en haut, absorbe ce qu'il
   reste une fois le reste posé. Sur un écran trop petit (clavier ouvert), la page défile. */
.title-screen--compact {
  justify-content: center;
  min-height: calc(100vh - 20px);
  min-height: calc(100dvh - 20px);
  padding-bottom: 0;
}

.title-screen--compact .title-logo {
  flex: none;
  padding: 2px 0 8px;
}

.title-screen--compact .title-logo__name {
  max-width: none;
  /* Cinzel est large : le titre tient sur une ligne sans toucher les bords d'un petit téléphone */
  font-size: clamp(1.05rem, 5.6vw, 2.1rem);
  line-height: 1;
  white-space: nowrap;
}

.title-screen--compact .title-logo__rule {
  display: none;
}

.title-screen--compact .title-error {
  flex: none;
  margin: 0 0 8px;
  padding: 4px 8px;
  font-size: 0.9rem;
  line-height: 1.25;
}

.title-screen--compact .title-layout {
  --px: 2px;
  flex: 1 1 auto;
  display: grid;
  grid-template-columns: minmax(0, 0.85fr) minmax(0, 1fr);
  grid-template-rows: minmax(76px, 1fr) repeat(6, auto);
  grid-template-areas:
    'show show'
    'class class'
    'fantasy fantasy'
    'pick pick'
    'innate innate'
    'name diff'
    'actions actions';
  gap: 6px 8px;
  align-items: start;
  width: 100%;
  max-width: 520px;
  max-height: 760px;
  margin: 0 auto;
  text-align: center;
}

/* les deux groupes ne sont plus que des enveloppes : leurs éléments se rangent sur la grille */
.title-screen--compact .title-hero,
.title-screen--compact .title-side {
  display: contents;
}

/* Scène : flèches aux bords, personnage au milieu, à la taille que la hauteur permet */
.title-screen--compact .title-show {
  grid-area: show;
  position: relative;
  align-self: stretch;
  align-items: center;
  justify-content: space-between;
  min-height: 0;
  touch-action: pan-y;
  user-select: none;
}

.title-screen--compact .title-stage {
  position: absolute;
  inset: 0 auto 0 50%;
  width: auto;
  height: auto;
  max-height: 210px;
  aspect-ratio: 40 / 38;
  margin: auto 0;
  translate: -50% 0;
}

.title-screen--compact .title-stage__arch {
  inset: 0 0 10.5%;
}

.title-screen--compact .title-stage__actor {
  bottom: 12.2%;
  width: auto;
  height: 68.4%;
  aspect-ratio: 1;
  animation: title-slide-next 200ms steps(5) both;
}

.title-screen--compact .title-stage__actor--prev {
  animation-name: title-slide-prev;
}

@keyframes title-slide-next {
  from {
    opacity: 0;
    translate: -10% 0;
  }
}

@keyframes title-slide-prev {
  from {
    opacity: 0;
    translate: -90% 0;
  }
}

.title-screen--compact .title-stage__plinth {
  inset: auto 7.5% 0;
  height: 15.8%;
  background: linear-gradient(var(--stone-300) 0 14%, var(--stone-500) 14% 66%, var(--stone-700) 66%);
}

.title-nav.title-nav {
  --size: 44px;
  z-index: 1;
}

.title-nav__arrow {
  width: 18px;
  height: 12px;
  background: var(--img-chevron) center / 100% 100% no-repeat;
  rotate: 90deg;
}

.title-nav--next .title-nav__arrow {
  rotate: -90deg;
}

.title-screen--compact .title-side__class {
  grid-area: class;
  justify-self: center;
  margin: 0;
  font-size: 1.65rem;
  line-height: 1;
}

.title-screen--compact .title-side__fantasy {
  grid-area: fantasy;
  justify-self: center;
  margin: -2px 0 0;
  font-size: 0.95rem;
  line-height: 1.2;
}

/* Classes : une rangée de médaillons qui glisse, la classe choisie ramenée au milieu */
.title-screen--compact .title-pick {
  grid-area: pick;
  min-width: 0;
}

.title-screen--compact .title-pick > .rpg-label,
.title-screen--compact .title-class__name {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.title-screen--compact .title-name,
.title-screen--compact .title-diff {
  position: relative;
}

.title-screen--compact .title-classes {
  display: flex;
  gap: 4px;
  padding: 6px 10px 4px;
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scroll-snap-type: x proximity;
  scrollbar-width: none;
  mask-image: linear-gradient(90deg, transparent, #000 14px, #000 calc(100% - 14px), transparent);
}

.title-screen--compact .title-classes::-webkit-scrollbar {
  display: none;
}

.title-screen--compact .title-class.title-class {
  position: relative;
  flex: none;
  padding: 0;
  scroll-snap-align: center;
}

.title-screen--compact .title-class:first-child {
  margin-left: auto;
}

.title-screen--compact .title-class:last-child {
  margin-right: auto;
}

.title-screen--compact .title-class__medal {
  width: 44px;
  height: 44px;
}

.title-screen--compact .title-class.is-active .title-class__medal {
  filter: drop-shadow(0 0 4px rgba(255, 170, 60, 0.9));
}

.title-screen--compact .title-traits {
  grid-area: innate;
  justify-self: stretch;
  gap: 4px 8px;
  margin: 0;
  padding: 4px 8px;
  font-size: 0.9rem;
  line-height: 1.2;
}

.title-screen--compact .title-traits .title-trait__tab {
  width: 22px;
  height: 22px;
}

/*
 * Écran bas : un seul des deux textes à la fois, pour que tout tienne sans défiler. Les deux icônes
 * s'empilent à gauche et servent d'onglets ; le sort de terrain est montré d'abord.
 */
@media (max-height: 739px) {
  /* (toute la plaque se touche, pas seulement les icônes : on passe de l'un à l'autre) */
  .title-screen--compact .title-traits {
    grid-template-rows: auto auto;
    align-items: center;
    cursor: pointer;
  }

  .title-screen--compact .title-traits .title-trait__tab {
    grid-column: 1;
    opacity: 0.5;
    cursor: pointer;
    pointer-events: auto;
  }

  .title-screen--compact .title-traits .title-trait__tab--innate {
    grid-row: 1;
  }

  .title-screen--compact .title-traits .title-trait__tab--field {
    grid-row: 2;
  }

  .title-screen--compact .title-traits.is-innate .title-trait__tab--innate,
  .title-screen--compact .title-traits.is-field .title-trait__tab--field {
    opacity: 1;
    box-shadow: 0 0 0 var(--px-ui) var(--gold-hi);
  }

  .title-screen--compact .title-trait__text {
    display: none;
    grid-column: 2;
    grid-row: 1 / span 2;
  }

  .title-screen--compact .title-traits.is-innate .title-trait__text--innate,
  .title-screen--compact .title-traits.is-field .title-trait__text--field {
    display: block;
  }
}

/* Nom et difficulté côte à côte, sur le bois sombre du bloc */
.title-screen--compact .title-name {
  grid-area: name;
}

.title-screen--compact .title-diff {
  grid-area: diff;
}

.title-screen--compact .title-name,
.title-screen--compact .title-diff {
  min-width: 0;
  text-align: left;
}

.title-screen--compact .title-name > .rpg-label,
.title-screen--compact .title-diff > .rpg-label {
  color: var(--text-dim);
  font-size: 0.78rem;
}

/* Actions : « Jouer », « Continuer », puis une rangée de médaillons qui portent leur nom */
.title-screen--compact .title-actions {
  grid-area: actions;
  gap: 6px;
  margin-top: 2px;
}

.title-screen--compact .title-actions__play {
  --s: var(--px-ui);
}

.title-screen--compact .title-actions__save {
  margin: -2px 0;
  overflow: hidden;
  font-size: 0.82rem;
  line-height: 1.2;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.title-screen--compact .title-actions__row {
  display: grid;
  /* cinq médaillons sur une seule rangée : tout tient sur l'écran d'un téléphone */
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 2px;
  margin-top: 2px;
}

.title-screen--compact .title-more {
  display: grid;
  justify-items: center;
  gap: 3px;
  cursor: pointer;
}

.title-screen--compact .title-more :deep(.rpg-ibtn) {
  --size: 44px;
}

.title-more__name {
  color: var(--text-dim);
  font: 600 0.7rem/1.1 var(--font-ui);
  white-space: nowrap;
}

/* Grand écran (ordinateur, tablette) : le même bloc, à plus grande échelle */
@media (min-width: 761px) and (min-height: 561px) {
  /* la page a 20 px de marge en haut et en bas : le bloc s'arrête avant, rien ne défile */
  .title-screen--compact {
    min-height: calc(100vh - 40px);
    min-height: calc(100dvh - 40px);
  }

  .title-screen--compact .title-logo {
    padding: 6px 0 12px;
  }

  .title-screen--compact .title-logo__name {
    font-size: clamp(2.2rem, 4.4vw, 3.4rem);
  }

  .title-screen--compact .title-layout {
    --px: 3px;
    gap: 10px 14px;
    max-width: 680px;
    max-height: 880px;
  }

  .title-screen--compact .title-stage {
    max-height: 320px;
  }

  .title-nav.title-nav {
    --size: 56px;
  }

  .title-nav__arrow {
    width: 22px;
    height: 15px;
  }

  .title-screen--compact .title-side__class {
    font-size: 1.9rem;
  }

  .title-screen--compact .title-side__fantasy {
    font-size: 1rem;
  }

  .title-screen--compact .title-classes {
    gap: 8px;
    padding: 8px 14px 6px;
  }

  .title-screen--compact .title-class__medal {
    width: 56px;
    height: 56px;
  }

  .title-screen--compact .title-traits {
    padding: 6px 12px;
    font-size: 0.95rem;
  }

  .title-screen--compact .title-name > .rpg-label,
  .title-screen--compact .title-diff > .rpg-label {
    font-size: 0.85rem;
  }

  .title-screen--compact .title-actions {
    gap: 8px;
    margin-top: 4px;
  }

  .title-screen--compact .title-actions__save {
    font-size: 0.88rem;
  }

  .title-screen--compact .title-actions__row {
    gap: 8px;
    margin-top: 4px;
  }

  .title-screen--compact .title-more :deep(.rpg-ibtn) {
    --size: 54px;
  }

  .title-more__name {
    font-size: 0.86rem;
  }
}

/* Téléphone tenu droit, écran haut : le titre reprend de l'ampleur */
@media (max-width: 599px) and (min-height: 740px) {
  .title-screen--compact .title-logo {
    padding: 6px 0 12px;
  }

  .title-screen--compact .title-logo__name {
    max-width: 11ch;
    font-size: clamp(2rem, 10.5vw, 2.8rem);
    line-height: 0.95;
    white-space: normal;
  }

  .title-screen--compact .title-layout {
    row-gap: 8px;
  }
}

/* Téléphone tenu droit, écran court : la ligne de la dernière campagne s'efface, et les deux
   champs gardent leur nom pour les lecteurs d'écran seulement */
@media (max-width: 599px) and (max-height: 619px) {
  .title-screen--compact .title-actions__save {
    display: none;
  }

  /* (le texte du passif ou du sort : un cran plus serré, pour tenir en trois ou quatre lignes) */
  .title-screen--compact .title-traits {
    font-size: 0.84rem;
    line-height: 1.15;
  }

  .title-screen--compact .title-name > .rpg-label,
  .title-screen--compact .title-diff > .rpg-label {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
}

/*
 * Grand écran pas très haut (la plupart des ordinateurs portables) : le même bloc, mais couché —
 * le héros et ses classes à gauche, le nom, la difficulté et les actions à droite. Le héros garde
 * ainsi une belle taille.
 */
@media (min-width: 761px) and (min-height: 561px) and (max-height: 859px) {
  .title-screen--compact .title-layout {
    grid-template-columns: minmax(0, 1.25fr) minmax(0, 0.8fr) minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr) repeat(4, auto);
    grid-template-areas:
      'show    name    diff'
      'show    actions actions'
      'class   actions actions'
      'fantasy actions actions'
      'pick    actions actions'
      'innate  actions actions';
    column-gap: 22px;
    max-width: 1040px;
    max-height: 640px;
  }

  .title-screen--compact .title-actions {
    align-self: stretch;
    align-content: space-evenly;
    margin-top: 0;
  }
}

/* Téléphone couché : deux colonnes dans le même bloc — le héros à gauche, la partie à droite */
@media (min-width: 600px) and (max-height: 560px) {
  .title-screen--compact .title-layout {
    grid-template-columns: minmax(0, 1.4fr) minmax(0, 0.8fr) minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr) repeat(4, auto);
    grid-template-areas:
      'show    name    diff'
      'show    actions actions'
      'class   actions actions'
      'fantasy actions actions'
      'pick    actions actions'
      'innate  actions actions';
    column-gap: 12px;
    max-width: 900px;
    max-height: none;
  }

  .title-screen--compact .title-actions {
    align-self: stretch;
    align-content: space-evenly;
    margin-top: 0;
  }
}
</style>
