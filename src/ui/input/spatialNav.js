/**
 * Navigation spatiale au focus (manette) : déplace le focus vers l'élément
 * interactif le plus proche dans une direction, à l'intérieur d'un conteneur.
 */
const OVERLAYS = [
  '.rpg-select__pop',
  '.rpg-modal',
  '.idm-overlay',
  '.overlay-end',
  '.overlay-combat',
  '.overlay-meta',
].join(', ')

const FOCUSABLE = [
  'button:not(:disabled)',
  'a[href]',
  'input:not(:disabled)',
  '[role="option"]:not([aria-disabled="true"])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

function isVisible(el) {
  return el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'
}

/** Fenêtre/voile au premier plan (le dernier dans le document), ou null. */
export function topOverlay() {
  const all = document.querySelectorAll(OVERLAYS)
  for (let i = all.length - 1; i >= 0; i -= 1) {
    if (isVisible(all[i])) return all[i]
  }
  return null
}

function centerOf(rect) {
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
}

/** Déplace le focus dans `root` selon (dx, dy) ∈ {-1,0,1}. Retourne l'élément ciblé. */
export function moveFocus(root, dx, dy) {
  const items = [...root.querySelectorAll(FOCUSABLE)].filter(isVisible)
  if (!items.length) return null
  const current = root.contains(document.activeElement) && items.includes(document.activeElement)
    ? document.activeElement
    : null
  if (!current) {
    items[0].focus()
    return items[0]
  }
  const from = centerOf(current.getBoundingClientRect())
  let best = null
  let bestScore = Infinity
  for (const el of items) {
    if (el === current) continue
    const to = centerOf(el.getBoundingClientRect())
    const vx = to.x - from.x
    const vy = to.y - from.y
    const along = vx * dx + vy * dy
    if (along < 6) continue
    const across = Math.abs(vx * dy) + Math.abs(vy * dx)
    const score = along + across * 2.5
    if (score < bestScore) {
      bestScore = score
      best = el
    }
  }
  if (best) {
    best.focus()
    best.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  return best
}
