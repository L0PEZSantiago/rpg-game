<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import ItemSlot from '../components/ItemSlot.vue'
import RpgBar from '../components/RpgBar.vue'
import RpgButton from '../components/RpgButton.vue'
import { playSfx } from '../audio/sfx'
import { GLYPHS } from '../icons/glyphs'
import { trimmedIcon } from '../icons/trimIcon'

/**
 * Écran de combat : la scène (plaques de vie, sprites, réplique en cours) et
 * la barre d'actions en médaillons. Le détail d'une action s'affiche dans le
 * bandeau du bas : au survol / focus à la souris et à la manette ; au doigt,
 * un premier appui choisit l'action, un second la lance.
 *
 *   player / enemy : { name, hp, maxHp, mana, maxMana, hasMana, ap, maxAp, boss?,
 *                      effects: [{ id, label, cls, turns }] }
 *   skills     : [{ id, index, name, description, icon, apCost, manaCost, cooldown, remaining, ready, blocked }]
 *   attack     : { ready, apCost, blocked }      flee : { rate, apCost }
 *   itemGroups : [{ id, label, icon, items: [Case + { effect, usable, reason }] }]
 *   dialogue   : { previous: { text, cls } | null, current: { text, cls } | null, typing }
 *   log        : [{ text, cls }]
 *   highlight  : repère du tutoriel ('actions' | 'endturn' | 'player-ap' | 'enemy-ap')
 *
 * Sprites : slots `player`, `enemy` (acteurs animés) et `fx` (projectile, impact),
 * fournis par le parent qui tient l'animation.
 */
const props = defineProps({
  actor: { type: String, default: '' },
  turnLabel: { type: String, default: '' },
  outro: { type: String, default: '' },
  warning: { type: String, default: '' },
  hint: { type: String, default: '' },
  live: { type: Boolean, default: true },
  canAct: { type: Boolean, default: false },
  player: { type: Object, required: true },
  enemy: { type: Object, required: true },
  attack: { type: Object, required: true },
  skills: { type: Array, default: () => [] },
  flee: { type: Object, required: true },
  emphasizeEnd: { type: Boolean, default: false },
  itemGroups: { type: Array, default: () => [] },
  dialogue: { type: Object, default: () => ({ previous: null, current: null, typing: false }) },
  log: { type: Array, default: () => [] },
  highlight: { type: String, default: '' },
  sceneStyle: { type: Object, default: null },
  /**
   * Combat à plusieurs : { allies: [{ pid, name, icon, hp, maxHp, ready, down }], foes: [{ id, name, hp,
   * maxHp, boss, selected }], waiting: 'texte', timer: 'texte', canRevive } ; null en duel.
   */
  group: { type: Object, default: null },
})

const emit = defineEmits(['attack', 'skill', 'end-turn', 'flee', 'use-item', 'item-seen', 'skip-dialogue', 'target', 'revive'])

const coarse = typeof matchMedia === 'function' && matchMedia('(hover: none)').matches
const root = ref(null)
const focusKey = ref('attack')
const bagOpen = ref(false)
const logOpen = ref(false)

const actions = computed(() => [
  {
    key: 'attack',
    name: 'Attaque',
    description: 'Frappe avec ton arme.',
    icon: '/assets/Icons/sword.png',
    apCost: props.attack.apCost ?? 2,
    manaCost: 0,
    cooldown: 0,
    remaining: 0,
    ready: props.attack.ready,
    blocked: props.attack.blocked ?? '',
    hotkey: 'A',
  },
  ...props.skills.map((skill) => ({ ...skill, key: `skill:${skill.id}`, hotkey: String(skill.index) })),
  {
    key: 'flee',
    name: 'Fuir',
    description: `Tente de quitter le combat : ${props.flee.rate} % de chances.`,
    icon: GLYPHS.boot,
    apCost: props.flee.apCost ?? 2,
    manaCost: 0,
    cooldown: 0,
    remaining: 0,
    ready: props.canAct,
    blocked: '',
    hotkey: '',
    kind: 'flee',
  },
])

const mainActions = computed(() => actions.value.filter((action) => action.kind !== 'flee'))
const fleeAction = computed(() => actions.value.find((action) => action.kind === 'flee'))
const focused = computed(() => actions.value.find((action) => action.key === focusKey.value) ?? actions.value[0])

const filledGroups = computed(() => props.itemGroups.filter((group) => group.items.length))
const itemCount = computed(() => props.itemGroups.reduce((sum, group) => sum + group.items.reduce((n, item) => n + (item.quantity ?? 1), 0), 0))

function fire(action) {
  if (!action.ready) {
    playSfx('deny')
    return
  }
  if (action.key === 'attack') emit('attack')
  else if (action.key === 'flee') emit('flee')
  else emit('skill', action.id)
}

/** Souris / clavier / manette : lance. Doigt : choisit d'abord, lance au second appui. */
function press(action) {
  bagOpen.value = false
  if (coarse && focusKey.value !== action.key) {
    focusKey.value = action.key
    return
  }
  focusKey.value = action.key
  fire(action)
}

function look(action) {
  if (!coarse) focusKey.value = action.key
}

function toggleBag() {
  bagOpen.value = !bagOpen.value
  if (!bagOpen.value) return
  for (const group of props.itemGroups) for (const item of group.items) emit('item-seen', item.id)
  nextTick(() => root.value?.querySelector('.cb__use:not(:disabled)')?.focus({ preventScroll: true }))
}

function closeBag() {
  bagOpen.value = false
  nextTick(() => root.value?.querySelector('.cb__act--bag')?.focus({ preventScroll: true }))
}

function useItem(item) {
  if (!item?.usable) return
  emit('use-item', item.id)
  // le sac reste ouvert : on peut enchaîner plusieurs objets, c'est au joueur de le fermer.
  // Si la carte utilisée disparaît (dernier exemplaire), le focus passe au bouton suivant.
  nextTick(() => {
    if (bagOpen.value && !root.value?.querySelector('.cb__bag')?.contains(document.activeElement)) {
      root.value?.querySelector('.cb__use:not(:disabled), .cb__bag .rpg-modal__close')?.focus({ preventScroll: true })
    }
  })
}

