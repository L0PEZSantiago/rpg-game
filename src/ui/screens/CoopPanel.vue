<script setup>
import { computed, ref, watch } from 'vue'
import RpgButton from '../components/RpgButton.vue'
import RpgCheckbox from '../components/RpgCheckbox.vue'

/**
 * Le jeu à plusieurs : rejoindre une partie par son code, en héberger une, et le salon en jeu.
 *
 *   mode 'title' : depuis l'écran-titre (onglets Rejoindre / Héberger)
 *   mode 'game'  : en partie (ouvrir ou fermer le salon, voir qui est là, quitter)
 *
 *   coop          : { role, code, status, error, guests, roster, offer, rtt, sameDevice }
 *                   offer : { info, characters: [{ pid, name, classId, level }], mine (pid ou null), canCreate,
 *                             picked (campagne du personnage choisi avant de se connecter, ou null) }
 *   campaigns     : campagnes de l'appareil [{ id, title, players, difficultyLabel, where, isTutorial, ended }]
 *   ownCharacters : ses propres personnages, à emmener chez l'hôte [{ campaignId, title, name, classId, level }]
 */
const props = defineProps({
  mode: { type: String, default: 'title' },
  coop: { type: Object, required: true },
  classes: { type: Array, default: () => [] },
  classLabel: { type: Function, default: (id) => id },
  defaultName: { type: String, default: '' },
  defaultClassId: { type: String, default: '' },
  campaigns: { type: Array, default: () => [] },
  ownCharacters: { type: Array, default: () => [] },
  slotsFull: { type: Boolean, default: false },
  /** En jeu : le salon peut-il s'ouvrir ici (pas dans le tutoriel) ? */
  canHost: { type: Boolean, default: true },
  /** Nom de l'hôte, pour un invité en jeu. */
  hostName: { type: String, default: '' },
  /** Le choix « deux onglets du même navigateur » (développement). */
  showSameDevice: { type: Boolean, default: false },
})
const emit = defineEmits(['join', 'claim', 'cancel-join', 'host-new', 'host-campaign', 'open-room', 'close-room', 'leave', 'same-device'])

const ICON = '/assets/Icons'
const tab = ref('join')
const code = ref('')
const name = ref(props.defaultName)
const classId = ref(props.defaultClassId || props.classes[0]?.id || '')
const copied = ref(false)
/** Avec quel personnage rejoindre : l'identifiant d'une de ses campagnes, ou 'new' pour en créer un. */
const pick = ref(props.ownCharacters[0]?.campaignId ?? 'new')

// la liste arrive (ou change) : le dernier personnage joué est proposé d'office
watch(
  () => props.ownCharacters.map((entry) => entry.campaignId).join('|'),
  () => {
    if (pick.value !== 'new' && props.ownCharacters.some((entry) => entry.campaignId === pick.value)) return
    pick.value = props.ownCharacters[0]?.campaignId ?? 'new'
  },
)

watch(
  () => props.defaultName,
  (value) => {
    if (!name.value) name.value = value
  },
)

const busy = computed(() => props.coop.role === 'guest' && ['connecting', 'choosing', 'reconnecting'].includes(props.coop.status))
const offer = computed(() => props.coop.offer)
/** Le personnage que cet appareil a déjà dans la campagne de l'hôte, et ceux qui n'ont pas de joueur. */
const mine = computed(() => offer.value?.characters?.find((character) => character.pid === offer.value.mine) ?? null)
const sleeping = computed(() => (offer.value?.characters ?? []).filter((character) => character.pid !== offer.value.mine))
const hostable = computed(() => props.campaigns.filter((entry) => !entry.isTutorial && !entry.ended))
const latency = (ms) => (ms == null ? '' : ms < 120 ? 'bonne liaison' : ms < 300 ? 'liaison moyenne' : 'liaison lente')
const codeGroups = computed(() => (props.coop.code ?? '').replace(/(.{3})(?=.)/g, '$1 '))

function join() {
  const fresh = { name: name.value.trim() || props.defaultName, classId: classId.value }
  emit('join', {
    code: code.value,
    name: name.value.trim(),
    classId: classId.value,
    pick: pick.value === 'new' ? { create: fresh } : { own: pick.value },
  })
}

function createCharacter() {
  emit('claim', { create: { name: name.value.trim() || props.defaultName, classId: classId.value } })
}

