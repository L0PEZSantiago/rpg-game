const inks = ['#69f4dd', '#c19aff', '#ff9774', '#91e879']

/** Un compagnon peut être dans le brouillard. Sa balise ne donne accès à aucune case. */
export function partyBearing(hero, player, index) {
  const color = inks[index]
  if (player.away || player.phase === 'hub' || player.mapId !== hero.mapId) return { color }
  const { x, y } = player.position
  const dx = x - hero.position.x
  const dy = y - hero.position.y
  const distance = Math.abs(dx) + Math.abs(dy)
  return { color, x, y, distance, angle: distance ? Math.atan2(dy, dx) : null }
}

// Silhouettes centrées sur la case, communes à la boussole et à la carte dépliée.
const signs = {
  enemy: 'm0-.49.5.87h-1z',
  portal: 'm0-.54.45.25v.58l-.45.25-.45-.25v-.58z',
  chest: 'm-.46-.34h.92v.74h-.92z',
  npc: 'm0-.48a.48.48 0 1 0 .001 0z',
}

/** Ne dessine que les cases reconnues. Aucun indice sur les pièges, caches et ennemis invisibles. */
export function chartPaths(cells) {
  const paths = { rock: '', floor: '', water: '', portal: '', npc: '', chest: '', enemy: '' }
  for (const cell of cells) {
    if (!cell.discovered) continue
    const { x, y, tile } = cell
    const ground = tile === '#' || cell.blocked ? 'rock' : tile === '~' ? 'water' : 'floor'
    paths[ground] += `M${x} ${y}h1v1h-1z`
    const mark = cell.enemy ? 'enemy' : cell.isExit || cell.hasPortal || cell.hasBackPortal || cell.hasCampPortal
      ? 'portal' : cell.npc ? 'npc' : cell.chest || cell.lootBag ? 'chest' : null
    if (mark) paths[mark] += `M${x + .5} ${y + .5}${signs[mark]}`
  }
  return paths
}

export function chartBounds(cols, rows, x, expanded) {
  const width = expanded ? cols : Math.min(cols, Math.round(rows * 1.5))
  const left = Math.max(0, Math.min(cols - width, Math.round(x - width / 2)))
  return { left, width, right: left + width }
}

/** Sur une carte large, espacer les flèches qui visent le même bord. Les points restent exacts. */
export function chartPins(party, bounds, rows) {
  const { left, right } = bounds
  const pins = party.filter(member => member.x != null).map(member => {
    const side = member.x < left ? -1 : member.x >= right ? 1 : 0
    const cx = side ? (side < 0 ? left + 0.65 : right - 0.65) : member.x + 0.5
    return { ...member, side, cx, cy: member.y + 0.5 }
  })
  for (const dir of [-1, 1]) {
    const edge = pins.filter(pin => pin.side === dir).sort((a, b) => a.cy - b.cy)
    let min = 1
    edge.forEach((pin, i) => {
      const max = rows - 1 - (edge.length - i - 1) * 2
      pin.cy = Math.min(max, Math.max(min, pin.cy))
      min = pin.cy + 2
    })
  }
  return pins
}