// hors de son tour, on referme le sac
watch(
  () => props.canAct,
  (canAct) => {
    if (!canAct) bagOpen.value = false
  },
)

// sac vidé : plus rien à montrer
watch(itemCount, (count) => {
  if (count === 0) bagOpen.value = false
})
</script>

<template>
  <article ref="root" class="cb" :class="{ 'is-outro': Boolean(outro), 'is-waiting': !canAct }" :data-actor="actor || 'player'">
    <section class="cb__stage" :style="sceneStyle">
      <div class="cb__plate cb__plate--player" :class="{ 'is-active': actor === 'player' }">
        <strong class="cb__name">{{ player.name }}</strong>
        <RpgBar kind="hp" :value="player.hp" :max="player.maxHp" show-value label="Points de vie" />
        <RpgBar kind="mana" :value="player.mana" :max="player.maxMana" show-value label="Mana" />
        <div class="cb__aps" data-tuto="player-ap" :class="{ 'is-tuto': highlight === 'player-ap' }" v-tip="`Points d’action : ${player.ap} / ${player.maxAp}`">
          <i v-for="n in player.maxAp" :key="n" class="cb__ap" :class="{ 'is-on': n <= player.ap }"></i>
        </div>
        <div v-if="player.effects.length" class="cb__effects">
          <span v-for="pill in player.effects" :key="pill.id" class="cb__effect" :class="pill.cls">{{ pill.label }}<small v-if="pill.turns > 0">{{ pill.turns }}</small></span>
        </div>
        <ul v-if="group?.allies?.length" class="cb__allies" aria-label="Tes alliés dans ce combat">
          <li v-for="ally in group.allies" :key="ally.pid" class="cb__ally" :class="{ 'is-down': ally.down, 'is-ready': ally.ready && !ally.down }">
            <img :src="ally.icon" alt="" />
            <span class="cb__ally-name">{{ ally.name }}</span>
            <span class="cb__ally-hp" :aria-label="`${ally.hp} points de vie sur ${ally.maxHp}`"><i :style="{ width: `${Math.max(0, Math.min(100, (ally.hp / Math.max(1, ally.maxHp)) * 100))}%` }"></i></span>
            <small class="cb__ally-state" :data-short="ally.down ? '✝' : ally.ready ? '✓' : '…'">{{ ally.down ? 'à terre' : ally.ready ? 'a fini' : 'joue' }}</small>
            <button
              v-if="ally.down && group.canRevive"
              type="button"
              class="cb__ally-revive"
              :disabled="!canAct"
              v-tip="'Utiliser une pierre de résurrection (3 PA)'"
              @click="emit('revive', ally.pid)"
            >
              Relever
            </button>
          </li>
        </ul>
      </div>

      <div class="cb__turn">
        <span class="cb__turn-pill" :class="{ 'is-enemy': actor === 'enemy', 'is-win': outro === 'victory', 'is-loss': outro === 'defeat' }">{{ turnLabel }}</span>
        <p v-if="warning" class="cb__warning"><img :src="GLYPHS.skull" alt="" />{{ warning }}</p>
        <p v-if="hint" class="cb__hint">{{ hint }}</p>
        <p v-if="group?.waiting" class="cb__hint cb__waiting" role="status">{{ group.waiting }}</p>
        <p v-if="group?.timer" class="cb__hint cb__timer">{{ group.timer }}</p>
      </div>

      <div class="cb__plate cb__plate--enemy" :class="{ 'is-active': actor === 'enemy', 'is-boss': enemy.boss }">
        <strong class="cb__name"><img v-if="enemy.boss" :src="GLYPHS.skull" alt="Boss" v-tip="'Boss'" />{{ enemy.name }}</strong>
        <RpgBar kind="hp" :value="enemy.hp" :max="enemy.maxHp" show-value label="Points de vie ennemis" />
        <RpgBar v-if="enemy.hasMana" kind="mana" :value="enemy.mana" :max="enemy.maxMana" show-value label="Mana ennemi" />
        <div class="cb__aps" data-tuto="enemy-ap" :class="{ 'is-tuto': highlight === 'enemy-ap' }" v-tip="`Points d’action : ${enemy.ap} / ${enemy.maxAp}`">
          <i v-for="n in enemy.maxAp" :key="n" class="cb__ap cb__ap--enemy" :class="{ 'is-on': n <= enemy.ap }"></i>
        </div>
        <div v-if="enemy.effects.length" class="cb__effects">
          <span v-for="pill in enemy.effects" :key="pill.id" class="cb__effect" :class="pill.cls">{{ pill.label }}<small v-if="pill.turns > 0">{{ pill.turns }}</small></span>
        </div>
        <div v-if="group?.foes?.length > 1" class="cb__foes" role="radiogroup" aria-label="Choisir l’ennemi à viser">
          <button
            v-for="foe in group.foes"
            :key="foe.id"
            type="button"
            role="radio"
            class="cb__foe"
            :class="{ 'is-selected': foe.selected, 'is-boss': foe.boss }"
            :aria-checked="foe.selected"
            v-tip="foe.selected ? 'Ta cible' : 'Viser cet ennemi'"
            @click="emit('target', foe.id)"
          >
            <span class="cb__foe-name">{{ foe.name }}</span>
            <span class="cb__ally-hp"><i :style="{ width: `${Math.max(0, Math.min(100, (foe.hp / Math.max(1, foe.maxHp)) * 100))}%` }"></i></span>
          </button>
        </div>
      </div>

      <i class="cb__torch cb__torch--left" aria-hidden="true"></i>
      <i class="cb__torch cb__torch--right" aria-hidden="true"></i>

      <div class="cb__actors">
        <slot name="fx" />
        <div class="cb__side"><slot name="player" /></div>
        <div class="cb__side"><slot name="enemy" /></div>
      </div>

      <div class="cb__say" @click="emit('skip-dialogue')">
        <p v-if="dialogue.previous" class="cb__line cb__line--old" :class="dialogue.previous.cls">{{ dialogue.previous.text }}</p>
        <p v-if="dialogue.current" class="cb__line" :class="dialogue.current.cls" aria-live="polite">
          {{ dialogue.current.text }}<span v-if="dialogue.typing" class="cb__caret" aria-hidden="true"></span>
        </p>
        <p v-else class="cb__line cb__line--old">…</p>
      </div>

      <button
        type="button"
        class="cb__log-btn"
        :class="{ 'is-active': logOpen }"
        :aria-pressed="logOpen"
        aria-label="Journal du combat"
        v-tip="'Journal du combat'"
        @click="logOpen = !logOpen"
      >
        <img :src="GLYPHS.scroll" alt="" />
      </button>
      <div v-if="logOpen" class="cb__log" @click="logOpen = false">
        <div class="cb__log-lines rpg-scroll">
          <p v-for="(entry, index) in log" :key="index" :class="entry.cls">{{ entry.text }}</p>
        </div>
      </div>
    </section>

    <section v-if="live" class="cb__bar">
      <div class="cb__acts" data-tuto="actions" :class="{ 'is-tuto': highlight === 'actions' }" role="group" aria-label="Actions">
        <button
          v-for="action in mainActions"
          :key="action.key"
          type="button"
          class="cb__act"
          :class="{ 'is-ready': action.ready, 'is-focus': action.key === focusKey && !bagOpen }"
          :aria-disabled="!action.ready"
          :aria-label="`${action.name} — ${action.apCost} PA${action.manaCost ? `, ${action.manaCost} mana` : ''}`"
          data-sfx="none"
          @click="press(action)"
          @pointerenter="look(action)"
          @focus="look(action)"
        >
          <span class="rpg-node" :class="{ 'is-on': action.ready }">
            <img :src="trimmedIcon(action.icon)" alt="" />
            <b v-if="action.remaining > 0" class="cb__cd" v-tip="'Tours avant de pouvoir relancer'">{{ action.remaining }}</b>
          </span>
          <kbd v-if="action.hotkey" class="cb__key">{{ action.hotkey }}</kbd>
          <span class="cb__costs">
            <i class="cb__cost"><img :src="GLYPHS.ap" alt="" />{{ action.apCost }}</i>
            <i v-if="action.manaCost" class="cb__cost"><img :src="GLYPHS.mana" alt="" />{{ action.manaCost }}</i>
          </span>
        </button>
      </div>

      <div class="cb__tools">
        <button
          type="button"
          class="cb__act cb__act--tool cb__act--bag"
          :class="{ 'is-ready': canAct && itemCount > 0, 'is-focus': bagOpen }"
          :aria-disabled="!canAct || itemCount === 0"
          :aria-pressed="bagOpen"
          aria-label="Objets"
          v-tip="'Objets'"
          @click="canAct && itemCount > 0 ? toggleBag() : playSfx('deny')"
        >
          <span class="rpg-node" :class="{ 'is-on': canAct && itemCount > 0 }"><img :src="trimmedIcon('/assets/Icons/backpack.png')" alt="" /></span>
          <span class="cb__costs"><i class="cb__cost">×{{ itemCount }}</i></span>
        </button>
        <button
          type="button"
          class="cb__act cb__act--tool cb__act--flee"
          :class="{ 'is-ready': fleeAction.ready, 'is-focus': focusKey === 'flee' && !bagOpen }"
          :aria-disabled="!fleeAction.ready"
          :aria-label="`Fuir — ${flee.rate} % de chances`"
          data-sfx="none"
          @click="press(fleeAction)"
          @pointerenter="look(fleeAction)"
          @focus="look(fleeAction)"
        >
          <span class="rpg-node" :class="{ 'is-on': fleeAction.ready }"><img :src="GLYPHS.boot" alt="" /></span>
          <span class="cb__costs"><i class="cb__cost">{{ flee.rate }} %</i></span>
        </button>
        <span class="cb__end" data-tuto="endturn" :class="{ 'is-tuto': highlight === 'endturn', 'is-urgent': emphasizeEnd }">
          <RpgButton :variant="emphasizeEnd ? 'gold' : 'wood'" :icon="GLYPHS.hourglass" :disabled="!canAct" @click="emit('end-turn')">Fin du tour</RpgButton>
        </span>
      </div>

      <!-- sac : volet au-dessus de la barre, une carte par objet -->
      <div v-if="bagOpen" class="cb__bag" role="dialog" aria-label="Objets" @keydown.esc.stop="closeBag">
        <header class="cb__bag-head">
          <h3><img :src="trimmedIcon('/assets/Icons/backpack.png')" alt="" />Objets</h3>
          <span class="rpg-chip" v-tip="'Chaque objet coûte 2 points d’action'"><img :src="GLYPHS.ap" alt="" />2 par objet</span>
          <button type="button" class="rpg-modal__close" aria-label="Fermer le sac" @click="closeBag"></button>
        </header>
        <div class="cb__bag-list">
          <template v-for="group in filledGroups" :key="group.id">
            <h4 class="cb__bag-group"><img :src="trimmedIcon(group.icon)" alt="" />{{ group.label }}</h4>
            <article v-for="item in group.items" :key="item.id" class="cb__item" :class="{ 'is-off': !item.usable }">
              <ItemSlot as="div" :item="item" />
              <div class="cb__item-text">
                <strong :style="{ color: item.color }">{{ item.name }}</strong>
                <small>{{ item.effect }}</small>
                <small v-if="!item.usable && item.reason" class="cb__item-why">{{ item.reason }}</small>
              </div>
              <RpgButton class="cb__use" variant="gold" size="sm" :disabled="!item.usable" :aria-label="`Utiliser ${item.name}`" @click="useItem(item)">Utiliser</RpgButton>
            </article>
          </template>
        </div>
      </div>

      <div class="cb__info" aria-live="polite">
        <div class="cb__info-text">
          <strong>{{ focused.name }}</strong>
          <small>{{ focused.description }}</small>
        </div>
        <div class="cb__info-chips">
          <span class="rpg-chip" v-tip="'Points d’action'"><img :src="GLYPHS.ap" alt="" />{{ focused.apCost }}</span>
          <span v-if="focused.manaCost" class="rpg-chip" v-tip="'Mana'"><img :src="GLYPHS.mana" alt="" />{{ focused.manaCost }}</span>
          <span v-if="focused.cooldown" class="rpg-chip" v-tip="'Temps de recharge (tours)'"><img :src="GLYPHS.cooldown" alt="" />{{ focused.cooldown }}</span>
          <span v-if="!focused.ready && focused.blocked" class="rpg-chip cb__blocked">{{ focused.blocked }}</span>
        </div>
        <RpgButton v-if="coarse" class="cb__go" variant="gold" size="sm" :disabled="!focused.ready" @click="fire(focused)">Lancer</RpgButton>
      </div>
    </section>

    <section v-else class="cb__bar cb__bar--outro">
      <p>{{ outro === 'victory' ? 'Victoire ! Le butin arrive…' : 'Défaite… repli en cours.' }}</p>
    </section>
  </article>
