<script setup>
import { computed, nextTick, onBeforeUnmount, reactive, ref, useId, watch } from 'vue'

/**
 * Liste déroulante 100 % custom : le choix se déroule comme un parchemin.
 * Clavier : ↑ ↓ Début Fin, Entrée/Espace pour valider, Échap pour fermer,
 * saisie d'une lettre pour sauter à l'option correspondante.
 *
 * options : [{ value, label, icon?, hint?, disabled? }]
 */
defineOptions({ inheritAttrs: false })

const model = defineModel({ type: [String, Number, Boolean, null], default: null })
const props = defineProps({
  options: { type: Array, required: true },
  placeholder: { type: String, default: '—' },
  label: { type: String, default: '' },
  disabled: { type: Boolean, default: false },
  maxHeight: { type: Number, default: 320 },
})

const uid = useId()
const listId = `${uid}-list`
const optionId = (index) => `${uid}-opt-${index}`

const open = ref(false)
const activeIndex = ref(-1)
const triggerRef = ref(null)
const popRef = ref(null)
const pos = reactive({ left: 0, top: null, bottom: null, width: 0, room: 320, up: false })

const selectedIndex = computed(() => props.options.findIndex((entry) => entry.value === model.value))
const selected = computed(() => props.options[selectedIndex.value] ?? null)

const popStyle = computed(() => ({
  left: `${pos.left}px`,
  width: `${pos.width}px`,
  top: pos.top == null ? 'auto' : `${pos.top}px`,
  bottom: pos.bottom == null ? 'auto' : `${pos.bottom}px`,
  '--room': `${Math.min(props.maxHeight, pos.room)}px`,
}))

function place() {
  const el = triggerRef.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  const gap = 4
  const margin = 12
  const below = window.innerHeight - rect.bottom - gap - margin
  const above = rect.top - gap - margin
  const wanted = Math.min(props.maxHeight, props.options.length * 44 + 40)
  pos.up = below < Math.min(wanted, 160) && above > below
  pos.room = Math.max(96, (pos.up ? above : below) - 28)
  pos.width = Math.max(rect.width, 160)
  pos.left = Math.max(margin, Math.min(rect.left, window.innerWidth - pos.width - margin))
  if (pos.up) {
    pos.top = null
    pos.bottom = window.innerHeight - rect.top + gap
  } else {
    pos.top = rect.bottom + gap
    pos.bottom = null
  }
}

function onOutsidePointer(event) {
  const target = event.target
  if (triggerRef.value?.contains(target) || popRef.value?.contains(target)) return
  close()
}

function onViewportChange(event) {
  // le défilement interne de la liste ne doit pas la refermer
  if (event?.type === 'scroll' && popRef.value?.contains(event.target)) return
  place()
}

function bind() {
  document.addEventListener('pointerdown', onOutsidePointer, true)
  window.addEventListener('resize', onViewportChange)
  window.addEventListener('scroll', onViewportChange, true)
}

function unbind() {
  document.removeEventListener('pointerdown', onOutsidePointer, true)
  window.removeEventListener('resize', onViewportChange)
  window.removeEventListener('scroll', onViewportChange, true)
}

function show() {
  if (props.disabled || open.value) return
  place()
  activeIndex.value = selectedIndex.value >= 0 ? selectedIndex.value : firstEnabled(0, 1)
  open.value = true
  bind()
  nextTick(scrollActiveIntoView)
}

function close({ focus = false } = {}) {
  if (!open.value) return
  open.value = false
  unbind()
  if (focus) triggerRef.value?.focus()
}

function toggle() {
  if (open.value) close()
  else show()
}

function firstEnabled(from, step) {
  const count = props.options.length
  for (let i = 0, index = from; i < count; i += 1, index += step) {
    const wrapped = ((index % count) + count) % count
    if (!props.options[wrapped]?.disabled) return wrapped
  }
  return -1
}

function move(step) {
  if (!props.options.length) return
  const from = activeIndex.value < 0 ? (step > 0 ? 0 : props.options.length - 1) : activeIndex.value + step
  activeIndex.value = firstEnabled(from, step)
  scrollActiveIntoView()
}

