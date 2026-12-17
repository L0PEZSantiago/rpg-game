/**
 * Le peuplement des étages (décisions de l'utilisateur, 2026-12-10) :
 *   - « par zone, et aussi en multi, je veux max 2 à 3 pnj » : deux ou trois personnages par étage, au
 *     hasard, jamais plus — seul comme à plusieurs (la carte agrandie garde les mêmes, répartis entre
 *     ses parties). La forge runique, l'autel lunaire, le cercle rituel, l'autel assiégé et la cage
 *     d'un événement sont des objets : ils ne comptent pas ;
 *   - « je veux 2 fois moins de ressource dans les maps, les ressources récoltables j'entends » : la
 *     moitié des ressources à récolter posées au hasard (les filons des zones et des recoins restent).
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { campaignProblems, seeded, useGame } from './lib/harness.mjs'

const game = useGame({ camp: 'bare' })

/** Une campagne à `players` joueurs, menée sur les `count` premières cartes du parcours (toutes par défaut) : rend l'état de chaque étage. */
function tour(players, seed, count = Infinity) {
  const { engine, data } = game
  return seeded(seed, () => {
    const run = engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'normal' })
    for (let n = 1; n < players; n += 1) engine.addPlayer(run, { name: ['Bo', 'Cy', 'Dee'][n - 1], classId: 'mage' })
    const floors = []
    for (const mapId of data.MAP_ORDER.slice(0, count)) {
      for (const pid of run.playerOrder) engine.navigateToMap(run, pid, mapId)
      floors.push({ mapId, state: run.world.maps[mapId], run })
    }
    return floors
  })
}

const HARVEST = (data) => new Set(Object.keys(data.RESOURCE_TABLE))

test('deux ou trois personnages par étage, jamais plus — seul et à plusieurs ; les objets ne comptent pas', () => {
  const { engine, data } = game
  assert.deepEqual([engine.NPC_RULES.fewest, engine.NPC_RULES.most], [2, 3])
  const seen = { counts: new Set(), objects: 0, lostMerchants: 0, askers: 0 }
  for (const players of [1, 2, 4]) {
    for (let seed = 1; seed <= 10; seed += 1) {
      for (const { mapId, state, run } of tour(players, seed * 7919 + players)) {
        const label = `${players} joueur(s), graine ${seed}, ${mapId}`
        const people = state.npcs.filter(engine.isNpcPerson)
        assert.ok(people.length <= engine.NPC_RULES.most, `${label} : ${people.length} personnages (${people.map((npc) => npc.role).join(', ')})`)
        seen.counts.add(people.length)
        seen.objects += state.npcs.length - people.length
        // ceux qui tiennent à la carte sont toujours là : chaque donneur de quête dessiné sur elle…
        for (const quest of (data.MAPS[mapId].npcs ?? []).filter((npc) => npc.role === 'quest' && (npc.spawnChance ?? 1) >= 1)) {
          assert.ok(state.npcs.some((npc) => npc.id === quest.id), `${label} : ${quest.name} (quête) est là`)
        }
        // … l'artisan en cage d'un étage dont c'est l'événement…
        if (state.event?.kind === 'prisoner') assert.ok(state.npcs.some((npc) => npc.id === state.event.npcId), `${label} : la cage de l’événement est là`)
        // … et le marchand égaré qu'annonce la règle de l'étage
        if ((state.modifiers ?? []).includes('lost_merchant')) {
          seen.lostMerchants += 1
          assert.ok(state.npcs.some((npc) => npc.role === 'wandering_merchant'), `${label} : le marchand égaré est là`)
        }
        // s'il reste de la place après ceux qui tiennent à la carte, l'artisan qui attend qu'on l'aide la prend
        // avant les services : l'artificier à partir de la deuxième carte (le campement est nu), puis lui et
        // l'enchanteresse, un étage chacun, à partir de la troisième
        const stays = people.filter((npc) => npc.fixed || ['quest', 'hell_keeper', 'prisoner'].includes(npc.role) || (npc.role === 'wandering_merchant' && (state.modifiers ?? []).includes('lost_merchant'))).length
        if (data.MAP_ORDER.indexOf(mapId) >= 1 && people.length > stays) {
          seen.askers += 1
          const index = data.MAP_ORDER.indexOf(mapId)
          const asker = index < data.ARTISANS.enchanter.fromMap ? 'artificer' : ['artificer', 'enchanter'][index % 2]
          assert.ok(people.some((npc) => npc.artisan === asker), `${label} : ${asker} passe avant ${people.map((npc) => npc.role).join(', ')}`)
        }
        // un PNJ par case, et la campagne reste valide
        assert.equal(new Set(state.npcs.map((npc) => `${npc.x},${npc.y}`)).size, state.npcs.length, `${label} : un PNJ par case`)
      }
    }
  }
  assert.ok(seen.counts.has(2) && seen.counts.has(3), `des étages à deux et à trois personnages (${[...seen.counts]})`)
  assert.ok(seen.objects > 0, 'forges, autels et cercles se posent toujours en plus')
  assert.ok(seen.lostMerchants > 0, 'la règle du marchand égaré se tire encore')
  assert.ok(seen.askers > 100, `l’artificier ou l’enchanteresse ont eu leur place sur ${seen.askers} étages`)
  const [{ run }] = tour(2, 5, 3)
  assert.deepEqual(campaignProblems(game.engine, run), [])
})