</template>

<style>
.cb__allies {
  display: grid;
  gap: 3px;
  margin: 4px 0 0;
  padding: 0;
  list-style: none;
}

.cb__ally {
  display: grid;
  grid-template-columns: 18px minmax(0, 1fr) 46px auto;
  align-items: center;
  gap: 5px;
  padding: 2px 6px;
  background: rgba(10, 6, 3, 0.55);
  font-size: 0.82rem;
}

.cb__ally img {
  width: 18px;
  height: 18px;
}

.cb__ally-name {
  overflow: hidden;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cb__ally-hp {
  position: relative;
  display: block;
  height: 6px;
  background: #2a0f0c;
  box-shadow: 0 0 0 1px #000;
}

.cb__ally-hp i {
  position: absolute;
  inset: 0 auto 0 0;
  background: linear-gradient(#ff6e5a, #c42a1e);
}

.cb__ally-state {
  color: var(--text-dim);
}

.cb__ally.is-ready .cb__ally-state {
  color: #a6e3a1;
}

.cb__ally.is-down {
  opacity: 0.75;
}

.cb__ally.is-down .cb__ally-state {
  color: #ff9d8a;
}

.cb__ally-revive {
  grid-column: 1 / -1;
  min-height: 32px;
  border: 0;
  background: var(--gold);
  color: #2f1b0e;
  font: 700 0.85rem/1 var(--font-ui);
  cursor: pointer;
}

.cb__ally-revive:disabled {
  opacity: 0.5;
  cursor: default;
}

.cb__foes {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 4px;
}

.cb__foe {
  display: grid;
  gap: 2px;
  min-width: 88px;
  min-height: 36px;
  padding: 3px 7px;
  border: 0;
  background: rgba(10, 6, 3, 0.55);
  box-shadow: inset 0 0 0 1px rgba(240, 198, 123, 0.25);
  color: var(--text);
  font: 600 0.8rem/1.1 var(--font-ui);
  text-align: left;
  cursor: pointer;
}

.cb__foe.is-selected {
  box-shadow: inset 0 0 0 2px var(--gold-hi);
  color: var(--gold-hi);
}

.cb__foe:focus-visible {
  outline: 2px solid var(--gold-hi);
  outline-offset: 1px;
}

.cb__foe-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cb__waiting {
  color: var(--gold-hi);
}

.cb__timer {
  color: #ffb199;
}

/* écran étroit : l'état d'un allié devient un signe, pour laisser la place à son nom */
@media (max-width: 760px) {
  .cb__ally {
    grid-template-columns: 16px minmax(0, 1fr) 34px 14px;
    gap: 4px;
    padding: 2px 4px;
  }

  .cb__ally img {
    width: 16px;
    height: 16px;
  }

  .cb__ally-state {
    font-size: 0;
  }

  .cb__ally-state::before {
    content: attr(data-short);
    font-size: 0.9rem;
    font-weight: 700;
  }
}

.cb {
  --cb-node: 64px;
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  gap: calc(var(--px-ui) * 4);
  box-sizing: border-box;
  width: min(1180px, calc(100vw - 16px));
  height: min(780px, calc(100dvh - 16px));
  border: calc(var(--px) * 8) solid transparent;
  border-image: var(--img-panel-ornate) 12 fill / calc(var(--px) * 12) / 0 repeat;
  padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 3);
  color: var(--text);
  font-family: var(--font-ui);
  text-align: left;
}

/* ── scène ── */
.cb__stage {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr) auto;
  grid-template-areas:
    'player turn enemy'
    'actors actors actors'
    'say say say';
  gap: calc(var(--px-ui) * 4);
  min-height: 0;
  overflow: hidden;
  padding: calc(var(--px-ui) * 5);
  background-color: #0a0d10;
  background-position: center;
  background-size: cover;
  box-shadow: inset 0 0 0 var(--px-ui) var(--wood-900), inset 0 0 60px rgba(0, 0, 0, 0.7);
  isolation: isolate;
  --cb-floor: 60%;
}