function scrollActiveIntoView() {
  if (activeIndex.value < 0) return
  document.getElementById(optionId(activeIndex.value))?.scrollIntoView({ block: 'nearest' })
}

function choose(index) {
  const entry = props.options[index]
  if (!entry || entry.disabled) return
  model.value = entry.value
  close({ focus: true })
}

let typed = ''
let typedTimer = null
function typeahead(char) {
  typed += char.toLowerCase()
  clearTimeout(typedTimer)
  typedTimer = setTimeout(() => {
    typed = ''
  }, 600)
  const match = props.options.findIndex(
    (entry) => !entry.disabled && String(entry.label).toLowerCase().startsWith(typed),
  )
  if (match >= 0) {
    activeIndex.value = match
    if (open.value) scrollActiveIntoView()
    else model.value = props.options[match].value
  }
}

function onKeydown(event) {
  const { key } = event
  if (key === 'ArrowDown' || key === 'ArrowUp') {
    event.preventDefault()
    if (!open.value) show()
    else move(key === 'ArrowDown' ? 1 : -1)
  } else if (key === 'Home' || key === 'End') {
    if (!open.value) return
    event.preventDefault()
    activeIndex.value = key === 'Home' ? firstEnabled(0, 1) : firstEnabled(props.options.length - 1, -1)
    scrollActiveIntoView()
  } else if (key === 'Enter' || key === ' ') {
    event.preventDefault()
    if (open.value) choose(activeIndex.value)
    else show()
  } else if (key === 'Escape') {
    if (!open.value) return
    event.preventDefault()
    event.stopPropagation()
    close({ focus: true })
  } else if (key === 'Tab') {
    close()
  } else if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
    typeahead(key)
  }
}

watch(
  () => props.disabled,
  (value) => {
    if (value) close()
  },
)

onBeforeUnmount(() => {
  unbind()
  clearTimeout(typedTimer)
})
</script>

<template>
  <button
    ref="triggerRef"
    v-bind="$attrs"
    type="button"
    class="rpg-select rpg-well"
    :class="{ 'is-open': open }"
    role="combobox"
    aria-haspopup="listbox"
    :aria-expanded="open"
    :aria-controls="listId"
    :aria-label="label || undefined"
    :aria-activedescendant="open && activeIndex >= 0 ? optionId(activeIndex) : undefined"
    :disabled="disabled"
    @click="toggle"
    @keydown="onKeydown"
  >
    <img v-if="selected?.icon" class="rpg-select__icon" :src="selected.icon" alt="" />
    <span class="rpg-select__value" :class="{ 'is-placeholder': !selected }">
      {{ selected?.label ?? placeholder }}
    </span>
    <span class="rpg-select__chevron" aria-hidden="true"></span>
  </button>

  <Teleport to="body">
    <Transition name="rpg-unroll">
      <div v-if="open" ref="popRef" class="rpg-select__pop" :class="{ 'is-up': pos.up }" :style="popStyle">
        <span class="rpg-select__rod"></span>
        <div class="rpg-select__clip">
          <div class="rpg-select__clip-inner">
            <ul :id="listId" class="rpg-select__sheet" role="listbox" :aria-label="label || undefined">
              <li
                v-for="(entry, index) in options"
                :id="optionId(index)"
                :key="String(entry.value)"
                class="rpg-select__option"
                :class="{
                  'is-active': index === activeIndex,
                  'is-selected': index === selectedIndex,
                  'is-disabled': entry.disabled,
                }"
                role="option"
                :aria-selected="index === selectedIndex"
                :aria-disabled="entry.disabled || undefined"
                @pointermove="!entry.disabled && (activeIndex = index)"
                @click="choose(index)"
              >
                <img v-if="entry.icon" class="rpg-select__icon" :src="entry.icon" alt="" />
                <span class="rpg-select__text">
                  <span>{{ entry.label }}</span>
                  <small v-if="entry.hint">{{ entry.hint }}</small>
                </span>
                <span class="rpg-select__tick" aria-hidden="true"></span>
              </li>
            </ul>
          </div>
        </div>
        <span class="rpg-select__rod"></span>
      </div>
    </Transition>
  </Teleport>
</template>

<style>
.rpg-select.rpg-select {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 4);
  text-align: left;
  cursor: pointer;
  transform: none;
  touch-action: manipulation;
}

