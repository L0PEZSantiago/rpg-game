/**
 * Les héros : un personnage animé par classe (dessinés pour le jeu, dans assets/sprites/heroes/<classe>/).
 * Planches en bande, images de 64 × 64 :
 *
 *   idle (4)      au repos, de profil — le combat
 *   attack (8)    son attaque : épée, dagues, arc, sort lancé du bâton, luth
 *   cast (8)      il invoque, dans une aura à ses couleurs
 *   hit (4)       il encaisse
 *   death (8)     il tombe
 *   map-idle (4)  de face — la carte, le portrait
 *   map-walk (6)  de face, en marche
 *   map-push (6)  de profil, il pousse un bloc qui est à sa droite (retournée pour la gauche)
 *   map-pull (6)  de profil, il tire un bloc qui est à sa droite
 *   map-heave (6) de face, ramassé sur lui-même : il pousse ou tire vers le haut ou le bas
 *
 * Les trois dernières sont tirées des autres par scripts/gen-hero-effort.mjs (npm run gen:effort).
 */
const ROOT = '/assets/sprites/heroes'

/** Les classes qui ont leur personnage. */
export const HERO_SPRITE_CLASSES = ['mage', 'druid', 'assassin', 'warrior', 'archer', 'necromancer', 'bard', 'healer']

/** Le nombre d'images de chaque planche. */
export const HERO_SPRITE_FRAMES = { idle: 4, attack: 8, cast: 8, hit: 4, death: 8, 'map-idle': 4, 'map-walk': 6, 'map-push': 6, 'map-pull': 6, 'map-heave': 6 }

/** La hauteur d'un héros sans son couvre-chef, en points du dessin (pour comparer sa taille à celle d'un monstre). */
export const HERO_SPRITE_BODY = { height: 30, frame: 64 }

/** Les planches de la classe `classId` : { idle, attack, cast, hit, death, mapIdle, mapWalk, mapPush, mapPull, mapHeave } — null si elle n'a pas de personnage. */
export function heroSprites(classId) {
  if (!HERO_SPRITE_CLASSES.includes(classId)) return null
  const at = (name) => `${ROOT}/${classId}/${name}.png`
  return { idle: at('idle'), attack: at('attack'), cast: at('cast'), hit: at('hit'), death: at('death'), mapIdle: at('map-idle'), mapWalk: at('map-walk'), mapPush: at('map-push'), mapPull: at('map-pull'), mapHeave: at('map-heave') }
}

/** Vrai si `source` est la planche d'un héros. */
export function isHeroSprite(source) {
  return typeof source === 'string' && source.startsWith(`${ROOT}/`)
}

/** À partir d'une planche d'un héros (n'importe laquelle), toutes celles de sa classe ; null sinon. */
export function heroSpritesFromSource(source) {
  if (!isHeroSprite(source)) return null
  return heroSprites(source.slice(ROOT.length + 1).split('/')[0])
}