/* décor : mur de pierre, sol de terre battue, lueur des torches */
.cb__stage::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -2;
  background:
    linear-gradient(180deg, transparent 0 var(--cb-floor), #5a3d22 var(--cb-floor), #3a2616 calc(var(--cb-floor) + 4px), #1c1109 82%, #0d0704),
    linear-gradient(180deg, rgba(6, 8, 12, 0.5), rgba(6, 8, 12, 0.86) var(--cb-floor)),
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='32' shape-rendering='crispEdges'%3E%3Crect width='64' height='32' fill='%23272c35'/%3E%3Cpath d='M0 0h64v2H0zM0 16h64v2H0zM0 2h2v14H0zM32 18h2v14h-2z' fill='%2314171c'/%3E%3Cpath d='M2 2h62v1H2zM0 18h32v1H0zM34 18h30v1H34z' fill='%23343b47'/%3E%3C/svg%3E") 0 0 / 128px 64px;
  image-rendering: pixelated;
  pointer-events: none;
}

.cb__stage::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  background:
    radial-gradient(circle at 9% 40%, rgba(255, 160, 70, 0.3), transparent 22%),
    radial-gradient(circle at 91% 40%, rgba(255, 160, 70, 0.3), transparent 22%),
    radial-gradient(ellipse at 50% 100%, rgba(255, 190, 110, 0.22), transparent 58%);
  pointer-events: none;
  animation: cb-flicker 1.6s steps(4) infinite;
}

