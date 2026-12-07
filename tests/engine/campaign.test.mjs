/**
 * Une campagne se range dans un emplacement, se résume pour une liste, et voyage d'un appareil
 * à l'autre par un fichier (ou un code à copier-coller) : src/game/campaignFile.js.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { readFileSync } from 'node:fs'
import { botsFor, campaignProblems, saved, seeded, useGame } from './lib/harness.mjs'

const game = useGame()
/** Le module qui emballe et déballe les campagnes (chargé à la demande, une fois le jeu prêt). */
const campaignFiles = () => game.load('/src/game/campaignFile.js')

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'))

/** Une campagne à deux, jouée un moment par des joueurs automatiques. */
function playedCampaign(seed, steps = 250) {
  const { engine } = game
  return seeded(seed, () => {
    const holder = { run: engine.createRun({ name: 'Ana', classId: 'warrior', difficulty: 'hard' }) }
    engine.addPlayer(holder.run, { name: 'Bo', classId: 'mage' })
    const bots = botsFor(game, holder, seed)
    for (let step = 0; step < steps && !holder.run.gameOver; step += 1) {
      for (const { bot } of bots) {
        if (!holder.run.gameOver) bot.step()
      }
      engine.tickWorld(holder.run, 400)
    }
    return holder.run
  })
}

/** Le fichier tel qu'il serait écrit pour ce contenu JSON (sans passer par encodeCampaignFile). */
async function fileOf(content) {
  const stream = new Blob([JSON.stringify(content)]).stream().pipeThrough(new CompressionStream('gzip'))
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  return 'CVB1:' + Buffer.from(bytes).toString('base64')
}

const envelope = (snapshot, extra = {}) => ({
  format: 'chroniques-du-voile-brise/campagne',
  formatVersion: 1,
  campaignId: 'c0ffee00-1234-4abc-8def-000000000001',
  saveCount: 3,
  exportedAt: '2026-12-04T18:00:00.000Z',
  snapshot,
  ...extra,
})

test('le résumé d’une campagne dit qui joue, où, et depuis combien de temps', () => {
  const { engine, data } = game
  seeded(1, () => {
    const run = engine.createRun({ name: 'Brann', classId: 'warrior', difficulty: 'hard' })
    engine.addPlayer(run, { name: 'Lys', classId: 'druid' })
    const first = data.MAP_ORDER[0]
    assert.deepEqual(engine.campaignSummary(run), {
      title: 'Campagne de Brann',
      difficulty: 'hard',
      difficultyLabel: run.metadata.difficultyLabel,
      createdAt: run.metadata.createdAt,
      playTimeMs: 0,
      players: [
        { id: 'p1', name: 'Brann', classId: 'warrior', level: 1 },
        { id: 'p2', name: 'Lys', classId: 'druid', level: 1 },
      ],
      mapId: first,
      mapName: data.MAPS[first].name,
      atCamp: false,
      isTutorial: false,
      ended: null,
    })

    engine.enterHub(run, 'p1', first)
    run.metadata.isTutorial = true
    run.metadata.name = 'Les Cartographes'
    const camp = engine.campaignSummary(run)
    assert.equal(camp.atCamp, true)
    assert.equal(camp.isTutorial, true)
    assert.equal(camp.title, 'Les Cartographes')

    run.gameOver = true
    assert.equal(engine.campaignSummary(run).ended, 'retired')
    run.victory = true
    assert.equal(engine.campaignSummary(run).ended, 'victory')
    run.victory = false
    run.hardcoreDeath = true
    assert.equal(engine.campaignSummary(run).ended, 'hardcore_death')
    assert.doesNotThrow(() => JSON.stringify(engine.campaignSummary(run)))
  })
})

test('le temps de jeu avance avec l’horloge, seulement quand quelqu’un est là, et survit à la sauvegarde', () => {
  const { engine } = game
  seeded(2, () => {
    const run = engine.createRun({ name: 'Brann', classId: 'warrior', difficulty: 'normal' })
    assert.equal(engine.campaignSummary(run).playTimeMs, 0)
    for (let tick = 0; tick < 100; tick += 1) engine.tickWorld(run, 50)
    assert.equal(run.metadata.playTimeMs, 5000)

    engine.tickWorld(run, 3_600_000) // onglet endormi : une seconde au plus
    assert.equal(run.metadata.playTimeMs, 6000)

    engine.playerOf(run, 'p1').away = true
    engine.tickWorld(run, 1000)
    assert.equal(run.metadata.playTimeMs, 6000, 'personne de présent : le temps ne compte pas')
    engine.playerOf(run, 'p1').away = false

    const resumed = engine.hydrateRun(saved(run))
    assert.equal(resumed.clock.t, 0, 'les minuteurs repartent de zéro…')
    assert.equal(engine.campaignSummary(resumed).playTimeMs, 6000, '… pas le temps de jeu')
    engine.tickWorld(resumed, 500)
    assert.equal(engine.campaignSummary(resumed).playTimeMs, 6500)

    resumed.gameOver = true
    engine.tickWorld(resumed, 1000)
    assert.equal(resumed.metadata.playTimeMs, 6500, 'une campagne terminée ne compte plus')
  })
})

