/**
 * Directive `v-tip="'texte'"` : infobulle parchemin, remplace l'attribut `title`
 * natif. Apparaît au survol, au focus clavier/manette et à l'appui tactile.
 * Une seule bulle est partagée par toute l'application.
 */
const SHOW_DELAY = 280
const TOUCH_HIDE_DELAY = 1800

let bubble = null
let owner = null
let showTimer = null
let hideTimer = null

function ensureBubble() {
  if (bubble) return bubble
  bubble = document.createElement('div')
  bubble.className = 'rpg-tip'
  bubble.setAttribute('role', 'tooltip')
  bubble.id = 'rpg-tip'
  document.body.appendChild(bubble)
  return bubble
}

function place(el) {
  const tip = ensureBubble()
  const rect = el.getBoundingClientRect()
  const margin = 8
  tip.style.left = '0px'
  tip.style.top = '0px'
  const { width, height } = tip.getBoundingClientRect()
  let top = rect.top - height - margin
  const below = top < margin
  if (below) top = rect.bottom + margin
  const left = Math.min(window.innerWidth - width - margin, Math.max(margin, rect.left + rect.width / 2 - width / 2))
  tip.style.left = `${Math.round(left)}px`
  tip.style.top = `${Math.round(top)}px`
  tip.classList.toggle('rpg-tip--below', below)
}

function show(el) {
  const text = el.__rpgTip
  if (!text) return
  clearTimeout(hideTimer)
  const tip = ensureBubble()
  tip.textContent = text
  owner = el
  place(el)
  tip.classList.add('is-visible')
}

function hide(el) {
  clearTimeout(showTimer)
  clearTimeout(hideTimer)
  if (el && owner !== el) return
  owner = null
  bubble?.classList.remove('is-visible')
}

function onEnter(event) {
  const el = event.currentTarget
  clearTimeout(showTimer)
  if (event.pointerType === 'touch') {
    show(el)
    hideTimer = setTimeout(() => hide(el), TOUCH_HIDE_DELAY)
  } else {
    showTimer = setTimeout(() => show(el), SHOW_DELAY)
  }
}

function onLeave(event) {
  if (event.pointerType === 'touch') return
  hide(event.currentTarget)
}

function onFocus(event) {
  const el = event.currentTarget
  if (el.matches(':focus-visible') || document.documentElement.classList.contains('using-gamepad')) show(el)
}

const onBlur = (event) => hide(event.currentTarget)

function setText(el, value) {
  const text = value == null || value === false ? '' : String(value)
  el.__rpgTip = text
  // nom accessible pour les contrôles sans libellé visible
  if (text && !el.textContent.trim() && !el.hasAttribute('aria-label')) {
    el.setAttribute('aria-label', text)
    el.__rpgTipLabel = true
  } else if (el.__rpgTipLabel) {
    if (text) el.setAttribute('aria-label', text)
    else el.removeAttribute('aria-label')
  }
  if (owner === el) {
    if (text) show(el)
    else hide(el)
  }
}

export const vTip = {
  mounted(el, binding) {
    setText(el, binding.value)
    el.addEventListener('pointerenter', onEnter)
    el.addEventListener('pointerleave', onLeave)
    el.addEventListener('pointerdown', onLeave)
    el.addEventListener('focus', onFocus)
    el.addEventListener('blur', onBlur)
  },
  updated(el, binding) {
    if (binding.value !== binding.oldValue) setText(el, binding.value)
  },
  beforeUnmount(el) {
    hide(el)
    el.removeEventListener('pointerenter', onEnter)
    el.removeEventListener('pointerleave', onLeave)
    el.removeEventListener('pointerdown', onLeave)
    el.removeEventListener('focus', onFocus)
    el.removeEventListener('blur', onBlur)
  },
}