async function copyCode() {
  try {
    await navigator.clipboard.writeText(props.coop.code)
    copied.value = true
    setTimeout(() => (copied.value = false), 1800)
  } catch {
    copied.value = false
  }
}
</script>

<template>
  <div class="coop">
    <!-- ── Écran-titre ── -->
    <template v-if="mode === 'title'">
      <div class="coop__tabs" role="tablist" aria-label="Jouer à plusieurs">
        <button type="button" role="tab" class="coop__tab" :class="{ 'is-on': tab === 'join' }" :aria-selected="tab === 'join'" @click="tab = 'join'">
          Rejoindre
        </button>
        <button type="button" role="tab" class="coop__tab" :class="{ 'is-on': tab === 'host' }" :aria-selected="tab === 'host'" :disabled="busy" @click="tab = 'host'">
          Héberger
        </button>
      </div>

      <section v-if="tab === 'join'" class="coop__body" aria-label="Rejoindre une partie">
        <template v-if="offer">
          <p class="coop__lead">
            Partie de <strong>{{ offer.info?.hostName }}</strong>
            <span class="coop__meta">{{ offer.info?.difficulty }} · {{ offer.info?.where }} · {{ offer.info?.players }} joueur{{ offer.info?.players > 1 ? 's' : '' }}</span>
          </p>
          <div v-if="mine" class="coop__choices">
            <span class="rpg-label">Ton personnage dans cette partie</span>
            <RpgButton block variant="gold" :icon="`${ICON}/class_${mine.classId}.svg`" @click="emit('claim', { pid: mine.pid })">
              Reprendre {{ mine.name }} — {{ classLabel(mine.classId) }}, niveau {{ mine.level }}
            </RpgButton>
          </div>
          <div v-if="offer.canCreate && ownCharacters.length" class="coop__choices">
            <span class="rpg-label">{{ mine ? 'Ou venir avec un autre de tes personnages' : 'Venir avec ton personnage' }}</span>
            <RpgButton
              v-for="own in ownCharacters"
              :key="own.campaignId"
              block
              :variant="!mine && (offer.picked ? offer.picked === own.campaignId : own === ownCharacters[0]) ? 'gold' : 'slate'"
              :icon="`${ICON}/class_${own.classId}.svg`"
              class="coop__own"
              @click="emit('claim', { own: own.campaignId })"
            >
              <span class="coop__own-text">
                <span>{{ own.name }} — {{ classLabel(own.classId) }}, niveau {{ own.level }}</span>
                <small class="coop__own-from">{{ own.title }}</small>
              </span>
            </RpgButton>
            <p class="coop__hint">Il arrive avec son niveau, son équipement, son sac et son or. Ta sauvegarde d’origine ne change pas.</p>
          </div>
          <div v-if="sleeping.length" class="coop__choices">
            <span class="rpg-label">Reprendre un personnage sans joueur</span>
            <RpgButton
              v-for="character in sleeping"
              :key="character.pid"
              block
              variant="slate"
              :icon="`${ICON}/class_${character.classId}.svg`"
              @click="emit('claim', { pid: character.pid })"
            >
              {{ character.name }} — {{ classLabel(character.classId) }}, niveau {{ character.level }}
            </RpgButton>
          </div>
          <div v-if="offer.canCreate" class="coop__choices">
            <span class="rpg-label">Ou un nouveau personnage</span>
            <div class="coop__row">
              <label class="rpg-field">
                <span class="rpg-label">Nom</span>
                <input v-model="name" class="rpg-input" type="text" maxlength="24" autocomplete="off" spellcheck="false" />
              </label>
              <label class="rpg-field">
                <span class="rpg-label">Classe</span>
                <select v-model="classId" class="rpg-input coop__select">
                  <option v-for="entry in classes" :key="entry.id" :value="entry.id">{{ entry.name }}</option>
                </select>
              </label>
            </div>
            <RpgButton block variant="gold" :icon="`${ICON}/sword.png`" @click="createCharacter">Entrer avec ce personnage</RpgButton>
          </div>
          <p v-else-if="!offer.characters?.length" class="coop__error">La partie est complète (quatre joueurs).</p>
          <p v-else class="coop__hint">La campagne a déjà quatre personnages : reprends l’un d’eux.</p>
          <RpgButton variant="slate" size="sm" @click="emit('cancel-join')">Annuler</RpgButton>
        </template>

        <template v-else-if="busy">
          <p class="coop__lead" role="status">
            <span class="coop__spinner" aria-hidden="true"></span>
            {{ coop.status === 'reconnecting' ? 'Reconnexion…' : `Connexion au salon ${coop.code}…` }}
          </p>
          <RpgButton variant="slate" size="sm" @click="emit('cancel-join')">Annuler</RpgButton>
        </template>

        <template v-else>
          <p class="coop__hint">Demande le code du salon à celui qui héberge la partie.</p>
          <label class="rpg-field">
            <span class="rpg-label">Code du salon</span>
            <input
              v-model="code"
              class="rpg-input coop__code-input"
              type="text"
              maxlength="12"
              placeholder="ABC 123"
              autocomplete="off"
              autocapitalize="characters"
              spellcheck="false"
              @keydown.enter="join"
            />
          </label>
          <!-- avec quel personnage : celui d'une de ses sauvegardes, ou un nouveau -->
          <div class="rpg-field coop__picks" role="radiogroup" aria-label="Ton personnage">
            <span class="rpg-label">Ton personnage</span>
            <button
              v-for="own in ownCharacters"
              :key="own.campaignId"
              type="button"
              role="radio"
              class="coop__pick"
              :class="{ 'is-active': pick === own.campaignId }"
              :aria-checked="pick === own.campaignId"
              @click="pick = own.campaignId"
            >
              <img :src="`${ICON}/class_${own.classId}.svg`" alt="" />
              <span class="coop__pick-text">
                <strong>{{ own.name }} — {{ classLabel(own.classId) }}, niveau {{ own.level }}</strong>
                <small>{{ own.title }}</small>
              </span>
            </button>
            <button
              type="button"
              role="radio"
              class="coop__pick"
              :class="{ 'is-active': pick === 'new' }"
              :aria-checked="pick === 'new'"
              @click="pick = 'new'"
            >
              <img :src="`${ICON}/ui/scroll.png`" alt="" />
              <span class="coop__pick-text">
                <strong>Nouveau personnage</strong>
                <small>{{ ownCharacters.length ? 'Créé dans la partie que tu rejoins' : 'Aucune sauvegarde sur cet appareil : il est créé dans la partie' }}</small>
              </span>
            </button>
          </div>
          <div v-if="pick === 'new'" class="coop__row">
            <label class="rpg-field">
              <span class="rpg-label">Son nom</span>
              <input v-model="name" class="rpg-input" type="text" maxlength="24" autocomplete="off" spellcheck="false" />
            </label>
            <label class="rpg-field">
              <span class="rpg-label">Sa classe</span>
              <select v-model="classId" class="rpg-input coop__select">
                <option v-for="entry in classes" :key="entry.id" :value="entry.id">{{ entry.name }}</option>
              </select>
            </label>
          </div>
          <p v-else class="coop__hint">Il arrive avec son niveau, son équipement, son sac et son or. Ta sauvegarde d’origine ne change pas.</p>
          <RpgButton block variant="gold" size="lg" :icon="`${ICON}/ui/key.png`" :disabled="code.trim().length < 4" @click="join">Rejoindre</RpgButton>
        </template>
        <p v-if="coop.error" class="coop__error" role="alert">{{ coop.error }}</p>
      </section>

      <section v-else class="coop__body" aria-label="Héberger une partie">
        <p class="coop__hint">
          Lance une partie : un code s’affiche, à donner à tes amis (trois au plus). Ils jouent dans ta campagne,
          qui reste enregistrée chez toi. Garde le jeu ouvert tant qu’ils jouent.
        </p>
        <RpgButton block variant="gold" :icon="`${ICON}/sword.png`" :disabled="slotsFull" @click="emit('host-new')">
          Nouvelle campagne ({{ defaultName || 'héros' }}, {{ classLabel(defaultClassId) }})
        </RpgButton>
        <p v-if="slotsFull" class="coop__hint">Tous les emplacements sont pris : reprends une campagne, ou efface-en une.</p>
        <div v-if="hostable.length" class="coop__choices">
          <span class="rpg-label">Ou reprendre une campagne</span>
          <RpgButton v-for="entry in hostable" :key="entry.id" block variant="slate" :icon="`${ICON}/firecamp.png`" @click="emit('host-campaign', entry.id)">
            {{ entry.title }} <span class="coop__meta">{{ entry.difficultyLabel }} · {{ entry.where }}</span>
          </RpgButton>
        </div>
        <p v-if="coop.error" class="coop__error" role="alert">{{ coop.error }}</p>
      </section>

      <RpgCheckbox v-if="showSameDevice" :model-value="coop.sameDevice" class="coop__dev" @update:model-value="emit('same-device', $event)">
        Essai sur cet ordinateur (deux onglets, sans internet)
      </RpgCheckbox>
    </template>

    <!-- ── En jeu ── -->
    <template v-else>
      <section v-if="coop.role === 'host'" class="coop__body" aria-label="Salon">
        <p class="coop__hint">Donne ce code à tes amis : ils le saisissent dans « Jouer à plusieurs », depuis l’écran-titre.</p>
        <div class="coop__code" aria-live="polite">
          <strong>{{ codeGroups }}</strong>
          <RpgButton size="sm" variant="slate" :icon="`${ICON}/ui/scroll.png`" @click="copyCode">{{ copied ? 'Copié' : 'Copier' }}</RpgButton>
        </div>
        <div class="coop__players">
          <span class="rpg-label">Joueurs connectés</span>
          <p v-if="!coop.guests.length" class="coop__hint">Personne pour l’instant.</p>
          <ul v-else>
            <li v-for="guest in coop.guests" :key="guest.pid">
              <strong>{{ guest.name }}</strong>
              <span class="coop__meta">{{ latency(guest.rtt) }}</span>
            </li>
          </ul>
        </div>
        <RpgButton variant="red" size="sm" @click="emit('close-room')">Fermer le salon</RpgButton>
      </section>

      <section v-else-if="coop.role === 'guest'" class="coop__body" aria-label="Partie à plusieurs">
        <p class="coop__lead">Partie de <strong>{{ hostName }}</strong> <span class="coop__meta">salon {{ coop.code }}</span></p>
        <p class="coop__meta" role="status">
          {{ coop.status === 'reconnecting' ? 'Reconnexion en cours…' : latency(coop.rtt) }}
        </p>
        <div v-if="coop.roster.length > 1" class="coop__players">
          <span class="rpg-label">Autres invités</span>
          <ul>
            <li v-for="player in coop.roster" :key="player.pid"><strong>{{ player.name }}</strong></li>
          </ul>
        </div>
        <RpgButton variant="red" size="sm" @click="emit('leave')">Quitter la partie</RpgButton>
      </section>

      <section v-else class="coop__body" aria-label="Inviter des amis">
        <template v-if="canHost">
          <p class="coop__hint">
            Ouvre ta partie à tes amis (trois au plus) : un code s’affiche, qu’ils saisissent depuis leur écran-titre.
            Garde le jeu ouvert tant qu’ils jouent.
          </p>
          <RpgButton variant="gold" :icon="`${ICON}/ui/key.png`" :disabled="coop.status === 'opening'" @click="emit('open-room')">
            {{ coop.status === 'opening' ? 'Ouverture…' : 'Ouvrir le salon' }}
          </RpgButton>
        </template>
        <p v-else class="coop__hint">Le tutoriel se joue seul.</p>
        <p v-if="coop.error" class="coop__error" role="alert">{{ coop.error }}</p>
      </section>
    </template>
  </div>
