/**
 * Une sauvegarde d'avant le coop (un seul héros dans run.player) doit se charger sans rien perdre.
 *
 * Les fichiers de fixtures/ sont de vraies sauvegardes écrites par le jeu au commit 394f15a,
 * dernier commit avant le passage du moteur « au pluriel ».
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { botsFor, campaignProblems, saved, seeded, useGame } from './lib/harness.mjs'

const game = useGame()

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'))

const FIXTURES = {
  'v1-combat-secret-zone': 'en plein combat dans une zone secrète',
  'v1-camp-with-return': 'au campement, avec une carte de retour',
  'v1-loot-window': 'fenêtre de butin ouverte, dans un donjon généré',
  'v1-level-up-window': 'fenêtre de montée de niveau ouverte',
}

/**
 * En plus des nouvelles apparences, les armes passent des trois anciens types (mêlée,
 * bâton, arc) à leur type actuel. La correspondance est écrite ici à la main, pour les armes
 * que contiennent ces sauvegardes.
 */
const WEAPON_TYPE_NOW = {
  'Glaive du voile': 'sword',
  'Lame fendue': 'sword',
  'Luth ferrugineux': 'instrument',
  "Baton d'os": 'scepter',
}

/** L'ancien état tel qu'il doit se retrouver après chargement. */
function expected(value) {
  if (Array.isArray(value)) return value.map(expected)
  if (!value || typeof value !== 'object') return value
  const copy = Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, expected(entry)]))
  if (copy.kind === 'equipment' && copy.slot === 'weapon') {
    assert.ok(WEAPON_TYPE_NOW[copy.name], `arme inattendue dans la sauvegarde : ${copy.name}`)
    copy.weaponType = WEAPON_TYPE_NOW[copy.name]
  }
  if (copy.kind === 'equipment') {
    // Référence indépendante du tirage et des règles de migration du moteur.
    const expectedId = {
      'Glaive du voile': 'weapon_rare_lame_des_cendriers',
      'Luth ferrugineux': 'weapon_common_luth_ferrugineux',
      "Baton d'os": 'weapon_common_sceptre_d_os',
      'Armure nervuree': copy.rarity === 'rare' ? 'armor_rare_armure_nervuree' : 'armor_uncommon_pelisse_de_chasseur',
      'Plastron noirci': 'armor_rare_plastron_noirci',
      'Idole des ruines': 'trinket_epic_anneau_d_ether',
      'Anneau de cendre': 'trinket_common_bracelet_de_corde',
      'Lame fendue': copy.rarity === 'uncommon' ? 'weapon_uncommon_epee_longue_du_guet' : 'weapon_rare_' + (copy.id === 'loot_6xm3he8a_1767268800000' ? 'espadon_de_la_marche' : 'lame_des_cendriers'),
    }[copy.name]
    const model = game.data.GEAR_BY_ID[expectedId]
    assert.equal(model.rarity, copy.rarity)
    Object.assign(copy, { gearId: expectedId, name: model.name, icon: model.icon })
  }
  return copy
}

/** Les matériaux apparus depuis : une ancienne partie les reçoit à zéro. */
const NEW_MATERIALS = { saltpeter: 0, bomb: 0, mushroom: 0, gem: 0, mist_crystal: 0, ancient_bone: 0, queen_silk: 0, jeweler_loupe: 0, reforge_stone_epic: 0, reforge_stone_legendary: 0, reforge_stone_mythic: 0, reforge_stone_unique: 0 }

/** Ce que l'ancien format rangeait dans la campagne ou le monde, et où le personnage le porte désormais. */
const MOVED = {
  phase: (old) => old.phase,
  pendingLootModal: (old) => old.pendingLootModal,
  levelUpModal: (old) => old.levelUpModal,
  eventLog: (old) => old.eventLog,
  hubReturnMapId: (old) => old.hubReturnMapId ?? null,
  position: (old) => old.world.playerPosition,
  mapId: (old) => old.world.currentMapId,
  mapIndex: (old) => old.world.currentMapIndex,
  returnMapId: (old) => old.world.returnMapId,
}

