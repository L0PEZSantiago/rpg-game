import { ENEMY_TEMPLATES } from '../../src/game/data/enemies.js'
import { MONSTER_SPRITES, monsterSpritesForSource } from '../../src/game/data/monsterSprites.js'
import { fxForSkill, fxDuration } from '../../src/ui/fx/skillFx.js'
import { MONSTER_STRIKES, SFX_NAMES } from '../../src/ui/audio/sfx.js'

// L'ordre reprend la planche d'origine, puis les autres fiches du moteur.
export function catalog(addImage) {
  const ids = new Set([...Object.keys(MONSTER_SPRITES), ...Object.keys(ENEMY_TEMPLATES)])
  return Array.from(ids, (id) => {
    const m = ENEMY_TEMPLATES[id]
    const art = monsterSpritesForSource(m.asset)
    const skills = m.skills.map((skill) => {
      const spec = fxForSkill(skill)
      if (!spec || !fxDuration(spec.fx) || !SFX_NAMES.includes(spec.sound)) throw Error(skill.id)
      return { id: skill.id, name: skill.name, ...spec }
    })
    if (!SFX_NAMES.includes(MONSTER_STRIKES[id])) throw Error('Coup normal manquant pour ' + id)
    return {
      id,
      name: m.name,
      boss: !!m.isBoss,
      filter: m.spriteFilter,
      idle: addImage(art.idle),
      attack: addImage(art.attack),
      cast: addImage(art.cast),
      forms: m.pattern?.phaseAssets?.map(addImage),
      phases: m.pattern?.phaseNames,
      transitions: id === 'boss_cerberus' ? m.pattern.phases.map((p) => p.onEnter?.text) : null,
      phaseActions: m.pattern?.phaseAssets?.map((source) => {
        const set = monsterSpritesForSource(source)
        return { attack: addImage(set.attack), cast: addImage(set.cast) }
      }),
      skills,
      trial: m.skills.find((skill) => skill.area)?.id,
      rule: m.skills.find((skill) => skill.area)?.rule,
      normal: {
        id: 'normal',
        name: 'Attaque normale',
        stance: 'attack',
        sound: MONSTER_STRIKES[id],
      },
    }
  })
}