.cb__torch {
  position: absolute;
  top: 36%;
  z-index: -1;
  width: calc(var(--px-ui) * 16);
  height: calc(var(--px-ui) * 16);
  background: url('../theme/gen/gl-flame.png') center / contain no-repeat;
  image-rendering: pixelated;
  animation: cb-flame 0.5s step-end infinite;
}

.cb__torch::after {
  content: '';
  position: absolute;
  top: 88%;
  left: 38%;
  width: 24%;
  height: 70%;
  background: linear-gradient(90deg, #6b4526, #3a2412);
  box-shadow: 0 0 0 var(--px-ui) #120a05;
}

.cb__torch--left {
  left: calc(9% - var(--px-ui) * 8);
}

.cb__torch--right {
  right: calc(9% - var(--px-ui) * 8);
  animation-delay: -0.25s;
}

.cb__plate {
  display: grid;
  align-content: start;
  gap: calc(var(--px-ui) * 2);
  width: min(100%, 300px);
  box-sizing: border-box;
  border: solid transparent;
  border-width: calc(var(--px-ui) * 4);
  border-image: var(--img-panel-inset) 4 fill / calc(var(--px-ui) * 4) / 0 repeat;
  padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 4) calc(var(--px-ui) * 3);
  transition: filter 160ms steps(3);
}

.cb__plate--player {
  grid-area: player;
}

.cb__plate--enemy {
  grid-area: enemy;
  justify-self: end;
}

.cb__plate.is-active {
  box-shadow: 0 0 0 var(--px-ui) var(--gold), 0 0 16px rgba(255, 190, 80, 0.45);
}

.cb[data-actor='enemy'] .cb__plate.is-active {
  box-shadow: 0 0 0 var(--px-ui) var(--danger), 0 0 16px rgba(230, 90, 60, 0.45);
}

.cb__name {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 3);
  color: var(--gold-hi);
  font-size: 1.05rem;
  line-height: 1.2;
  text-shadow: var(--shadow-text);
  /* un nom long passe sur deux lignes plutôt que d'être coupé */
  overflow-wrap: anywhere;
  text-wrap: balance;
}

.cb__plate--enemy .cb__name {
  color: var(--hp-hi);
}

.cb__name img {
  width: calc(var(--px-ui) * 9);
  height: calc(var(--px-ui) * 9);
  flex: none;
  image-rendering: pixelated;
}

.cb__aps {
  display: flex;
  flex-wrap: wrap;
  gap: calc(var(--px-ui) * 2);
  padding-top: calc(var(--px-ui) * 1);
}

.cb__ap {
  width: calc(var(--px-ui) * 8);
  height: calc(var(--px-ui) * 8);
  background: url('../theme/gen/gl-orb.png') center / contain no-repeat;
  image-rendering: pixelated;
  filter: grayscale(1) brightness(0.35);
  transition: filter 120ms steps(2);
}

.cb__ap.is-on {
  filter: none;
}

.cb__ap--enemy.is-on {
  filter: hue-rotate(150deg) saturate(1.6);
}

.cb__effects {
  display: flex;
  flex-wrap: wrap;
  gap: calc(var(--px-ui) * 2);
}

.cb__effect {
  padding: 0 calc(var(--px-ui) * 3);
  background: var(--wood-800);
  box-shadow: 0 0 0 var(--px-ui) currentColor;
  font-size: 0.82rem;
  font-weight: 700;
  line-height: 1.5;
}

.cb__effect small {
  margin-left: calc(var(--px-ui) * 2);
  font-weight: 600;
  opacity: 0.8;
}