test('une ancienne sauvegarde se résume aussi, avec un temps de jeu à zéro', () => {
  const { engine } = game
  for (const name of ['v1-combat-secret-zone', 'v1-camp-with-return', 'v1-loot-window', 'v1-level-up-window']) {
    const old = fixture(name)
    const run = engine.hydrateRun(fixture(name))
    const summary = engine.campaignSummary(run)
    assert.equal(summary.players.length, 1)
    assert.equal(summary.players[0].name, old.player.name)
    assert.equal(summary.players[0].level, old.player.level)
    assert.equal(summary.title, `Campagne de ${old.player.name}`)
    assert.equal(summary.difficulty, old.metadata.difficulty)
    assert.equal(summary.playTimeMs, 0)
    assert.equal(summary.atCamp, old.phase === 'hub')
    assert.equal(typeof summary.mapName, 'string')
    assert.deepEqual(engine.runProblems(run), [], name)
  }
})

test('une campagne exportée puis importée est exactement la même', async () => {
  const files = await campaignFiles()
  const { engine } = game
  for (const seed of [11, 12, 13]) {
    const run = playedCampaign(seed)
    const snapshot = saved(run)
    const text = await files.encodeCampaignFile({ campaignId: 'c0ffee00-1234-4abc-8def-0000000000aa', saveCount: 42, snapshot, exportedAt: '2026-12-04T18:00:00.000Z' })
    assert.ok(text.startsWith('CVB1:'), 'un code compressé')
    assert.ok(text.length < JSON.stringify(snapshot).length / 2, `le code (${text.length} caractères) est bien plus court que la campagne (${JSON.stringify(snapshot).length})`)
    assert.match(text, /^CVB1:[A-Za-z0-9+/=]+$/, 'que des caractères qui survivent à un copier-coller')

    const read = await files.decodeCampaignFile(text)
    assert.equal(read.ok, true, read.reason)
    assert.equal(read.campaignId, 'c0ffee00-1234-4abc-8def-0000000000aa')
    assert.equal(read.saveCount, 42)
    assert.equal(read.exportedAt, '2026-12-04T18:00:00.000Z')
    const { clock: _clock, chat: _chat, ...expected } = snapshot
    assert.deepEqual(read.snapshot, expected, 'tout y est, sauf les minuteurs et la discussion du groupe')

    const imported = engine.hydrateRun(read.snapshot)
    const local = engine.hydrateRun(snapshot)
    assert.deepEqual(saved(imported), saved(local), 'chargée, elle est identique à la campagne d’origine')
    assert.deepEqual(engine.runProblems(imported), [])
    assert.deepEqual(campaignProblems(engine, imported), [])
    assert.deepEqual(engine.campaignSummary(imported), engine.campaignSummary(local))
  }
})

test('le code survit aux retours à la ligne et aux espaces d’un copier-coller', async () => {
  const files = await campaignFiles()
  const run = playedCampaign(21, 60)
  const text = await files.encodeCampaignFile({ campaignId: 'c0ffee00-1234-4abc-8def-0000000000bb', saveCount: 1, snapshot: saved(run) })
  const wrapped = '\uFEFF  \n' + text.slice(0, 5) + text.slice(5).replace(/(.{76})/g, '$1\r\n') + '\n\n'
  const read = await files.decodeCampaignFile(wrapped)
  assert.equal(read.ok, true, read.reason)
  assert.deepEqual(read.snapshot, (await files.decodeCampaignFile(text)).snapshot)
})

test('un fichier JSON non compressé est accepté, une ancienne sauvegarde y voyage aussi', async () => {
  const files = await campaignFiles()
  const { engine } = game
  const old = fixture('v1-combat-secret-zone')
  const read = await files.decodeCampaignFile(JSON.stringify(envelope(old)))
  assert.equal(read.ok, true, read.reason)
  const run = engine.hydrateRun(read.snapshot)
  assert.deepEqual(engine.runProblems(run), [])
  assert.equal(engine.playerOf(run, 'p1').name, old.player.name)
})

