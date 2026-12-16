<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { playSfx } from '../audio/sfx'

/**
 * La discussion du groupe, à plusieurs : un petit bouton flottant, visible sur tous les écrans du
 * jeu (exploration, campement, combat, spectateur). Fermée, les messages des autres passent un
 * instant à côté du bouton ; ouverte, on lit les derniers messages et on écrit.
 *
 * Le composant n'envoie rien lui-même : il émet `send` avec le texte, et affiche `messages` — ceux
 * que la partie garde (les mêmes chez tous les joueurs).
 *
 *   messages : [{ seq, pid, name, text, at }]   du plus ancien au plus récent
 *   me       : l'identifiant du joueur de cet appareil
 *   open     : v-model — la fenêtre de discussion est ouverte
 */
const props = defineProps({
  messages: { type: Array, default: () => [] },
  me: { type: String, default: '' },
  open: { type: Boolean, default: false },
  /** Longueur maximale d'un message (celle que le moteur accepte). */
  maxLength: { type: Number, default: 200 },
  /** Identifiants des joueurs, dans l'ordre de la campagne : chacun garde sa couleur. */
  order: { type: Array, default: () => [] },
})

const emit = defineEmits(['update:open', 'send'])

const NAME_COLORS = ['#f2c14e', '#7fd4ff', '#d3a5ff', '#9be08a']
const TOAST_MS = 6500

const draft = ref('')
const inputRef = ref(null)
const listRef = ref(null)
/** Le dernier message vu : au-delà, c'est « non lu » tant que la fenêtre est fermée. */
const seen = ref(props.messages.at(-1)?.seq ?? 0)
const toasts = ref([])
const timers = new Set()

const colorOf = (pid) => NAME_COLORS[Math.max(0, props.order.indexOf(pid)) % NAME_COLORS.length]
const unread = computed(() => (props.open ? 0 : props.messages.filter((message) => message.seq > seen.value && message.pid !== props.me).length))

function scrollToEnd() {
  nextTick(() => {
    const list = listRef.value
    if (list) list.scrollTop = list.scrollHeight
  })
}

function later(callback, ms) {
  const timer = window.setTimeout(() => {
    timers.delete(timer)
    callback()
  }, ms)
  timers.add(timer)
}

watch(
  () => props.messages.at(-1)?.seq ?? 0,
  (last, before) => {
    if (last < before) {
      // l'hôte a rechargé la partie : la discussion repart de zéro
      seen.value = last
      toasts.value = []
      return
    }
    const fresh = props.messages.filter((message) => message.seq > before)
    if (props.open) {
      seen.value = last
      scrollToEnd()
      return
    }
    const others = fresh.filter((message) => message.pid !== props.me)
    if (!others.length) {
      seen.value = last
      return
    }
    playSfx('tick')
    for (const message of others) {
      toasts.value = [...toasts.value, message].slice(-3)
      later(() => {
        toasts.value = toasts.value.filter((entry) => entry.seq !== message.seq)
      }, TOAST_MS)
    }
  },
)

watch(
  () => props.open,
  (open) => {
    if (!open) return
    seen.value = props.messages.at(-1)?.seq ?? 0
    toasts.value = []
    scrollToEnd()
    nextTick(() => inputRef.value?.focus({ preventScroll: true }))
  },
)

onBeforeUnmount(() => {
  for (const timer of timers) window.clearTimeout(timer)
})

function toggle() {
  emit('update:open', !props.open)
}

function close() {
  inputRef.value?.blur()
  emit('update:open', false)
}

function send() {
  const text = draft.value.replace(/\s+/g, ' ').trim()
  if (!text) return
  emit('send', text)
  draft.value = ''
  inputRef.value?.focus({ preventScroll: true })
}

function onInputKey(event) {
  // les touches tapées ici ne sont pas des raccourcis du jeu
  event.stopPropagation()
  if (event.key === 'Escape') {
    event.preventDefault()
    close()
  }
}
</script>