.cb .eff-buff { color: #8fe7ae; }
.cb .eff-debuff { color: #ff9a90; }
.cb .eff-status { color: #d8a0ff; }
.cb .eff-guard { color: #90d0ff; }
.cb .eff-dot { color: #ffbb70; }

/* ── tour en cours ── */
.cb__turn {
  grid-area: turn;
  display: grid;
  justify-items: center;
  align-content: start;
  gap: calc(var(--px-ui) * 3);
  max-width: 320px;
  text-align: center;
}

.cb__turn-pill {
  padding: calc(var(--px-ui) * 1) calc(var(--px-ui) * 8);
  background: var(--gold);
  box-shadow: 0 0 0 var(--px-ui) var(--wood-900), inset var(--px-ui) var(--px-ui) 0 var(--gold-glint);
  color: #3a1d08;
  font: 700 1rem/1.4 var(--font-ui);
  white-space: nowrap;
}

.cb__turn-pill.is-enemy,
.cb__turn-pill.is-loss {
  background: var(--danger);
  box-shadow: 0 0 0 var(--px-ui) #2a0705, inset var(--px-ui) var(--px-ui) 0 #f39a78;
  color: #fff;
}

.cb__turn-pill.is-win {
  background: var(--xp);
  box-shadow: 0 0 0 var(--px-ui) var(--wood-900), inset var(--px-ui) var(--px-ui) 0 var(--xp-hi);
}

.cb.cb .cb__warning,
.cb.cb .cb__hint {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 3);
  margin: 0;
  padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 4);
  background: rgba(60, 10, 8, 0.85);
  box-shadow: 0 0 0 var(--px-ui) var(--danger);
  color: #ffd0c4;
  font-size: 0.9rem;
  font-weight: 700;
  line-height: 1.25;
  text-align: left;
  animation: cb-warn 0.9s steps(2) infinite;
}

.cb.cb .cb__hint {
  background: rgba(10, 30, 60, 0.85);
  box-shadow: 0 0 0 var(--px-ui) var(--mana);
  color: #cfe8ff;
  animation: none;
}

.cb__warning img {
  width: calc(var(--px-ui) * 9);
  height: calc(var(--px-ui) * 9);
  flex: none;
  image-rendering: pixelated;
}

/* ── acteurs ── */
.cb__actors {
  grid-area: actors;
  position: relative;
  display: grid;
  grid-template-columns: 1fr 1fr;
  align-items: end;
  min-height: 0;
  container-type: size;
  /* côté d'un sprite : lu par les acteurs et les effets fournis par le parent */
  --cb-actor: min(74cqh, 42cqw, 300px);
}

.cb__side {
  display: grid;
  justify-items: center;
  align-items: end;
  min-height: 0;
  background: radial-gradient(ellipse calc(var(--cb-actor) * 0.34) calc(var(--cb-actor) * 0.07) at 50% calc(100% - var(--cb-actor) * 0.06), rgba(0, 0, 0, 0.6), transparent);
}

/* ── réplique en cours ── */
.cb__say {
  grid-area: say;
  display: grid;
  gap: calc(var(--px-ui) * 1);
  min-height: 3.1rem;
  align-content: end;
  padding: calc(var(--px-ui) * 3) calc(var(--px-ui) * 26) calc(var(--px-ui) * 3) calc(var(--px-ui) * 5);
  background: rgba(8, 5, 3, 0.72);
  box-shadow: inset 0 0 0 var(--px-ui) var(--wood-900);
  cursor: pointer;
}

.cb.cb .cb__line {
  margin: 0;
  color: var(--text);
  font-size: 1rem;
  font-weight: 600;
  line-height: 1.3;
}

.cb.cb .cb__line--old {
  overflow: hidden;
  color: var(--text-faint);
  font-size: 0.9rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cb__caret {
  display: inline-block;
  width: 0.5em;
  height: 1em;
  margin-left: 2px;
  background: currentColor;
  vertical-align: text-bottom;
  animation: cb-caret 0.7s steps(2) infinite;
}

.cb .log-received { color: var(--hp-hi); }
.cb .log-heal { color: var(--xp-hi); }
.cb .log-crit { color: var(--gold-hi); }
.cb .log-status { color: #d8a0ff; }
.cb .log-buff { color: #90d0ff; }

.cb .cb__log-btn {
  position: absolute;
  right: calc(var(--px-ui) * 7);
  bottom: calc(var(--px-ui) * 7);
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  min-width: 0;
  min-height: 0;
  margin: 0;
  border: 0;
  border-radius: 50%;
  padding: 0;
  background: var(--img-medallion) center / 100% 100% no-repeat;
  box-shadow: none;
  image-rendering: pixelated;
  transform: none;
}

.cb .cb__log-btn.is-active {
  background-image: var(--img-medallion-gold);
}

.cb__log-btn img {
  width: 54%;
  height: 54%;
  image-rendering: pixelated;
}

.cb__log {
  position: absolute;
  inset: calc(var(--px-ui) * 5);
  z-index: 3;
  display: grid;
  border: solid transparent;
  border-width: calc(var(--px-ui) * 6);
  border-image: var(--img-panel-parchment) 12 fill / calc(var(--px-ui) * 12) / 0 repeat;
  padding: calc(var(--px-ui) * 5) calc(var(--px-ui) * 8);
  cursor: pointer;
}

.cb__log-lines {
  display: flex;
  flex-direction: column-reverse;
  gap: calc(var(--px-ui) * 3);
  min-height: 0;
  overflow-y: auto;
}

.cb.cb .cb__log p {
  margin: 0;
  color: var(--ink);
  font-size: 0.95rem;
  font-weight: 600;
  line-height: 1.3;
}

.cb.cb .cb__log .log-received { color: var(--ink-accent); }
.cb.cb .cb__log .log-heal { color: #2f6a1c; }
.cb.cb .cb__log .log-crit { color: #8a4a00; }
.cb.cb .cb__log .log-status { color: #6a2a8a; }
.cb.cb .cb__log .log-buff { color: #1f4f86; }

/* ── barre d'actions ── */
.cb__bar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-areas: 'acts tools' 'info info';
  align-items: center;
  gap: calc(var(--px-ui) * 4) calc(var(--px-ui) * 8);
  padding: 0 calc(var(--px-ui) * 2) calc(var(--px-ui) * 1);
}

.cb.is-waiting .cb__acts,
.cb.is-waiting .cb__tools .cb__act {
  filter: saturate(0.4) brightness(0.8);
}

.cb__acts {
  grid-area: acts;
  display: flex;
  flex-wrap: wrap;
  gap: calc(var(--px-ui) * 3) calc(var(--px-ui) * 5);
}

.cb__tools {
  grid-area: tools;
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 5);
}

.cb .cb__act {
  position: relative;
  display: grid;
  justify-items: center;
  gap: calc(var(--px-ui) * 1);
  min-width: 0;
  min-height: 0;
  margin: 0;
  border: 0;
  border-radius: 0;
  padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 2) calc(var(--px-ui) * 1);
  background: none;
  box-shadow: none;
  color: var(--text);
  cursor: pointer;
  transform: none;
}

.cb .cb__act:hover {
  background: none;
  transform: none;
}

.cb .cb__act[aria-disabled='true'] {
  cursor: default;
}

.cb .cb__act.is-focus {
  background: rgba(255, 210, 110, 0.12);
  box-shadow: inset 0 0 0 var(--px-ui) var(--gold-lo);
}

.cb .cb__act:focus-visible {
  outline: var(--px-ui) solid var(--gold-glint);
  outline-offset: 0;
}

.cb__act .rpg-node {
  --node: var(--cb-node);
}

.cb__act.is-ready:hover .rpg-node,
.cb__act.is-ready.is-focus .rpg-node {
  filter: brightness(1.2) drop-shadow(0 0 6px rgba(255, 210, 110, 0.8));
}

.cb__act:active.is-ready .rpg-node {
  scale: 0.92;
}

.cb__cd {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: rgba(8, 5, 3, 0.62);
  color: #fff;
  font: 700 1.3rem/1 var(--font-ui);
  text-shadow: 0 2px 0 #000;
}

.cb__key {
  position: absolute;
  top: 0;
  left: 0;
  min-width: 1.2em;
  padding: 0 calc(var(--px-ui) * 1.5);
  background: var(--wood-900);
  box-shadow: 0 0 0 var(--px-ui) var(--wood-500);
  color: var(--text-dim);
  font: 700 0.82rem/1.4 var(--font-ui);
  text-align: center;
}

.cb__costs {
  display: flex;
  gap: calc(var(--px-ui) * 3);
  min-height: 1.1rem;
}

.cb__cost {
  display: inline-flex;
  align-items: center;
  gap: calc(var(--px-ui) * 1);
  color: var(--text-dim);
  font: 700 0.86rem/1.1 var(--font-ui);
  font-style: normal;
}

.cb__cost img {
  width: calc(var(--px-ui) * 6);
  height: calc(var(--px-ui) * 6);
  image-rendering: pixelated;
}

.cb__act--flee .rpg-node.is-on {
  background-image: var(--img-medallion);
}

.cb__end {
  display: inline-flex;
}

.cb__end.is-urgent .rpg-btn {
  animation: cb-urgent 1.1s steps(4) infinite;
}

.cb .is-tuto {
  outline: var(--px-ui) solid var(--gold-glint);
  outline-offset: calc(var(--px-ui) * 2);
  box-shadow: 0 0 0 calc(var(--px-ui) * 4) rgba(255, 212, 92, 0.25), 0 0 18px rgba(255, 212, 92, 0.7);
  animation: cb-tuto 1.1s steps(4) infinite;
}

/* ── bandeau d'information / sac ── */
.cb__info {
  grid-area: info;
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 6);
  min-height: 3.4rem;
  box-sizing: border-box;
  padding: calc(var(--px-ui) * 3) calc(var(--px-ui) * 5);
  background: rgba(10, 6, 3, 0.5);
  box-shadow: inset 0 0 0 var(--px-ui) var(--wood-900);
}

.cb__info-text {
  display: grid;
  flex: 1 1 auto;
  min-width: 0;
  line-height: 1.25;
}

.cb__info-text strong {
  color: var(--gold-hi);
  font-size: 1.02rem;
}

.cb__info-text small {
  color: var(--text-dim);
  font-size: 0.95rem;
}

.cb__info-chips {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: calc(var(--px-ui) * 3);
}

.cb__blocked.rpg-chip {
  color: var(--hp-hi);
}

/* ── sac : volet posé au-dessus de la barre d'actions ── */
.cb__bar {
  position: relative;
}

.cb__bag {
  position: absolute;
  right: 0;
  bottom: calc(100% + var(--px-ui) * 3);
  left: 0;
  z-index: 6;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  gap: calc(var(--px-ui) * 4);
  max-height: min(62dvh, 460px);
  box-sizing: border-box;
  border: calc(var(--px-ui) * 6) solid transparent;
  border-image: var(--img-panel-wood) 8 fill / calc(var(--px-ui) * 8) / 0 repeat;
  padding: calc(var(--px-ui) * 3) calc(var(--px-ui) * 4) calc(var(--px-ui) * 4);
  filter: drop-shadow(0 calc(var(--px-ui) * -3) 0 rgba(0, 0, 0, 0.45));
  animation: cb-bag-in 0.14s steps(4) 1;
}

.cb__bag-head {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 6);
}

.cb.cb .cb__bag-head h3 {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  gap: calc(var(--px-ui) * 4);
  margin: 0;
  color: var(--gold-hi);
  font: 700 1.5rem/1.15 var(--font-heading);
  letter-spacing: 0.02em;
  text-shadow: var(--shadow-text);
}

.cb__bag-head h3 img {
  width: calc(var(--px-ui) * 14);
  height: calc(var(--px-ui) * 14);
  object-fit: contain;
}

.cb__bag-head .rpg-modal__close.rpg-modal__close {
  position: static;
  flex: none;
}

.cb__bag-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(19rem, 100%), 1fr));
  align-content: start;
  gap: calc(var(--px-ui) * 4);
  min-height: 0;
  overflow-y: auto;
  padding: var(--px-ui);
}

.cb.cb .cb__bag-group {
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 3);
  margin: calc(var(--px-ui) * 2) 0 0;
  color: var(--text-dim);
  font: 700 0.9rem/1.2 var(--font-ui);
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.cb.cb .cb__bag-group:first-child {
  margin-top: 0;
}

.cb__bag-group img {
  width: calc(var(--px-ui) * 10);
  height: calc(var(--px-ui) * 10);
  object-fit: contain;
}

.cb__bag-group::after {
  content: '';
  flex: 1 1 auto;
  height: var(--px-ui);
  background: var(--wood-600, rgba(255, 203, 115, 0.25));
  opacity: 0.6;
}

/* une carte par objet : grande icône, nom, effet, bouton */
.cb__item {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: calc(var(--px-ui) * 5);
  padding: calc(var(--px-ui) * 3) calc(var(--px-ui) * 4);
  background: rgba(10, 6, 3, 0.55);
  box-shadow: inset 0 0 0 var(--px-ui) var(--wood-900), inset 0 0 0 calc(var(--px-ui) * 2) rgba(255, 203, 115, 0.12);
}

.cb__item .rpg-slot {
  width: 72px;
}

.cb__item-text {
  display: grid;
  gap: calc(var(--px-ui) * 1);
  min-width: 0;
  line-height: 1.2;
}

.cb__item-text strong {
  font-size: 1.05rem;
  text-shadow: var(--shadow-text);
}

.cb__item-text small {
  color: var(--text-dim);
  font-size: 0.95rem;
}

.cb__item-text .cb__item-why {
  color: var(--hp-hi);
}

.cb__item.is-off .rpg-slot,
.cb__item.is-off .cb__item-text strong {
  filter: grayscale(0.7);
  opacity: 0.7;
}

@media (max-width: 760px), (max-height: 520px) {
  /* petit écran : le sac devient un volet ancré en bas, par-dessus la barre */
  .cb__bag {
    position: fixed;
    right: calc(var(--px-ui) * 3 + env(safe-area-inset-right, 0px));
    bottom: calc(var(--px-ui) * 3 + env(safe-area-inset-bottom, 0px));
    left: calc(var(--px-ui) * 3 + env(safe-area-inset-left, 0px));
    max-height: calc(100dvh - var(--px-ui) * 6);
    border-width: calc(var(--px-ui) * 5);
    padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 2) calc(var(--px-ui) * 3);
  }

  .cb.cb .cb__bag-head h3 {
    font-size: 1.3rem;
  }

  .cb__item {
    gap: calc(var(--px-ui) * 4);
    padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 3);
  }

  .cb__item .rpg-slot {
    width: 54px;
  }
}

