// Le dessin regarde à droite. En combat la scène le retourne vers les héros.
export const MONSTER_FRAMES = Object.freeze({
  idle: 8,
  attack: 10,
  cast: 10,
  hit: 5,
  death: 10,
  'map-idle': 8,
  'map-walk': 8,
})

const ids = [
  'crystal_golem',
  'obsidian_reaper',
  'void_wraith',
  'shadow_stalker',
  'rune_sentinel',
  'abyss_crawler',
  'webspun_revenant',
  'boss_ash_colossus',
  'boss_obsidian_archon',
  'boss_forge_titan',
  'boss_mirror_eater',
  'boss_crystal_sovereign',
  'boss_void_harbinger',
  'boss_shadow_monarch',
  'boss_nether_warlord',
  'boss_onyx_herald',
  'boss_spider_matriarch',
  'boss_spider_queen',
  'tutorial_boss',
  'boss_colosseum_champion',
  'boss_bone_emperor',
  'boss_crypt_warden',
  'ash_hound',
  'shrouded_orc',
  'crypt_mage',
  'bone_guard',
  'whisper_thief',
  'ashen_spider',
  'crypt_spider',
  'obsidian_spider',
  'tutorial_dummy',
  'cave_spider',
  'crypt_revenant',
  'broodmother_spider',
]

export const MONSTER_SPRITES = Object.fromEntries(
  ids.map((id) => {
    const sheets = Object.fromEntries(
      Object.keys(MONSTER_FRAMES).map((key) => [key, `/assets/sprites/monsters/${id}/${key}.png`]),
    )
    return [id, { ...sheets, id, boss: id.startsWith('boss_') || id === 'tutorial_boss' }]
  }),
)

// Le Champion du Colisée abandonne son casque en seconde phase.
const champion = MONSTER_SPRITES.boss_colosseum_champion
export const UNMASKED_CHAMPION = {
  id: champion.id,
  boss: true,
  ...Object.fromEntries(
    ['idle', 'attack', 'cast', 'hit', 'death'].map((key) => [
      key,
      champion[key].replace('.png', '-bare.png'),
    ]),
  ),
}

// Les adresses de repos restent celles du bestiaire d'origine.
export const CERBERUS_FORMS = ['idle', 'phase2', 'phase3'].map((name, phase) => ({
  id: 'boss_cerberus',
  boss: true,
  ...Object.fromEntries(
    Object.keys(MONSTER_FRAMES).map((pose) => {
      const file = pose === 'idle' ? name : (phase ? name + '-' : '') + pose
      return [pose, '/assets/sprites/cerberus/cerberus-' + file + '.png']
    }),
  ),
}))

const bySource = new Map()
for (const set of [...Object.values(MONSTER_SPRITES), UNMASKED_CHAMPION, ...CERBERUS_FORMS]) {
  for (const [key, frames] of Object.entries(MONSTER_FRAMES)) {
    if (set[key]) bySource.set(set[key], { set, frames })
  }
}
export const monsterSheet = (source) => bySource.get(source)

// Le bestiaire et le combat emploient exactement les mêmes planches.
export function monsterSpritesForSource(source) {
  const sheet = monsterSheet(source)
  if (sheet) return sheet.set
  if (!source) {
    return { idle: '', attack: '', cast: '', hit: '', death: '' }
  }
  return {
    idle: source,
    attack: source,
    cast: source,
    hit: source,
    death: source,
  }
}