<template>
  <div class="chat" :class="{ 'is-open': open }">
    <!-- fermée : les messages des autres passent un instant -->
    <TransitionGroup v-if="!open" tag="ul" name="chat-toast" class="chat__toasts" aria-live="polite">
      <li v-for="toast in toasts" :key="toast.seq" class="chat__toast">
        <b :style="{ color: colorOf(toast.pid) }">{{ toast.name }}</b>
        <span>{{ toast.text }}</span>
      </li>
    </TransitionGroup>

    <button
      type="button"
      class="chat__launcher"
      :class="{ 'has-unread': unread > 0 }"
      :aria-label="unread ? `Discussion : ${unread} message${unread > 1 ? 's' : ''} non lu${unread > 1 ? 's' : ''}` : 'Discussion du groupe (Entrée)'"
      :aria-expanded="open"
      v-tip="open ? '' : 'Discussion (Entrée)'"
      @click="toggle"
    >
      <!-- une bulle au pixel -->
      <svg class="chat__icon" viewBox="0 0 16 16" aria-hidden="true" shape-rendering="crispEdges">
        <path fill="#1a0f08" d="M2 2h12v1h1v8h-1v1H8v1H7v1H6v1H4v-3H2v-1H1V3h1z" />
        <path fill="#f6e2b0" d="M2 3h12v8H7v1H6v1H5v-2H2z" />
        <path fill="#c9a765" d="M2 10h3v1H2zM13 3h1v8h-1z" />
        <path fill="#1a0f08" d="M4 5h8v1H4zM4 7h6v1H4z" />
      </svg>
      <span v-if="unread" class="chat__badge" aria-hidden="true">{{ unread > 9 ? '9+' : unread }}</span>
    </button>

    <section v-if="open" class="chat__panel" role="dialog" aria-label="Discussion du groupe">
      <header class="chat__head">
        <h3>Discussion</h3>
        <button type="button" class="rpg-modal__close chat__close" aria-label="Fermer la discussion" @click="close"></button>
      </header>
      <ol ref="listRef" class="chat__list" aria-live="polite">
        <li v-for="message in messages" :key="message.seq" class="chat__line" :class="{ 'is-mine': message.pid === me }">
          <b :style="{ color: colorOf(message.pid) }">{{ message.pid === me ? 'Toi' : message.name }}</b>
          <span class="chat__text">{{ message.text }}</span>
          <time v-if="message.at" class="chat__time">{{ message.at }}</time>
        </li>
        <li v-if="!messages.length" class="chat__empty">Personne n’a encore rien dit. Écris au groupe ci-dessous.</li>
      </ol>
      <form class="chat__form" @submit.prevent="send">
        <input
          ref="inputRef"
          v-model="draft"
          class="rpg-input chat__input"
          type="text"
          :maxlength="maxLength"
          placeholder="Écrire au groupe…"
          aria-label="Ton message"
          autocomplete="off"
          autocapitalize="sentences"
          enterkeyhint="send"
          @keydown="onInputKey"
        />
        <button type="submit" class="chat__send" :disabled="!draft.trim()">Envoyer</button>
      </form>
    </section>
  </div>
</template>

<style>
/* au-dessus de tout, combat compris : on se parle surtout quand ça chauffe */
.chat {
  --chat-z: 170;
  position: fixed;
  top: 50%;
  left: 14px;
  z-index: var(--chat-z);
  width: 0;
  height: 0;
  font-family: var(--font-ui);
}

.chat__launcher {
  position: absolute;
  top: -22px;
  left: 0;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  margin: 0;
  border: 0;
  border-radius: 0;
  padding: 0;
  background: rgba(20, 12, 6, 0.82);
  box-shadow: 0 0 0 var(--px-ui) var(--gold-lo), 0 0 0 calc(var(--px-ui) * 2) #000;
  cursor: pointer;
  opacity: 0.72;
  transition: opacity 120ms steps(3);
}

.chat__launcher:hover,
.chat__launcher:focus-visible,
.chat.is-open .chat__launcher,
.chat__launcher.has-unread {
  opacity: 1;
}

.chat__launcher:focus-visible {
  outline: var(--px-ui) solid var(--gold-glint);
  outline-offset: 2px;
}

.chat__launcher.has-unread {
  box-shadow: 0 0 0 var(--px-ui) var(--gold), 0 0 0 calc(var(--px-ui) * 2) #000, 0 0 14px rgba(255, 200, 90, 0.6);
  animation: chat-nudge 1.2s steps(6) infinite;
}

.chat__icon {
  width: 28px;
  height: 28px;
  image-rendering: pixelated;
}