@keyframes cb-bag-in {
  0% { translate: 0 calc(var(--px-ui) * 6); opacity: 0; }
  100% { translate: 0 0; opacity: 1; }
}

.cb__bar--outro {
  display: block;
  padding: calc(var(--px-ui) * 6);
  text-align: center;
}

.cb.cb .cb__bar--outro p {
  margin: 0;
  color: var(--gold-hi);
  font: 700 1.6rem/1.2 var(--font-heading);
}

@keyframes cb-flicker {
  50% { opacity: 0.82; }
}

@keyframes cb-flame {
  0% { transform: none; }
  50% { transform: scaleX(-1) translateY(calc(var(--px-ui) * -1)); }
  100% { transform: none; }
}

@keyframes cb-caret {
  50% { opacity: 0; }
}

@keyframes cb-warn {
  50% { filter: brightness(1.35); }
}

@keyframes cb-urgent {
  50% { filter: brightness(1.25) drop-shadow(0 0 8px rgba(255, 210, 110, 0.9)); }
}

@keyframes cb-tuto {
  50% { outline-color: rgba(255, 212, 92, 0.45); }
}

/* ── téléphone ── */
@media (max-width: 760px) {
  .cb {
    --cb-node: 52px;
    width: 100vw;
    height: 100dvh;
    border-width: calc(var(--px) * 5);
    gap: calc(var(--px-ui) * 3);
    padding: calc(var(--px-ui) * 1);
  }

  .cb__stage {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    grid-template-rows: auto auto minmax(0, 1fr) auto;
    grid-template-areas:
      'player enemy'
      'turn turn'
      'actors actors'
      'say say';
    gap: calc(var(--px-ui) * 3);
    padding: calc(var(--px-ui) * 3);
  }

  .cb__plate {
    width: 100%;
    padding: calc(var(--px-ui) * 1) calc(var(--px-ui) * 3) calc(var(--px-ui) * 2);
  }

  .cb__name {
    font-size: 0.95rem;
  }

  .cb__ap {
    width: calc(var(--px-ui) * 6);
    height: calc(var(--px-ui) * 6);
  }

  .cb__turn {
    max-width: none;
  }

  .cb__bar {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: 'info' 'acts' 'tools';
    gap: calc(var(--px-ui) * 3);
  }

  .cb__acts {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(calc(var(--cb-node) + 12px), 1fr));
    justify-items: center;
  }

  .cb__tools {
    justify-content: space-between;
  }

  .cb__end {
    flex: 1 1 auto;
    justify-content: flex-end;
  }

  .cb__key {
    display: none;
  }

  .cb__info {
    flex-wrap: wrap;
    gap: calc(var(--px-ui) * 3) calc(var(--px-ui) * 5);
    min-height: 4.6rem;
  }

  .cb__info-text {
    flex-basis: 100%;
  }

  .cb__info-chips {
    flex: 1 1 auto;
    justify-content: flex-start;
  }

  .cb__say {
    padding-right: calc(var(--px-ui) * 26);
  }

  .cb.cb .cb__line {
    font-size: 0.95rem;
  }
}