test('à trois personnages, le PNJ aux énigmes d’un étage à portail secret passe avant les services (son énigme ouvre le portail)', () => {
  const { engine, data } = game
  // première carte, campement nu : le donneur de quête et l'artisan en cage restent toujours ; le troisième,
  // quand il y en a un, est le PNJ aux énigmes — pas le soigneur ni le joueur de dés, dessinés eux aussi —
  // sauf sur un étage qui annonce un marchand égaré : la règle de l'étage le promet, il prend la place
  const mapId = data.MAP_ORDER[0]
  assert.ok(data.MAPS[mapId].secretPortal, 'la première carte cache un portail secret')
  const thirds = {}
  let twos = 0
  for (let seed = 1; seed <= 30; seed += 1) {
    const [{ state }] = tour(1, seed * 104729, 1)
    const people = state.npcs.filter(engine.isNpcPerson)
    if (people.length === 2) twos += 1
    const roles = people.map((npc) => npc.role).sort()
    assert.ok(roles.includes('quest') && roles.includes('prisoner'), `graine ${seed} : ${roles}`)
    const lost = (state.modifiers ?? []).includes('lost_merchant')
    if (lost) assert.ok(roles.includes('wandering_merchant'), `graine ${seed} : le marchand égaré annoncé est là`)
    if (people.length === 3 && !lost) {
      const third = roles.find((role) => role !== 'quest' && role !== 'prisoner')
      thirds[third] = (thirds[third] ?? 0) + 1
    }
  }
  assert.deepEqual(Object.keys(thirds), ['lore'], `le troisième : ${JSON.stringify(thirds)}`)
  // deux ou trois, à pile ou face (la carte en tire toujours plus : quête, cage, énigmes, soigneur, dés…)
  assert.ok(twos >= 6 && twos <= 24, `${twos} étages à deux personnages sur 30`)
})

test('deux fois moins de ressources à récolter, seul et à plusieurs ; les filons des zones et des recoins restent', async () => {
  const { engine, data } = game
  const tools = await game.load('/src/game/data/tools.js')
  assert.equal(engine.HARVEST_SHARE, 0.5)
  const harvest = HARVEST(data)
  // ce que les règles posent au hasard sur un étage du parcours, avant d'en retirer la moitié (en moyenne)
  const promised = (mapId, players) => {
    const index = data.MAP_ORDER.indexOf(mapId)
    const map = data.MAPS[mapId]
    const drawn = (map.resources ?? []).filter((entry) => harvest.has(entry.type)).length
    const saltpeter = tools.SALTPETER_RULES.chance + tools.SALTPETER_RULES.secondChance
    const regional = data.REGIONAL_NODES.filter((rule) => index >= rule.fromMap).reduce((sum, rule) => sum + rule.chance + (rule.secondChance ?? 0), 0)
    // une partie ajoutée : deux ressources de la carte, et une de chaque matériau sûr de la région
    const sure = data.REGIONAL_NODES.filter((rule) => index >= rule.fromMap && rule.chance >= 1).length
    const part = ((map.resources ?? []).length ? 2 : 0) + sure
    return drawn + saltpeter + regional + (players - 1) * part
  }
  for (const players of [1, 3]) {
    let found = 0
    let expected = 0
    let zone = 0
    for (let seed = 1; seed <= 12; seed += 1) {
      for (const { mapId, state } of tour(players, seed * 6151 + players)) {
        const gathered = state.resources.filter((entry) => harvest.has(entry.type))
        found += gathered.filter((entry) => !entry.zone).length
        zone += gathered.filter((entry) => entry.zone).length
        expected += promised(mapId, players)
        // chaque filon, arbre ou nœud rare dessiné par une zone de l'étage est là, tous (seul : la carte n'a que ses quatre zones)
        if (players === 1 && Array.isArray(state.assembled)) {
          const marks = state.assembled.map((id) => data.ZONES.find((entry) => entry.id === id)).filter(Boolean).reduce((sum, entry) => sum + [...entry.tiles.join('')].filter((mark) => 'vtg'.includes(mark)).length, 0)
          assert.ok(gathered.filter((entry) => entry.zone).length >= marks, `${mapId} : ${marks} filon(s) dessiné(s) par ses zones, tous là`)
        }
      }
    }
    const ratio = found / expected
    // (la brume épaisse ajoute parfois un cristal que le calcul ne compte pas : un peu plus que la moitié)
    assert.ok(ratio > 0.42 && ratio < 0.6, `${players} joueur(s) : ${found} ressources pour ${expected.toFixed(0)} promises, soit ${ratio.toFixed(2)}`)
    assert.ok(zone > 0, `${players} joueur(s) : les filons des zones et des recoins sont toujours là`)
  }
})
