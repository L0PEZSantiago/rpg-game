/**
 * Où se posent la bulle et la fenêtre de la discussion quand le joueur les déplace.
 *
 * L'utilisateur, le 2026-12-16 : « la fenêtre de chat en mobile surtout j'aimerai pouvoir la déplacer à ma
 * guise car parfois elle gêne et bloque la fermeture d'autres menus ». On fait glisser la bulle, ou la
 * fenêtre par son en-tête ; l'une et l'autre restent où on les a posées, d'une partie à l'autre.
 *
 * Une place se garde en parts de l'écran (0 = contre le bord gauche ou haut, 1 = contre le bord droit ou
 * bas), pas en pixels : quand l'écran change de taille (téléphone tourné, clavier qui monte), l'élément
 * reste entier à l'écran, au même endroit en proportion.
 *
 * Fonctions pures : la mise en page vient du composant ChatWidget.
 */

/** Marge gardée entre un élément déplacé et le bord de l'écran, en pixels. */
export const CHAT_EDGE = 6
/** En dessous de ce déplacement du doigt, c'est un appui (ouvrir la discussion), pas un glissement. */
export const CHAT_DRAG_THRESHOLD = 8
/** Écart entre la bulle et ce qui se pose à côté d'elle (fenêtre, messages qui passent). */
export const CHAT_GAP = 12
/** Clé de la place gardée sur l'appareil. */
export const CHAT_PLACES_KEY = 'voile-brise.chat.places'

const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max))
const finite = (value) => typeof value === 'number' && Number.isFinite(value)

/** Le coin haut gauche le plus proche de `place` qui garde l'élément entier à l'écran. */
export function clampPlace(place, size, viewport, edge = CHAT_EDGE) {
  return {
    x: clamp(place.x, edge, viewport.w - size.w - edge),
    y: clamp(place.y, edge, viewport.h - size.h - edge),
  }
}

/** Une place en pixels → en parts de l'écran. */
export function toShare(place, size, viewport, edge = CHAT_EDGE) {
  const at = clampPlace(place, size, viewport, edge)
  const roomX = viewport.w - size.w - edge * 2
  const roomY = viewport.h - size.h - edge * 2
  return {
    fx: roomX > 0 ? (at.x - edge) / roomX : 0,
    fy: roomY > 0 ? (at.y - edge) / roomY : 0,
  }
}

/** Une place en parts de l'écran → en pixels, l'élément entier à l'écran. */
export function fromShare(share, size, viewport, edge = CHAT_EDGE) {
  const roomX = Math.max(0, viewport.w - size.w - edge * 2)
  const roomY = Math.max(0, viewport.h - size.h - edge * 2)
  return {
    x: Math.round(edge + clamp(share.fx, 0, 1) * roomX),
    y: Math.round(edge + clamp(share.fy, 0, 1) * roomY),
  }
}

/**
 * De quel côté de la bulle il y a le plus de place : { side: 'left' | 'right', room, low }.
 * `side` est la moitié d'écran où se trouve la bulle (ce qui l'accompagne se pose de l'autre côté) ;
 * `room` la largeur libre de cet autre côté ; `low` dit que la bulle est dans la moitié basse.
 */
export function besideOf(place, size, viewport, edge = CHAT_EDGE, gap = CHAT_GAP) {
  const onLeft = place.x + size.w / 2 <= viewport.w / 2
  const room = onLeft ? viewport.w - (place.x + size.w) - gap - edge : place.x - gap - edge
  return { side: onLeft ? 'left' : 'right', room: Math.max(0, Math.round(room)), low: place.y + size.h / 2 > viewport.h / 2 }
}

/** La fenêtre posée à côté de la bulle, du côté où il y a de la place, centrée sur elle, entière à l'écran. */
export function panelBeside(launcher, launcherSize, panelSize, viewport, edge = CHAT_EDGE, gap = CHAT_GAP) {
  const { side } = besideOf(launcher, launcherSize, viewport, edge, gap)
  const x = side === 'left' ? launcher.x + launcherSize.w + gap : launcher.x - gap - panelSize.w
  const y = launcher.y + launcherSize.h / 2 - panelSize.h / 2
  const at = clampPlace({ x, y }, panelSize, viewport, edge)
  return { x: Math.round(at.x), y: Math.round(at.y) }
}

const cleanShare = (share) => (share && finite(share.fx) && finite(share.fy) ? { fx: clamp(share.fx, 0, 1), fy: clamp(share.fy, 0, 1) } : null)

/** Les places gardées sur l'appareil : { launcher, panel }, chacune { fx, fy } ou null (place d'origine). */
export function readPlaces(storage) {
  try {
    const saved = JSON.parse(storage?.getItem(CHAT_PLACES_KEY) ?? 'null')
    return { launcher: cleanShare(saved?.launcher), panel: cleanShare(saved?.panel) }
  } catch {
    return { launcher: null, panel: null }
  }
}

export function writePlaces(storage, places) {
  try {
    storage?.setItem(CHAT_PLACES_KEY, JSON.stringify({ launcher: cleanShare(places.launcher), panel: cleanShare(places.panel) }))
  } catch {
    // stockage plein ou interdit : la place tient jusqu'à la fin de la partie
  }
}