/* ── téléphone en paysage : scène à gauche, actions à droite ── */
@media (max-height: 520px) and (min-width: 600px) {
  .cb {
    --cb-node: 44px;
    grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    width: 100vw;
    height: 100dvh;
    border-width: calc(var(--px) * 5);
    padding: calc(var(--px-ui) * 1);
  }

  .cb__stage {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    grid-template-rows: auto auto minmax(0, 1fr) auto;
    grid-template-areas:
      'player enemy'
      'turn turn'
      'actors actors'
      'say say';
    gap: calc(var(--px-ui) * 2);
    padding: calc(var(--px-ui) * 3);
  }

  .cb__plate {
    width: 100%;
    padding-block: 0 calc(var(--px-ui) * 1);
  }

  .cb__turn {
    max-width: none;
  }

  .cb__say {
    min-height: 0;
  }

  .cb.cb .cb__line--old {
    display: none;
  }

  .cb__bar {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr) auto;
    grid-template-areas: 'info' 'acts' 'tools';
    align-content: stretch;
    gap: calc(var(--px-ui) * 3);
    min-height: 0;
    overflow-y: auto;
  }

  .cb__acts {
    align-content: start;
  }

  .cb__tools {
    justify-content: space-between;
  }

  .cb__key {
    display: none;
  }

  .cb__info {
    flex-wrap: wrap;
    gap: calc(var(--px-ui) * 2) calc(var(--px-ui) * 4);
  }

  .cb__info-text {
    flex-basis: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .cb__stage::after,
  .cb__torch,
  .cb.cb .cb__warning,
  .cb__end.is-urgent .rpg-btn,
  .cb .is-tuto,
  .cb__caret {
    animation: none;
  }
}
</style>