.rpg-select.rpg-select:hover:enabled {
  filter: brightness(1.25);
  transform: none;
  background: none;
}

.rpg-select.rpg-select:disabled {
  filter: grayscale(0.8) brightness(0.7);
  cursor: not-allowed;
}

.rpg-select__value {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rpg-select__value.is-placeholder {
  color: var(--text-faint);
}

.rpg-select__icon {
  flex: none;
  width: calc(var(--px-ui) * 10);
  height: calc(var(--px-ui) * 10);
  object-fit: contain;
  image-rendering: pixelated;
}

.rpg-select__chevron {
  flex: none;
  width: calc(var(--px-ui) * 9);
  height: calc(var(--px-ui) * 6);
  background: var(--img-chevron) center / 100% 100% no-repeat;
  transition: rotate 160ms steps(4);
}

.rpg-select.is-open .rpg-select__chevron {
  rotate: 180deg;
}

/* ── Parchemin déroulant ── */
.rpg-select__pop {
  position: fixed;
  z-index: var(--z-popover);
  display: flex;
  flex-direction: column;
  image-rendering: pixelated;
  filter: drop-shadow(0 calc(var(--px-ui) * 3) 0 rgba(0, 0, 0, 0.45));
}

.rpg-select__rod {
  position: relative;
  z-index: 1;
  flex: none;
  height: calc(var(--px-ui) * 8);
  margin: 0 calc(var(--px-ui) * -3);
  border-style: solid;
  border-color: transparent;
  border-width: 0 calc(var(--px-ui) * 7);
  border-image: var(--img-scroll-rod) 0 7 fill / 0 calc(var(--px-ui) * 7) / 0 stretch;
}

.rpg-select__clip {
  display: grid;
  grid-template-rows: 1fr;
  margin: calc(var(--px-ui) * -3) 0;
}

.rpg-select__clip-inner {
  min-height: 0;
  overflow: hidden;
}

.rpg-select__sheet {
  box-sizing: border-box;
  max-height: var(--room);
  margin: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  list-style: none;
  border-style: solid;
  border-color: transparent;
  border-width: calc(var(--px-ui) * 5) calc(var(--px-ui) * 4);
  border-image: var(--img-panel-scroll) 8 fill / calc(var(--px-ui) * 8) / 0 repeat;
  padding: calc(var(--px-ui) * 2) 0;
  color: var(--ink);
  font: 600 1rem/1.2 var(--font-ui);
  scrollbar-color: var(--copper) transparent;
}

.rpg-select__option {
  position: relative;
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 4);
  min-height: 40px;
  box-sizing: border-box;
  padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 5);
  cursor: pointer;
  user-select: none;
}

.rpg-select__option.is-active {
  background: rgba(122, 68, 22, 0.24);
  box-shadow: inset calc(var(--px-ui) * 2) 0 0 var(--ink-accent);
}

.rpg-select__option.is-disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.rpg-select__text {
  flex: 1;
  min-width: 0;
  display: grid;
}

.rpg-select__text small {
  font-weight: 400;
  font-size: 0.78rem;
  color: var(--ink-soft);
}

.rpg-select__tick {
  flex: none;
  width: calc(var(--px-ui) * 9);
  height: calc(var(--px-ui) * 8);
  visibility: hidden;
  background: var(--img-check) center / 100% 100% no-repeat;
  filter: brightness(0.45) sepia(1) saturate(2.4) hue-rotate(-18deg);
}

.rpg-select__option.is-selected .rpg-select__tick {
  visibility: visible;
}

.rpg-unroll-enter-active,
.rpg-unroll-leave-active {
  transition: opacity 80ms linear;
}

.rpg-unroll-enter-active .rpg-select__clip,
.rpg-unroll-leave-active .rpg-select__clip {
  transition: grid-template-rows 220ms steps(8);
}

.rpg-unroll-leave-active .rpg-select__clip {
  transition-duration: 140ms;
}

.rpg-unroll-enter-from .rpg-select__clip,
.rpg-unroll-leave-to .rpg-select__clip {
  grid-template-rows: 0fr;
}

.rpg-unroll-leave-to {
  opacity: 0;
  transition-delay: 100ms;
}
</style>