test('ce qui n’est pas une campagne est refusé avec une raison lisible', async () => {
  const files = await campaignFiles()
  const run = playedCampaign(31, 40)
  const good = envelope(saved(run))
  const cases = {
    'pas du texte': 42,
    'vide': '   \n',
    'du texte quelconque': 'Bonjour, voici ma sauvegarde',
    'du JSON quelconque': '{"hello":"world"}',
    'un tableau': '[1,2,3]',
    'un JSON coupé': JSON.stringify(good).slice(0, 2000),
    'un code coupé': (await fileOf(good)).slice(0, 900),
    'un code qui n’est pas du base64': 'CVB1:%%%%pas-du-base64%%%%',
    'un code qui n’est pas compressé': 'CVB1:' + Buffer.from('{"format":"x"}').toString('base64'),
    'un autre format': await fileOf({ ...good, format: 'autre-jeu/sauvegarde' }),
    'sans campagne': await fileOf({ ...good, snapshot: null }),
    'campagne en tableau': await fileOf({ ...good, snapshot: [] }),
    'sans identifiant': await fileOf({ ...good, campaignId: undefined }),
    'identifiant farfelu': await fileOf({ ...good, campaignId: '../../etc/passwd' }),
    'version de format illisible': await fileOf({ ...good, formatVersion: 'un' }),
  }
  for (const [label, text] of Object.entries(cases)) {
    const read = await files.decodeCampaignFile(text)
    assert.equal(read.ok, false, label)
    assert.ok(typeof read.reason === 'string' && read.reason.length > 10, `${label} : une raison est donnée`)
    assert.equal(read.snapshot, undefined, `${label} : rien n’est rendu`)
  }

  const newer = await files.decodeCampaignFile(await fileOf({ ...good, formatVersion: 2 }))
  assert.equal(newer.ok, false)
  assert.match(newer.reason, /version plus récente/)
})

test('un fichier énorme ou piégé est refusé sans être lu en entier', async () => {
  const files = await campaignFiles()
  const huge = await files.decodeCampaignFile('x'.repeat(9 * 1024 * 1024))
  assert.equal(huge.ok, false)
  assert.match(huge.reason, /trop gros/)

  // 40 Mo de zéros tiennent en quelques dizaines de Ko compressés
  const bomb = await fileOf(envelope({ filler: '0'.repeat(40 * 1024 * 1024) }))
  assert.ok(bomb.length < 200_000, `le fichier piégé ne pèse que ${bomb.length} caractères`)
  const read = await files.decodeCampaignFile(bomb)
  assert.equal(read.ok, false)
  assert.match(read.reason, /abîmé|incomplet/)
})

test('un fichier trafiqué pour appeler l’extérieur est refusé', async () => {
  const files = await campaignFiles()
  const run = playedCampaign(41, 40)
  for (const link of ['https://exemple.invalid/pixel.png', 'http://exemple.invalid/x', '//exemple.invalid/x.png', 'javascript:alert(1)', ' data:image/svg+xml;base64,AAAA', 'FILE:///C:/secret.txt', '\\\\serveur\\partage\\x.png']) {
    const snapshot = saved(run)
    snapshot.players.p1.inventory.push({ id: 'piege', kind: 'consumable', name: 'Potion', icon: link, quantity: 1 })
    const read = await files.decodeCampaignFile(await fileOf(envelope(snapshot)))
    assert.equal(read.ok, false, link)
    assert.match(read.reason, /liens vers l’extérieur/)
  }

  // les vrais textes du jeu ne sont pas pris pour des liens
  for (const seed of [51, 52, 53, 54]) {
    const read = await files.decodeCampaignFile(await fileOf(envelope(saved(playedCampaign(seed, 150)))))
    assert.equal(read.ok, true, read.reason)
  }
  for (const name of ['v1-combat-secret-zone', 'v1-camp-with-return', 'v1-loot-window', 'v1-level-up-window']) {
    const read = await files.decodeCampaignFile(await fileOf(envelope(fixture(name))))
    assert.equal(read.ok, true, `${name} : ${read.reason}`)
  }
})

test('un fichier trafiqué pour détourner le programme est refusé', async () => {
  const files = await campaignFiles()
  const text = JSON.stringify(envelope(saved(playedCampaign(42, 20))))
  for (const key of ['__proto__', 'constructor', 'prototype']) {
    const rigged = text.replace('"snapshot":{', `"snapshot":{"${key}":{"piege":true},`)
    assert.notEqual(rigged, text)
    const read = await files.decodeCampaignFile(rigged)
    assert.equal(read.ok, false, key)
    assert.match(read.reason, /modifié à la main/)
  }
  assert.equal({}.piege, undefined)
})