.chat__badge {
  position: absolute;
  top: -8px;
  right: -8px;
  min-width: 20px;
  padding: 1px 4px;
  box-sizing: border-box;
  background: var(--hp-hi, #d5443a);
  box-shadow: 0 0 0 var(--px-ui) #000;
  color: #fff;
  font-size: 0.82rem;
  font-weight: 700;
  line-height: 1.25;
  text-align: center;
}

/* les messages qui passent, à droite du bouton */
.chat .chat__toasts {
  position: absolute;
  top: -22px;
  left: 56px;
  display: grid;
  gap: 4px;
  width: min(420px, calc(100vw - 86px));
  margin: 0;
  padding: 0;
  list-style: none;
  pointer-events: none;
}

.chat__toast {
  justify-self: start;
  max-width: 100%;
  padding: 4px 10px;
  box-sizing: border-box;
  background: rgba(12, 8, 5, 0.9);
  box-shadow: 0 0 0 var(--px-ui) var(--wood-900);
  color: var(--text);
  font-size: 0.95rem;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.chat__toast b {
  margin-right: 0.4em;
}

/* un long message ne recouvre pas l'écran : trois lignes, la suite se lit en ouvrant la discussion */
.chat__toast {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.chat-toast-enter-active,
.chat-toast-leave-active {
  transition: opacity 200ms steps(4), translate 200ms steps(4);
}

.chat-toast-enter-from,
.chat-toast-leave-to {
  opacity: 0;
  translate: -8px 0;
}

/* la fenêtre : à droite du bouton, centrée sur lui */
.chat__panel {
  position: absolute;
  top: 0;
  left: 56px;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  gap: calc(var(--px-ui) * 3);
  box-sizing: border-box;
  width: min(360px, calc(100vw - 86px));
  height: min(430px, calc(100dvh - 40px));
  padding: calc(var(--px-ui) * 4);
  background: rgba(18, 11, 6, 0.97);
  box-shadow: 0 0 0 var(--px-ui) var(--gold-lo), 0 0 0 calc(var(--px-ui) * 2) #000, 0 calc(var(--px-ui) * 6) 0 rgba(0, 0, 0, 0.45);
  color: var(--text);
  translate: 0 -50%;
}

.chat__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

/* le sceau de fermeture reste dans l'en-tête : au bord de l'écran, il ne dépasse pas */
.chat .chat__close.chat__close {
  position: static;
  flex: none;
  width: 36px;
  height: 36px;
}

.chat .chat__head h3 {
  margin: 0;
  color: var(--gold-hi);
  font: 700 1.05rem/1.2 var(--font-heading);
}

.chat .chat__list {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-height: 0;
  margin: 0;
  padding: calc(var(--px-ui) * 3);
  overflow-y: auto;
  background: rgba(0, 0, 0, 0.35);
  box-shadow: inset 0 0 0 var(--px-ui) var(--wood-900);
  list-style: none;
  scrollbar-width: thin;
}

.chat__line {
  font-size: 0.95rem;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.chat__line b {
  margin-right: 0.4em;
}

.chat__line.is-mine .chat__text {
  color: var(--text-dim);
}

.chat__time {
  margin-left: 0.5em;
  color: var(--text-faint);
  font-size: 0.8rem;
  white-space: nowrap;
}

.chat__empty {
  margin: auto 0;
  color: var(--text-dim);
  font-size: 0.92rem;
  text-align: center;
}

.chat__form {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: calc(var(--px-ui) * 3);
}

.chat .chat__input {
  min-width: 0;
  min-height: 44px;
  font-size: 1rem;
}

.chat__send {
  min-height: 44px;
  margin: 0;
  border: 0;
  border-radius: 0;
  padding: 0 calc(var(--px-ui) * 6);
  background: linear-gradient(#f2c14e, #c98a1b);
  box-shadow: 0 0 0 var(--px-ui) #000, inset 0 calc(var(--px-ui) * -2) 0 rgba(0, 0, 0, 0.25);
  color: #2a1706;
  font: 700 0.95rem/1 var(--font-ui);
  cursor: pointer;
}

.chat__send:disabled {
  filter: grayscale(0.8);
  opacity: 0.55;
  cursor: default;
}

.chat__send:focus-visible {
  outline: var(--px-ui) solid var(--gold-glint);
  outline-offset: 2px;
}

@keyframes chat-nudge {
  0%, 70%, 100% { translate: 0 0; }
  80% { translate: 0 -3px; }
  90% { translate: 0 1px; }
}

/*
 * Téléphone : le bouton sur le bord droit, à mi-hauteur ; les messages qui passent et la fenêtre en
 * haut de l'écran (le clavier du téléphone monte par le bas : en haut, rien n'est caché).
 */
@media (max-width: 760px), (max-height: 520px) and (min-width: 600px) {
  .chat {
    top: 44%;
    right: 6px;
    left: auto;
  }

  .chat__launcher {
    right: 0;
    left: auto;
    width: 40px;
    height: 40px;
  }

  .chat__icon {
    width: 24px;
    height: 24px;
  }

  /* les messages qui passent : à gauche du bouton, à mi-hauteur — là où l'écran de combat n'écrit rien */
  .chat .chat__toasts {
    top: -20px;
    right: 48px;
    left: auto;
    width: min(300px, calc(100vw - 64px));
  }

  .chat__toast {
    justify-self: end;
  }

  .chat-toast-enter-from,
  .chat-toast-leave-to {
    translate: 8px 0;
  }

  /* ouverte, la fenêtre a son bouton de fermeture : la bulle s'efface */
  .chat.is-open .chat__launcher {
    display: none;
  }

  .chat__panel {
    position: fixed;
    top: calc(6px + env(safe-area-inset-top, 0px));
    right: 6px;
    left: 6px;
    width: auto;
    height: min(46dvh, 380px);
    translate: none;
  }
}

/* téléphone couché : la fenêtre prend la moitié gauche, sur toute la hauteur utile */
@media (max-height: 520px) and (min-width: 600px) {
  .chat__panel {
    right: auto;
    width: min(56vw, 420px);
    height: calc(100dvh - 12px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .chat__launcher.has-unread {
    animation: none;
  }

  .chat-toast-enter-active,
  .chat-toast-leave-active {
    transition: none;
  }
}
@media (max-width: 1100px) and (orientation: landscape) and (max-height: 520px) {
  .chat.chat--explore {
    left: auto;
    right: calc(74px + env(safe-area-inset-right));
    top: 46%;
  }
}
</style>