</template>

<style>
.coop {
  display: grid;
  gap: calc(var(--px-ui) * 6);
  color: var(--text);
  font-family: var(--font-ui);
}

.coop__tabs {
  display: flex;
  gap: calc(var(--px-ui) * 3);
}

.coop__tab {
  flex: 1;
  min-height: 44px;
  padding: calc(var(--px-ui) * 3) calc(var(--px-ui) * 6);
  border: 0;
  background: var(--wood-800);
  box-shadow: inset 0 0 0 var(--px-ui) var(--wood-500);
  color: var(--text-dim);
  font: 700 1.05rem/1.2 var(--font-ui);
  cursor: pointer;
}

.coop__tab.is-on {
  background: var(--wood-600);
  box-shadow: inset 0 0 0 var(--px-ui) var(--gold-lo);
  color: var(--gold-hi);
}

.coop__tab:focus-visible {
  outline: 2px solid var(--gold-hi);
  outline-offset: 2px;
}

.coop__body {
  display: grid;
  gap: calc(var(--px-ui) * 5);
}

.coop__row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: calc(var(--px-ui) * 5);
}

.coop__choices {
  display: grid;
  gap: calc(var(--px-ui) * 3);
}

.coop.coop .coop__hint,
.coop.coop .coop__lead {
  margin: 0;
  line-height: 1.45;
}

