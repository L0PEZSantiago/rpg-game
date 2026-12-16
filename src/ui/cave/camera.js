/** Dimensions en pixels du tampon. Le décor reste à l'échelle de la case, quel que soit le format. */
export function cameraSize(width, height, dpr) {
  const scale = Math.min(dpr, Math.max(1, Math.sqrt(2_400_000 / (width * height))))
  const side = Math.max(44, width / 14, height / 13, Math.min(width, height) / 8)
  return {
    width: Math.round(width * scale),
    height: Math.round(height * scale),
    tile: Math.round(side * scale),
  }
}

/** Translation commune au sol, à la lumière, aux acteurs et aux clics, même aux limites du monde. */
export function cameraOffset(width, height, tile, hero) {
  return {
    x: Math.round(width / 2 - (hero.x + 0.5) * tile),
    y: Math.round(height / 2 - (hero.y + 0.5) * tile),
  }
}

export function worldCell(px, py, offset, tile, cols, rows) {
  const x = Math.floor((px - offset.x) / tile)
  const y = Math.floor((py - offset.y) / tile)
  return x >= 0 && x < cols && y >= 0 && y < rows ? { x, y } : null
}
