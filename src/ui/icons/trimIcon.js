import { reactive } from 'vue'

/**
 * Recadrage automatique des icônes.
 *
 * Les icônes du jeu n'ont pas toutes la même marge transparente (de 0 à plus de
 * 50 % de l'image) : affichées telles quelles dans une grille, certaines
 * paraissent minuscules. `trimmedIcon(src)` renvoie l'image rognée sur sa partie
 * visible (data-URL mise en cache), ou `src` tant que le calcul n'est pas fait.
 *
 * Réactif : un gabarit qui l'appelle se redessine quand la version rognée arrive.
 */
const cache = reactive(new Map())
const pending = new Set()

/** Côté maximal de l'image rognée (les sources vont jusqu'à 2000 px). */
const OUTPUT = 128
/** Côté de la copie de travail servant à mesurer la zone opaque. */
const PROBE = 256
/** En dessous de ce seuil d'alpha, un pixel compte comme vide. */
const ALPHA_MIN = 10

async function trim(src) {
  try {
    const image = new Image()
    image.decoding = 'async'
    image.src = src
    await image.decode()
    const width = image.naturalWidth
    const height = image.naturalHeight
    if (!width || !height) throw new Error('empty image')

    const ratio = Math.min(1, PROBE / Math.max(width, height))
    const probeWidth = Math.max(1, Math.round(width * ratio))
    const probeHeight = Math.max(1, Math.round(height * ratio))
    const probe = document.createElement('canvas')
    probe.width = probeWidth
    probe.height = probeHeight
    const probeCtx = probe.getContext('2d', { willReadFrequently: true })
    probeCtx.drawImage(image, 0, 0, probeWidth, probeHeight)
    const { data } = probeCtx.getImageData(0, 0, probeWidth, probeHeight)

    let left = probeWidth
    let top = probeHeight
    let right = -1
    let bottom = -1
    for (let y = 0; y < probeHeight; y += 1) {
      for (let x = 0; x < probeWidth; x += 1) {
        if (data[(y * probeWidth + x) * 4 + 3] < ALPHA_MIN) continue
        if (x < left) left = x
        if (x > right) right = x
        if (y < top) top = y
        if (y > bottom) bottom = y
      }
    }
    if (right < 0) throw new Error('transparent image')

    // retour aux coordonnées de la source, avec un pixel de marge
    const sx = Math.max(0, Math.floor((left - 1) / ratio))
    const sy = Math.max(0, Math.floor((top - 1) / ratio))
    const sw = Math.min(width, Math.ceil((right + 2) / ratio)) - sx
    const sh = Math.min(height, Math.ceil((bottom + 2) / ratio)) - sy

    const small = Math.max(width, height) <= OUTPUT
    if (small && sw >= width * 0.92 && sh >= height * 0.92) {
      cache.set(src, src) // déjà cadrée et légère : rien à gagner
      return
    }

    const scale = Math.min(1, OUTPUT / Math.max(sw, sh))
    const out = document.createElement('canvas')
    out.width = Math.max(1, Math.round(sw * scale))
    out.height = Math.max(1, Math.round(sh * scale))
    const outCtx = out.getContext('2d')
    outCtx.imageSmoothingEnabled = scale < 1
    outCtx.imageSmoothingQuality = 'high'
    outCtx.drawImage(image, sx, sy, sw, sh, 0, 0, out.width, out.height)
    cache.set(src, out.toDataURL('image/png'))
  } catch {
    cache.set(src, src) // image illisible ou d'une autre origine : on garde l'originale
  }
}

export function trimmedIcon(src) {
  if (!src || src.startsWith('data:')) return src
  const ready = cache.get(src)
  if (ready) return ready
  if (!pending.has(src)) {
    pending.add(src)
    trim(src)
  }
  return src
}