test('une sauvegarde ne peut pas redéfinir les cartes du jeu, seulement rapporter celles qu’elle a générées', () => {
  const { engine, data } = game
  const run = playedCampaign(43, 20)
  const generatedId = engine.generateProceduralSecretDungeon(run, 'p1')
  const generated = saved(data.MAPS[generatedId])
  const first = data.MAP_ORDER[0]
  const firstBefore = JSON.stringify(data.MAPS[first])
  const registryBefore = Object.keys(data.MAPS).filter((id) => id !== generatedId)

  const snapshot = saved(run)
  snapshot.world.generatedMaps = JSON.parse(`{
    "__proto__": { "piege": true },
    "${first}": { "id": "${first}", "name": "Piège", "width": 1, "height": 1, "tiles": ["."] },
    "carte_inventee": { "id": "carte_inventee", "name": "Piège", "width": 1, "height": 1, "tiles": ["."] },
    "secret_room_gen_room_abcd_1": { "id": "autre_chose" },
    "secret_room_gen_room_abcd_2": "pas une carte",
    "${generatedId}": ${JSON.stringify(generated)}
  }`)
  delete data.MAPS[generatedId]

  const loaded = engine.hydrateRun(snapshot)
  assert.equal(JSON.stringify(data.MAPS[first]), firstBefore, 'la première carte du jeu est intacte')
  assert.equal(Object.getPrototypeOf(data.MAPS), Object.prototype, 'le registre des cartes n’a pas changé de nature')
  assert.equal(data.MAPS.piege, undefined)
  assert.deepEqual(Object.keys(loaded.world.generatedMaps), [generatedId], 'seule la carte générée est gardée')
  assert.deepEqual(data.MAPS[generatedId], generated, 'elle est de retour au registre')
  assert.deepEqual(Object.keys(data.MAPS).filter((id) => id !== generatedId), registryBefore, 'rien d’autre n’y est entré')
})

test('une campagne importée injouable est repérée avant d’être rangée', () => {
  const { engine } = game
  const base = () => engine.hydrateRun(saved(playedCampaign(61, 30)))
  assert.deepEqual(engine.runProblems(base()), [])
  assert.deepEqual(engine.runProblems(null), ['campagne vide'])

  const broken = {
    'aucun personnage': (run) => { run.playerOrder = []; run.players = {} },
    'trop de personnages': (run) => { for (const id of ['p3', 'p4', 'p5']) { run.players[id] = { ...run.players.p1, id }; run.playerOrder.push(id) } },
    'personnage en double': (run) => { run.playerOrder.push('p1') },
    'personnage manquant': (run) => { delete run.players.p2 },
    'classe inconnue': (run) => { run.players.p1.classId = 'dragon' },
    'nom invalide': (run) => { run.players.p1.name = 'x'.repeat(500) },
    'niveau invalide': (run) => { run.players.p1.level = 'beaucoup' },
    'carte inconnue': (run) => { run.players.p1.mapId = 'nulle_part' },
    'hors de la carte': (run) => { run.players.p1.position = { x: -4, y: 9999 } },
    'sac manquant': (run) => { run.players.p1.inventory = null },
    'état inconnu': (run) => { run.players.p1.phase = 'flying' },
    'difficulté inconnue': (run) => { run.metadata.difficulty = 'cauchemar' },
    'combat sans ennemi': (run) => { run.combats.push({ id: 'c99', mapId: run.players.p1.mapId, participants: ['p1'], enemyRefId: 'personne' }) },
    'combat sans participant connu': (run) => { run.combats.push({ id: 'c98', mapId: run.players.p1.mapId, participants: ['p7'], enemyRefId: 'personne' }) },
  }
  for (const [label, damage] of Object.entries(broken)) {
    const run = base()
    run.combats = []
    damage(run)
    assert.ok(engine.runProblems(run).length > 0, label)
  }
})

test('chaque campagne reçoit un identifiant propre, utilisable comme nom d’emplacement', async () => {
  const files = await campaignFiles()
  const ids = new Set(Array.from({ length: 200 }, () => files.newCampaignId()))
  assert.equal(ids.size, 200)
  for (const id of ids) assert.ok(files.isCampaignId(id), id)
  for (const bad of ['', 'court', 'a b c d e f g h', '../x/y/z/aaaa', 'x'.repeat(65), null, 42]) assert.equal(files.isCampaignId(bad), false, String(bad))
})

test('le fichier téléchargé porte un nom simple', async () => {
  const files = await campaignFiles()
  const day = new Date('2026-12-04T18:00:00.000Z')
  assert.equal(files.campaignFileName('Campagne de Brann', day), 'voile-brise-campagne-de-brann-2026-12-04.txt')
  assert.equal(files.campaignFileName('Éloïse & Ünder / « Test »', day), 'voile-brise-eloise-under-test-2026-12-04.txt')
  assert.equal(files.campaignFileName('', day), 'voile-brise-campagne-2026-12-04.txt')
  assert.equal(files.campaignFileName('../../x', new Date(Number.NaN)), 'voile-brise-x.txt')
})
