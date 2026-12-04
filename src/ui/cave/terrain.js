import { bayer, fbm, hash2, valueNoise } from './noise'

/** Pixels « d'art » par case : même densité que les cadres de l'interface. */
export const ART = 16

const FLOOR = 0
const WALL = 1
const WATER = 2

/** Hauteur (en pixels d'art) de la paroi verticale visible sous un bloc de roche. */
const FACE_HEIGHT = 9
/** Amplitude de la déformation des contours : parois irrégulières, jamais de ligne droite. */
const WARP = 2.3

const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const scale = (c, k) => [c[0] * k, c[1] * k, c[2] * k]

/**
 * Peint le décor statique de la grotte dans un canvas basse résolution
 * (ART pixels par case), ensuite agrandi au plus proche voisin.
 *
 * Tout est calculé par pixel dans l'espace de la carte entière : les textures
 * ne se répètent pas d'une case à l'autre et la grille disparaît.
 *
 * @param {object} options
 * @param {number} options.cols
 * @param {number} options.rows
 * @param {(x: number, y: number) => string} options.tileAt  '#' roche, '.' sol, '~' eau
 * @param {object} options.biome   palette (voir biomes.js)
 * @param {number} options.seed
 * @returns {HTMLCanvasElement}
 */
export function renderTerrain({ cols, rows, tileAt, biome, seed }) {
  const width = cols * ART
  const height = rows * ART
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  const image = ctx.createImageData(width, height)
  const data = image.data

  // 1. Nature de chaque pixel, avec contours déformés par du bruit.
  const kind = new Uint8Array(width * height)
  for (let py = 0; py < height; py += 1) {
    for (let px = 0; px < width; px += 1) {
      const wx = px + (valueNoise(px / 6.5, py / 6.5, seed + 1) - 0.5) * 2 * WARP
      const wy = py + (valueNoise(px / 6.5, py / 6.5, seed + 2) - 0.5) * 2 * WARP
      const tile = tileAt(Math.floor(wx / ART), Math.floor(wy / ART))
      kind[py * width + px] = tile === '#' ? WALL : tile === '~' ? WATER : FLOOR
    }
  }
  const at = (px, py) => (px < 0 || py < 0 || px >= width || py >= height ? WALL : kind[py * width + px])

  // 2. Couleur de chaque pixel.
  for (let py = 0; py < height; py += 1) {
    for (let px = 0; px < width; px += 1) {
      const here = at(px, py)
      let color

      if (here === WALL) {
        // distance au sol juste en dessous → paroi verticale (donne la profondeur)
        let drop = 0
        for (let k = 1; k <= FACE_HEIGHT; k += 1) {
          if (at(px, py + k) !== WALL) {
            drop = k
            break
          }
        }
        if (drop > 0) {
          const t = drop / FACE_HEIGHT
          const strata = valueNoise(px / 2.5, py / 7, seed + 5)
          const level = t * 0.8 + strata * 0.35
          color = level > 0.72 ? biome.face[2] : level > 0.36 ? biome.face[1] : biome.face[0]
          if (drop === FACE_HEIGHT || at(px, py - 1) !== WALL) color = biome.rim
          if (drop === 1) color = scale(biome.face[0], 0.6)
          // fissures verticales
          if (valueNoise(px / 1.6, py / 11, seed + 6) > 0.86 && drop > 1) color = scale(color, 0.72)
        } else {
          // dessus du bloc : plus on s'enfonce dans la roche, plus c'est noir
          const REACH = 11
          let near = REACH + 1
          for (let k = 1; k <= REACH && near > REACH; k += 1) {
            if (at(px - k, py) !== WALL || at(px + k, py) !== WALL || at(px, py - k) !== WALL || at(px, py + FACE_HEIGHT + k) !== WALL) near = k
          }
          const grain = fbm(px / 5, py / 5, seed + 7) + (bayer(px, py) - 0.5) * 0.2
          const base = grain > 0.5 ? biome.top[1] : biome.top[0]
          if (near <= 1) color = scale(biome.deep, 0.8) // liseré sombre : la roche se détache du sol
          else if (near <= 2) color = mix(biome.rim, biome.top[1], 0.3)
          else if (near <= 5) color = base
          else if (near <= REACH) color = mix(base, biome.deep, (near - 5) / (REACH - 5) + (bayer(px, py) - 0.5) * 0.25)
          else color = biome.deep
          // éclats clairs : la roche accroche la lumière
          if (near <= 5 && hash2(px, py, seed + 8) < 0.02) color = mix(color, biome.rim, 0.5)
        }
      } else if (here === WATER) {
        const depth = fbm(px / 9, py / 6, seed + 9)
        color = depth + (bayer(px, py) - 0.5) * 0.2 > 0.52 ? biome.water[1] : biome.water[0]
        const shore = at(px, py - 1) === FLOOR || at(px - 1, py) === FLOOR || at(px + 1, py) === FLOOR || at(px, py + 1) === FLOOR
        if (shore) color = mix(biome.water[1], biome.water[2], 0.45)
        if (at(px, py - 1) === WALL || at(px, py - 2) === WALL) color = scale(color, 0.6)
      } else {
        // sol : relief de bruit tramé sur 4 tons
        const relief = fbm(px / 11, py / 11, seed + 11) + (bayer(px, py) - 0.5) * 0.16
        const index = relief > 0.66 ? 3 : relief > 0.5 ? 2 : relief > 0.34 ? 1 : 0
        color = biome.floor[index]

        // taches de biome (mousse, braises, givre…) tramées
        const patch = valueNoise(px / 19, py / 19, seed + 13)
        if (patch > 0.7 && bayer(px, py) < (patch - 0.7) * 2.6) color = mix(color, biome.accent, 0.42)

        // fissures : lignes de niveau d'un bruit
        if (Math.abs(valueNoise(px / 8, py / 8, seed + 15) - 0.5) < 0.014) color = scale(biome.floor[0], 0.72)

        // cailloux : un pixel clair posé sur un pixel d'ombre
        const pebble = hash2(px, py, seed + 17)
        if (pebble < 0.006) color = mix(biome.floor[3], biome.rim, 0.5)
        else if (hash2(px, py - 1, seed + 17) < 0.006) color = scale(biome.floor[0], 0.6)

        // occlusion : ombre portée par les parois voisines
        let shade = 1
        for (let k = 1; k <= 4; k += 1) {
          if (at(px, py - k) === WALL) {
            shade = Math.min(shade, 0.5 + k * 0.1)
            break
          }
        }
        if (at(px - 1, py) === WALL || at(px + 1, py) === WALL) shade = Math.min(shade, 0.72)
        else if (at(px - 2, py) === WALL || at(px + 2, py) === WALL) shade = Math.min(shade, 0.88)
        // ombre portée vers la droite : la lumière vient d'en haut à gauche
        for (let k = 3; k <= 5; k += 1) {
          if (at(px - k, py - 1) === WALL) {
            shade = Math.min(shade, 0.74 + k * 0.04)
            break
          }
        }
        if (at(px, py + 1) === WALL) shade = Math.min(shade, 0.6)
        if (at(px, py + 1) === WATER || at(px - 1, py) === WATER || at(px + 1, py) === WATER) shade = Math.min(shade, 0.8)
        color = scale(color, shade)
      }

      const offset = (py * width + px) * 4
      data[offset] = color[0]
      data[offset + 1] = color[1]
      data[offset + 2] = color[2]
      data[offset + 3] = 255
    }
  }

  ctx.putImageData(image, 0, 0)
  return canvas
}

/**
 * Texture de roche brute pour les zones inexplorées : le cadre n'est jamais un
 * aplat noir, sans rien révéler du tracé des salles (indépendante des cases).
 */
export function renderVeil({ cols, rows, biome, seed }) {
  const width = cols * ART
  const height = rows * ART
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  const image = ctx.createImageData(width, height)
  const data = image.data
  for (let py = 0; py < height; py += 1) {
    for (let px = 0; px < width; px += 1) {
      const relief = fbm(px / 13, py / 9, seed + 31) + (bayer(px, py) - 0.5) * 0.14
      const color = relief > 0.64 ? scale(biome.top[1], 0.5) : relief > 0.42 ? scale(biome.top[0], 0.5) : scale(biome.deep, 1.5)
      const offset = (py * width + px) * 4
      data[offset] = color[0]
      data[offset + 1] = color[1]
      data[offset + 2] = color[2]
      data[offset + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
  return canvas
}
