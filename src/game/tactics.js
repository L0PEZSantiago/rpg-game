// Une seule source pour les choix proposés à l'écran et les actions acceptées par l'hôte.
const anatomy = {
  crystal_golem: ['Poing', 'Jambes', 'Carapace', 'Noyau'],
  rune_sentinel: ['Bras', 'Socle', 'Plastron', 'Rune'],
  boss_ash_colossus: ['Poing', 'Genou', 'Cuirasse', 'Braise'],
  boss_bone_emperor: ['Sceptre', 'Bassin', 'Côtes', 'Phylactère'],
  boss_obsidian_archon: ['Aile', 'Entraves', 'Masque', 'Sceau'],
  boss_mirror_eater: ['Crocs', 'Pattes', 'Miroir', 'Reflet'],
  boss_cerberus: ['Crocs', 'Pattes', 'Collier', 'Gorge'],
  boss_crystal_sovereign: ['Éclat', 'Socle', 'Couronne', 'Prisme'],
  boss_void_harbinger: ['Griffe', 'Anneau', 'Voile', 'Faille'],
  boss_colosseum_champion: ['Arme', 'Genou', 'Casque', 'Nuque'],
  boss_shadow_monarch: ['Griffe', 'Liens', 'Couronne', 'Ombre'],
  boss_nether_warlord: ['Lame', 'Genou', 'Heaume', 'Gorge'],
  boss_onyx_herald: ['Sceptre', 'Jambes', 'Couronne', 'Cœur'],
  boss_forge_titan: ['Marteau', 'Genou', 'Plaques', 'Fournaise'],
  boss_crypt_warden: ['Clé', 'Jambes', 'Capuche', 'Sceau'],
}
for (const id of ['broodmother_spider', 'boss_spider_queen', 'boss_spider_matriarch']) {
  anatomy[id] = ['Crochets', 'Pattes', 'Carapace', 'Abdomen']
}

const scenery = [
  { id: 'barrel', name: 'Tonneau', detail: 'Explosion · −12 % des PV max de chaque ennemi' },
  { id: 'crystal', name: 'Cristal', detail: 'Onde de choc · −2 de posture à tous les ennemis' },
  { id: 'pillar', name: 'Pilier', detail: 'Éboulement · −2 PA au prochain tour de la cible' },
]

export const supportRoles = {
  bone_guard: 'guard', rune_sentinel: 'guard', shrouded_orc: 'guard', crystal_golem: 'guard',
  crypt_mage: 'heal', webspun_revenant: 'heal', broodmother_spider: 'heal', void_wraith: 'heal',
}

export function sceneryFor(enemy) {
  // Choix stable, indépendant des tirages de combat et de butin.
  let index = 0
  for (const c of enemy.id) index = (31 * index + c.charCodeAt(0)) >>> 0
  return scenery[index % scenery.length].id
}

export function postureMax(foe) {
  return foe.enemyIsBoss ? 5 : 3
}

export function stagger(foe, turn, points) {
  if (foe.enemyTemplateId.startsWith('tutorial_') || foe.openUntil != null) return
  foe.posture = Math.max(0, (foe.posture ?? postureMax(foe)) - points)
  // Les deux camps incrémentent le tour. L'ouverture dure jusqu'à la fin du prochain tour des héros.
  if (!foe.posture) foe.openUntil = turn + 2
}

export function restorePosture(foe) {
  delete foe.posture
  delete foe.openUntil
}

export function tacticsFor(view) {
  if (!view || view.enemyTemplateId.startsWith('tutorial_')) return null
  const parts = Object.hasOwn(anatomy, view.enemyTemplateId) ? anatomy[view.enemyTemplateId] : null
  const max = postureMax(view)
  const broken = view.brokenParts ?? {}
  const options = []
  if (view.openUntil != null) {
    options.push({ id: 'execute', name: 'Exécution', detail: 'Dégâts ×2,5 · coup inévitable' })
  }
  if (parts) {
    const ids = ['arm', 'leg', 'shell']
    const details = ['−20 % d’attaque', '−1 PA par tour', 'Attaques normales +50 %']
    for (const [i, id] of ids.entries()) {
      const remaining = (view.enemyIsBoss ? 2 : 1) - (broken[id] ?? 0)
      options.push({ id, name: parts[i], detail: details[i], remaining, disabled: remaining <= 0 })
    }
  }
  const decor = scenery.find(item => item.id === view.scenery)
  if (decor) options.push(decor)
  return {
    hasParts: !!parts,
    role: view.foes?.length > 1 ? supportRoles[view.enemyTemplateId] : null,
    id: view.enemyRefId, name: view.enemyName, options, max, posture: view.posture ?? max,
    template: view.enemyTemplateId,
    exposed: parts && isBroken(view, 'shell') ? parts[3] : null,
    decor,
    open: view.openUntil != null, lastChance: view.turn >= view.openUntil, broken,
  }
}

export function isBroken(foe, part) {
  return (foe.brokenParts?.[part] ?? 0) >= (foe.enemyIsBoss ? 2 : 1)
}

export function supportTarget(battle) {
  const role = supportRoles[battle.enemyTemplateId]
  if (!role || battle.enemyIsBoss || battle.enemyAp < 2 || battle.enemyCharge || battle.turn < (battle.supportReady ?? 0)) return null
  const ratio = ally => ally.enemyHp / ally.enemyStats.maxHp
  const target = battle.reinforcements?.filter(ally => ally.enemyHp > 0 &&
    (role === 'heal' ? ratio(ally) < 0.65 : ratio(ally) < 0.9 && !ally.enemyEffects.some(e => e.type === 'shield' && e.value > 0)))
    .sort((a, b) => ratio(a) - ratio(b))[0]
  return target ? { target, role } : null
}
