// Une riposte jouable dès le niveau 1, même sans consommable.
// La parade est personnelle, sauf pour les os, la croûte de lave et les deux arachnides.
export const BOSS_TRIALS = {
  boss_ash_colossus: ['ash_fault', 'Faille de cendre', 'Garde au moins 2 PA', 2.45],
  boss_bone_emperor: [
    'bone_choir',
    'Chœur des damnés',
    'Faites 2 attaques normales',
    2.6,
  ],
  boss_forge_titan: ['forge_flood', 'Coulée de fonte', 'Ne lance aucune compétence', 2.85],
  boss_mirror_eater: ['mirror_echo', 'Écho fêlé', 'Ne répète ni attaque ni compétence', 2.65],
  boss_obsidian_archon: ['archon_crust', 'Croûte de lave', 'Ensemble, infligez 4 % de sa vie', 2.9],
  boss_crystal_sovereign: [
    'prism_cage',
    'Cage prismatique',
    'Alterne attaque et sort (2 min.)',
    3.05,
  ],
  boss_void_harbinger: ['void_tax', 'Dîme du vide', 'Termine avec 0 ou 1 PA', 3.1],
  boss_colosseum_champion: [
    'arena_challenge',
    'Défi des gradins',
    'Ouvre par une attaque, finis par un sort',
    3,
  ],
  boss_shadow_monarch: [
    'shadow_feast',
    'Festin des ombres',
    'Garde au moins 50 % de mana',
    3.25,
  ],
  boss_nether_warlord: [
    'nether_salvo',
    'Salve des légions',
    'Fais 2 actions (attaque ou sort)',
    3.3,
  ],
  boss_onyx_herald: ['onyx_law', 'Loi du silence', 'Lance une compétence et rien d’autre', 3.25],
  boss_crypt_warden: ['crypt_knell', 'Dernier glas', 'Garde 1 ou 2 PA pour la cloche', 3.4],
  boss_spider_matriarch: [
    'silk_nest',
    'Nid de soie',
    '1 PA par fil (attaque ou sort)',
    3.35,
  ],
  boss_spider_queen: [
    'queen_hatch',
    'Nuée royale',
    'Combinez attaque normale et sort',
    3.55,
  ],
  boss_cerberus: [
    'hell_verdict',
    'Verdict des trois têtes',
    'Fais 3 actions ou garde 3 PA',
    3.65,
  ],
}

export function trialSkill([id, name, rule, power]) {
  return {
    id,
    name,
    rule,
    power,
    area: true,
    effect: 'damage',
    apCost: 5,
    manaCost: 0,
    cooldown: 4,
    telegraph: { text: name + ' · ' + rule, chargeMult: 1 },
  }
}

// Le relevé appartient à la charge de ce boss. Jamais de mutation pendant la lecture de l'écran.
export function trialResult(charge, pid, foeHp, mana, maxMana, ap) {
  const all = charge.replies ?? []
  const mine = all.find((r) => r.pid === pid)
  const actions = mine?.actions ?? []
  const left = mine?.left ?? ap
  const team = all.flatMap((r) => r.actions)
  const normal = team.filter((a) => a === 'attack').length
  const n = actions.length
  let safe = false,
    progress = ''
  switch (charge.skillId) {
    case 'ash_fault':
      safe = left >= 2
      break
    case 'bone_choir':
      safe = normal >= 2
      progress = Math.min(2, normal) + '/2'
      break
    case 'forge_flood':
      safe = actions.every((a) => a === 'attack')
      break
    case 'mirror_echo':
      safe = new Set(actions).size === n
      break
    case 'archon_crust': {
      const remaining = Math.max(0, foeHp - charge.breakAt)
      safe = remaining === 0
      progress = remaining + ' PV'
      break
    }
    case 'prism_cage':
      safe =
        n >= 2 && actions.every((a, i) => !i || (a === 'attack') !== (actions[i - 1] === 'attack'))
      break
    case 'void_tax':
      safe = left <= 1
      break
    case 'arena_challenge':
      safe = actions[0] === 'attack' && actions[n - 1] !== 'attack'
      break
    case 'shadow_feast':
      safe = (mine?.mana ?? mana) >= maxMana / 2
      break
    case 'nether_salvo':
      safe = n === 2
      progress = n + '/2'
      break
    case 'onyx_law':
      safe = n === 1 && actions[0] !== 'attack'
      break
    case 'crypt_knell':
      safe = left === 1 || left === 2
      break
    case 'silk_nest': {
      const threads = Math.max(0, charge.threads - all.reduce((sum, r) => sum + r.spent, 0))
      safe = threads === 0
      progress = threads + ' fils'
      break
    }
    case 'queen_hatch':
      safe = normal >= 1 && team.length > normal
      break
    case 'hell_verdict':
      safe = n >= 3 || left >= 3
      break
  }
  return { safe, progress }
}
