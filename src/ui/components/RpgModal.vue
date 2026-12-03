<script setup>
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import RpgPanel from './RpgPanel.vue'

/**
 * Fenêtre modale thémée. Fermeture : sceau de cire, clic sur le voile, Échap.
 * Le focus est placé dans la fenêtre à l'ouverture puis rendu à l'élément d'origine.
 */
const props = defineProps({
  open: { type: Boolean, default: false },
  title: { type: String, default: '' },
  variant: { type: String, default: 'ornate' },
  closable: { type: Boolean, default: true },
  width: { type: String, default: '560px' },
})
const emit = defineEmits(['close'])

const panelRef = ref(null)
let restoreFocus = null

function requestClose() {
  if (props.closable) emit('close')
}

function onKeydown(event) {
  if (event.key !== 'Escape' || event.defaultPrevented) return
  event.preventDefault()
  event.stopPropagation()
  requestClose()
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      restoreFocus = document.activeElement
      window.addEventListener('keydown', onKeydown, true)
      nextTick(() => panelRef.value?.$el?.focus({ preventScroll: true }))
    } else {
      window.removeEventListener('keydown', onKeydown, true)
      restoreFocus?.focus?.({ preventScroll: true })
      restoreFocus = null
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown, true))
</script>

<template>
  <Teleport to="body">
    <Transition name="rpg-modal">
      <div v-if="open" class="rpg-modal" @pointerdown.self="requestClose">
        <RpgPanel
          ref="panelRef"
          tag="article"
          :variant="variant"
          class="rpg-modal__panel"
          role="dialog"
          aria-modal="true"
          :aria-label="title || undefined"
          tabindex="-1"
          :style="{ '--modal-width': width }"
        >
          <template v-if="title" #title>{{ title }}</template>
          <button v-if="closable" type="button" class="rpg-modal__close" aria-label="Fermer" @click="requestClose"></button>
          <div class="rpg-modal__body">
            <slot />
          </div>
          <footer v-if="$slots.actions" class="rpg-modal__actions">
            <slot name="actions" />
          </footer>
        </RpgPanel>
      </div>
    </Transition>
  </Teleport>
</template>

<style>
.rpg-modal {
  position: fixed;
  inset: 0;
  z-index: var(--z-overlay);
  display: grid;
  place-items: center;
  padding: calc(var(--px) * 10) 12px 16px;
  box-sizing: border-box;
  overflow-y: auto;
  background:
    radial-gradient(ellipse at center, rgba(40, 20, 8, 0.55), rgba(0, 0, 0, 0.86));
}

.rpg-modal__panel.rpg-modal__panel {
  width: min(var(--modal-width), 100%);
  max-height: calc(100dvh - var(--px) * 16);
  display: flex;
  flex-direction: column;
  outline: none;
}

.rpg-modal__body {
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.rpg-modal__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: calc(var(--px-ui) * 4);
  margin-top: calc(var(--px-ui) * 6);
}

.rpg-modal__close.rpg-modal__close {
  position: absolute;
  top: calc(var(--px) * -9);
  right: calc(var(--px) * -9);
  z-index: 2;
  width: calc(var(--px-ui) * 16);
  height: calc(var(--px-ui) * 16);
  border: 0;
  border-radius: 50%;
  padding: 0;
  background: var(--img-seal-close) center / 100% 100% no-repeat;
  cursor: pointer;
  image-rendering: pixelated;
  transform: none;
  transition: rotate 160ms steps(4), filter 90ms steps(2);
}

.rpg-modal__close.rpg-modal__close:hover {
  background: var(--img-seal-close) center / 100% 100% no-repeat;
  filter: brightness(1.2);
  rotate: 90deg;
  transform: none;
}

.rpg-modal__close.rpg-modal__close:active {
  scale: 0.9;
}

.rpg-modal-enter-active,
.rpg-modal-leave-active {
  transition: opacity 160ms linear;
}

.rpg-modal-enter-active .rpg-modal__panel {
  animation: rpg-pop-in 200ms steps(5) both;
}

.rpg-modal-enter-from,
.rpg-modal-leave-to {
  opacity: 0;
}
</style>
