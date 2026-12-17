import { HERO_SPRITE_CLASSES, HERO_SPRITE_FRAMES } from '../../game/data/heroSprites'
import { heroLook, heroStrip } from './warriorArt'

// Le rendu reste local. On compose chaque bande une fois par apparence, au premier
// usage. Les mêmes URL alimentent le canvas, les portraits et la scène de combat.
const cache = new Map()
const limit = 16
function png(strip) {
  const canvas = document.createElement('canvas')
  canvas.width = strip.width
  canvas.height = strip.height
  const context = canvas.getContext('2d')
  context.putImageData(new ImageData(strip.rgba, strip.width, strip.height), 0, 0)
  return canvas.toDataURL()
}

export function wornSprites(player, rank = 0) {
  if (!HERO_SPRITE_CLASSES.includes(player?.classId)) return null
  const look = heroLook(player.classId, player.equipment, rank)
  const key = [player.classId, rank, look.weaponModel?.id, look.armor?.id, look.trinket?.id].join('|')
  if (cache.has(key)) return cache.get(key)
  const sprites = {}
  for (const action of Object.keys(HERO_SPRITE_FRAMES)) {
    const prop = action.replace(/-([a-z])/g, (_, c) => c.toUpperCase())
    let src
    Object.defineProperty(sprites, prop, {
      enumerable: true,
      get: () => (src ??= png(heroStrip(look, action))),
    })
  }
  if (cache.size >= limit) cache.delete(cache.keys().next().value)
  cache.set(key, sprites)
  return sprites
}
