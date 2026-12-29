// On garde la boîte du dessin intact pour que la perte d'un membre ne recentre pas le monstre.
export function woundedSprite(src, parts) {
  if (!parts || !src?.includes('/monsters/crystal_golem/') || src.endsWith('/death.png')) return src
  const mask = (parts.arm ? 1 : 0) | (parts.leg ? 2 : 0) | (parts.shell ? 4 : 0)
  return mask ? src.replace('/crystal_golem/', '/crystal_golem/damage-' + mask + '/') : src
}

// Masques en pixels dans le repère des planches (64 × 64, avant retournement).
// Les trois contours indiquent la partie qui se détache, dans l'ordre arme, appui, armure.
const spider = [[34,39,41,50],[7,29,17,51],[23,18,41,25]]
const cuts = {
  rune_sentinel: [[40,27,64,46],[33,43,47,51],[27,11,38,21]],
  boss_ash_colossus: [[40,29,64,45],[20,42,30,51],[24,27,29,34]],
  boss_bone_emperor: [[43,7,64,39],[29,34,36,39],[22,22,27,30]],
  boss_obsidian_archon: [[43,0,64,33],[17,28,23,41],[22,17,28,22]],
  boss_mirror_eater: [[36,32,42,40],[17,31,24,46],[40,14,64,34]],
  boss_cerberus: [[48,26,63,38],[11,39,23,50],[27,32,37,42]],
  boss_crystal_sovereign: [[41,7,64,30],[25,43,32,50],[22,0,42,17]],
  boss_void_harbinger: [[44,31,64,47],[11,5,21,32],[25,9,38,18]],
  boss_colosseum_champion: [[40,6,64,35],[35,43,45,51],[23,0,40,17]],
  boss_shadow_monarch: [[42,30,64,44],[17,36,25,48],[20,0,43,17]],
  boss_nether_warlord: [[45,18,64,47],[25,43,32,50],[35,0,58,21]],
  boss_onyx_herald: [[43,7,64,46],[25,43,32,51],[20,0,43,17]],
  boss_forge_titan: [[40,0,64,38],[21,43,32,51],[20,0,28,23]],
  boss_crypt_warden: [[44,7,64,46],[23,43,31,51],[16,3,28,20]],
  broodmother_spider: [[32,35,41,45],[7,29,17,51],[20,14,27,27]],
  boss_spider_matriarch: spider,
  boss_spider_queen: spider,
}

const masks = new Map()
export function woundMask(id, parts) {
  if (!parts || !cuts[id]) return null
  const required = id.startsWith('boss_') ? 2 : 1
  const pattern = ['arm', 'leg', 'shell'].map(key => parts[key] >= required)
  if (!pattern.some(Boolean)) return null
  const key = id + pattern.join()
  if (!masks.has(key)) {
    const holes = cuts[id].map(([x,y,r,b], i) => pattern[i]
      ? `M${x} ${y}H${r}V${b}H${x+1}v-2h1v-1h-2Z` : '').join('')
    const xml = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" shape-rendering="crispEdges"><path fill="white" fill-rule="evenodd" d="M0 0H64V64H0Z${holes}"/></svg>`
    masks.set(key, { maskImage: 'url("data:image/svg+xml,' + encodeURIComponent(xml) + '")', maskSize: 'auto 100%', maskRepeat: 'repeat-x' })
  }
  return masks.get(key)
}