.coop.coop .coop__hint {
  color: var(--text-dim);
}

.coop.coop .coop__lead {
  font-size: 1.1rem;
}

.coop__lead strong {
  color: var(--gold-hi);
}

.coop__meta {
  margin-left: calc(var(--px-ui) * 3);
  color: var(--text-dim);
  font-size: 0.92rem;
  font-weight: 400;
}

.coop.coop .coop__error {
  margin: 0;
  color: #ff9d8a;
  font-weight: 700;
}

.coop__code-input {
  font-size: 1.6rem;
  letter-spacing: 0.2em;
  text-transform: uppercase;
}

.coop__select {
  min-height: 44px;
}

.coop__code {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: calc(var(--px-ui) * 6);
  padding: calc(var(--px-ui) * 6);
  background: var(--wood-900);
  box-shadow: 0 0 0 var(--px-ui) var(--gold-lo);
}

.coop__code strong {
  color: var(--gold-hi);
  font: 700 2.4rem/1 var(--font-ui);
  letter-spacing: 0.18em;
  text-shadow: var(--shadow-text);
}

.coop__players ul {
  display: grid;
  gap: calc(var(--px-ui) * 2);
  margin: calc(var(--px-ui) * 2) 0 0;
  padding: 0;
  list-style: none;
}

