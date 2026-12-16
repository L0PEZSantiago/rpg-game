// Assemblage des icônes : motif + emblème + couronne pour les talents, dessin seul pour les menus.
// Partagé par scripts/gen-icons.mjs (qui écrit les fichiers) et par les tests (qui les relisent).
import { Bitmap, centered, layer } from './pixel.mjs'
import { ACCENT, MAIN } from './motifs.mjs'
import { MENU } from './menus.mjs'

export const ICON_SIZE = 24

/** Icône d'un talent : motif en haut à gauche, emblème en bas à droite, couronne si majeur. */
export function passiveBitmap([main, accent, mat], major = false) {
  const motif = layer(18, (s) => MAIN[main](s, mat))
  if (!accent && !major) return centered(motif, ICON_SIZE)
  const out = new Bitmap(ICON_SIZE)
  out.draw(motif, major ? 2 : 1, major ? 2 : 1)
  if (accent) out.draw(layer(10, (s) => ACCENT[accent](s)), 14, 14)
  if (major) out.draw(layer(10, (s) => ACCENT.crown(s)), 0, 0)
  return out
}

/** Icône d'une entrée de menu. */
export function menuBitmap(name) {
  return centered(layer(ICON_SIZE, (s) => MENU[name](s)), ICON_SIZE)
}