/**
 * Ce qu'une ancienne sauvegarde notait pour tout le monde l'est maintenant pour son héros : PNJ
 * salués, indices reçus, défis aux dés joués, énigmes tentées (voir « PNJ par joueur » dans le moteur).
 */
function forHero(key, value) {
  if (key === 'solvedRiddles' || key === 'failedRiddles') {
    return value.map((entry) => `p1/${entry}`)
  }
  if (key === 'npcs') {
    // (les forgerons des cartes ont disparu : tout se forge au campement — voir le test plus bas)
    return value.filter((npc) => npc.role !== 'craft').map(({ met, hintGiven, completed, ...npc }) => ({
      ...npc,
      ...(met ? { metBy: ['p1'] } : {}),
      ...(hintGiven ? { hintGivenBy: ['p1'] } : {}),
      ...(completed ? { completedBy: ['p1'] } : {}),
    }))
  }
  return value
}

test('anciennes sauvegardes : les forgerons des cartes s’en vont, et eux seuls', () => {
  const { engine, data } = game
  let gone = 0
  for (const name of Object.keys(FIXTURES)) {
    const old = fixture(name)
    const run = engine.hydrateRun(fixture(name))
    for (const [mapId, before] of Object.entries(old.world.maps)) {
      const after = run.world.maps[mapId].npcs
      const smiths = (before.npcs ?? []).filter((npc) => npc.role === 'craft')
      gone += smiths.length
      assert.equal(after.some((npc) => npc.role === 'craft'), false, `${name} / ${mapId} : plus de forgeron`)
      assert.deepEqual(after.map((npc) => npc.id), (before.npcs ?? []).filter((npc) => npc.role !== 'craft').map((npc) => npc.id), `${name} / ${mapId} : les autres PNJ restent, dans l’ordre`)
    }
  }
  assert.ok(gone >= 4, `les sauvegardes d’essai avaient des forgerons (${gone})`)
  // et plus aucune carte n'en dessine
  for (const [mapId, map] of Object.entries(data.MAPS)) {
    assert.equal((map.npcs ?? []).some((npc) => npc.role === 'craft'), false, mapId)
  }
})