.coop__players li {
  padding: calc(var(--px-ui) * 3) calc(var(--px-ui) * 5);
  background: var(--wood-800);
}

.coop__spinner {
  display: inline-block;
  width: 14px;
  height: 14px;
  margin-right: calc(var(--px-ui) * 3);
  border: 3px solid var(--gold-lo);
  border-top-color: var(--gold-hi);
  border-radius: 50%;
  animation: coop-spin 0.9s linear infinite;
  vertical-align: -2px;
}

@keyframes coop-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .coop__spinner {
    animation: none;
  }
}

.coop__dev {
  opacity: 0.8;
}

/* un de ses propres personnages : le nom de sa campagne d'origine, en petit sous son nom */
.coop__own-text {
  display: grid;
  justify-items: center;
  min-width: 0;
}

.coop__own-from {
  display: block;
  color: inherit;
  font-size: 0.82rem;
  font-weight: 600;
  opacity: 0.8;
}

/* le choix du personnage avant de rejoindre : une ligne par personnage, celle choisie cerclée d'or */
.coop__picks {
  display: grid;
  gap: calc(var(--px-ui) * 3);
}

.coop .coop__pick {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: calc(var(--px-ui) * 5);
  width: 100%;
  min-height: 52px;
  margin: 0;
  border: 0;
  border-radius: 0;
  padding: calc(var(--px-ui) * 3) calc(var(--px-ui) * 5);
  background: rgba(10, 6, 3, 0.45);
  box-shadow: inset 0 0 0 var(--px-ui) var(--wood-900);
  color: var(--text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transform: none;
}

.coop .coop__pick:hover {
  background: rgba(40, 24, 10, 0.6);
  transform: none;
}

.coop .coop__pick.is-active {
  background: rgba(70, 44, 10, 0.75);
  box-shadow: inset 0 0 0 calc(var(--px-ui) * 1.5) var(--gold), 0 0 10px rgba(255, 200, 80, 0.35);
}

.coop .coop__pick:focus-visible {
  outline: var(--px-ui) solid var(--gold-glint);
  outline-offset: 2px;
}

.coop__pick > img {
  width: 32px;
  height: 32px;
  object-fit: contain;
  image-rendering: pixelated;
}

.coop__pick-text {
  display: grid;
  min-width: 0;
  line-height: 1.25;
}

.coop__pick-text strong {
  font-size: 1rem;
}

.coop__pick.is-active .coop__pick-text strong {
  color: var(--gold-hi);
}

.coop__pick-text small {
  color: var(--text-dim);
  font-size: 0.86rem;
}
</style>