for (const [name, situation] of Object.entries(FIXTURES)) {
  test(`ancienne sauvegarde ${situation} : rien n’est perdu`, () => {
    const { engine } = game
    const old = fixture(name)
    const run = engine.hydrateRun(fixture(name))

    assert.equal(run.saveVersion, engine.SAVE_VERSION)
    assert.deepEqual(run.playerOrder, ['p1'])
    assert.deepEqual(campaignProblems(engine, run), [])
    const hero = engine.playerOf(run, 'p1')

    // toute la fiche du héros est reprise telle quelle (le sac gagne, vides, les matériaux qui n'existaient pas)
    for (const key of Object.keys(old.player)) {
      const kept = expected(old.player[key])
      assert.deepEqual(saved(hero[key]), key === 'materials' ? { ...NEW_MATERIALS, ...kept } : kept, `fiche : ${key}`)
    }
    // la ceinture d'outils, que ces parties n'avaient pas : celle d'un personnage qui débute
    assert.deepEqual(hero.tools, { pickaxe: 1, axe: 1, sickle: 0, shovel: 0 })
    for (const state of Object.values(run.world.maps)) {
      assert.deepEqual([state.cracks, state.barrels, state.bombs, state.blasts, state.blastSeq], [[], [], [], [], 0], 'ni fissure ni tonneau sur un étage déjà créé')
    }
    // ce qui vivait dans la campagne ou le monde est maintenant porté par le personnage
    for (const [key, from] of Object.entries(MOVED)) {
      assert.deepEqual(saved(hero[key]) ?? null, expected(from(old)) ?? null, `déplacé dans la fiche : ${key}`)
    }
    assert.equal(hero.away, false)

    // le combat en cours est repris à l'identique, avec son participant et sa carte
    if (old.combat) {
      assert.equal(run.combats.length, 1)
      const { id, mapId, participants, ...rest } = saved(run.combats[0])
      assert.deepEqual(rest, old.combat)
      assert.deepEqual({ id, mapId, participants }, { id: 'c1', mapId: old.world.currentMapId, participants: ['p1'] })
    } else {
      assert.deepEqual(run.combats, [])
    }

    // le monde commun est intact : toutes les cartes visitées, leurs ennemis, coffres, PNJ…
    assert.deepEqual(Object.keys(run.world.maps), Object.keys(old.world.maps))
    for (const [mapId, before] of Object.entries(old.world.maps)) {
      const after = saved(run.world.maps[mapId])
      for (const key of Object.keys(before)) {
        if (key === 'discovered') {
          // le chargement révèle les abords du héros : il ne peut qu'ajouter des cases (hors brouillard hardcore)
          if (old.metadata.difficulty !== 'hardcore') {
            for (const cell of before.discovered) assert.ok(after.discovered.includes(cell), `${mapId} : case ${cell} toujours découverte`)
          }
          continue
        }
        if (key === 'backPortal') {
          // (2026-12-16) les étages du parcours n'ont plus de portail vers l'étage précédent : une ancienne
          // partie le perd ; la sortie d'une zone secrète ou d'une salle au trésor, dessinée sur sa fiche, reste
          const own = game.engine.mapOf(run, mapId)?.backPortal
          assert.deepEqual(after.backPortal, own ? before.backPortal : null, `carte ${mapId} : backPortal`)
          continue
        }
        assert.deepEqual(after[key], forHero(key, expected(before[key])), `carte ${mapId} : ${key}`)
      }
    }
    for (const key of ['spawnCounters', 'generatedMaps']) {
      assert.deepEqual(saved(run.world[key]), old.world[key], `monde : ${key}`)
    }
    // la réserve du marchand est gardée ; ce qu'il s'est mis à vendre depuis (les bombes) arrive, réserve pleine
    assert.deepEqual(saved(run.world.shopStock), { ...old.world.shopStock, shop_bomb: 2 }, 'monde : shopStock')
    for (const key of ['gameOver', 'hardcoreDeath', 'victory']) {
      assert.equal(run[key], old[key], key)
    }
    assert.deepEqual(saved(run.metadata), old.metadata)
  })

  test(`ancienne sauvegarde ${situation} : la partie reprend et se rejoue`, () => {
    const { engine } = game
    seeded(31, () => {
      const holder = { run: engine.hydrateRun(fixture(name)) }
      // enregistrer la campagne convertie puis la recharger ne change plus rien
      assert.deepEqual(saved(engine.hydrateRun(saved(holder.run))), saved(holder.run))

      const [{ bot }] = botsFor(game, holder, 5)
      for (let step = 0; step < 200 && !holder.run.gameOver; step += 1) {
        const { action, result } = bot.step()
        assert.ok(!(typeof result === 'string' && result.startsWith('!')), `pas ${step}, ${action} : ${result}`)
        assert.deepEqual(campaignProblems(engine, holder.run), [], `après le pas ${step} (${action})`)
      }
    })
  })
}

test('une ancienne campagne peut accueillir un deuxième personnage', () => {
  const { engine, data } = game
  seeded(32, () => {
    const run = engine.hydrateRun(fixture('v1-camp-with-return'))
    const friend = engine.addPlayer(run, { name: 'Bo', classId: 'mage' })
    assert.equal(friend.id, 'p2')
    assert.equal(friend.mapId, data.MAP_ORDER[0])
    assert.equal(friend.level, 1)
    assert.deepEqual(campaignProblems(engine, run), [])
  })
})

test('une sauvegarde d’une version plus récente du jeu est refusée, pas abîmée', () => {
  const { engine } = game
  const run = seeded(33, () => engine.createRun({ name: 'Aelys', classId: 'mage', difficulty: 'normal' }))
  const future = { ...saved(run), saveVersion: engine.SAVE_VERSION + 1 }
  const untouched = JSON.stringify(future)
  assert.equal(engine.hydrateRun(future), null)
  assert.equal(JSON.stringify(future), untouched)
  assert.equal(engine.hydrateRun(null), null)
})
