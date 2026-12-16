import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { useGame } from './lib/harness.mjs'
import {
  CERBERUS_FORMS,
  MONSTER_FRAMES,
  MONSTER_SPRITES,
  monsterSheet,
} from '../../src/game/data/monsterSprites.js'
import { iceSamples } from '../../src/ui/audio/ice.js'

const game = useGame()

test('bestiaire — chaque nouvelle fiche utilise sept bandes distinctes de cases de 64 pixels', () => {
  const expected = Object.keys(game.data.ENEMY_TEMPLATES)
  const designs = new Set()
  for (const id of expected) {
    const set = id === 'boss_cerberus' ? CERBERUS_FORMS[0] : MONSTER_SPRITES[id]
    const template = game.data.ENEMY_TEMPLATES[id]
    assert.equal(template.asset, set.idle, id)
    assert.equal(set.boss, Boolean(template.isBoss), id)
    for (const pose of ['idle', 'attack', 'cast', 'hit', 'death', 'map-idle', 'map-walk']) {
      const file = set[pose]
      assert.equal(monsterSheet(file).set, set)
      const png = readFileSync(new URL('../..' + file, import.meta.url))
      assert.equal(png.readUInt32BE(16), 64 * MONSTER_FRAMES[pose], file)
      assert.equal(png.readUInt32BE(20), 64, file)
      assertFrameMargins(png, file)
      assert.ok(!designs.has(png.toString('base64')), file)
      designs.add(png.toString('base64'))
    }
  }
})

test('Golem de glace — frappe, carapace et grêle ont chacune leur geste et leur son', async () => {
  const golem = game.data.ENEMY_TEMPLATES.crystal_golem
  assert.equal(golem.name, 'Golem de glace')
  const fx = await game.load('/src/ui/fx/skillFx.js')
  const sounds = await game.load('/src/ui/audio/sfx.js')
  const gestures = golem.skills.map((skill) => fx.fxForSkill(skill))
  assert.deepEqual(
    gestures.map((g) => g.fx),
    ['iceSlam', 'frostShell', 'hailstorm'],
  )
  assert.deepEqual(
    gestures.map((g) => g.sound),
    ['ice-slam', 'ice-shell', 'ice-hail'],
  )
  for (const g of gestures) {
    assert.equal(fx.fxDuration(g.fx), 800)
    assert.ok(sounds.SFX_NAMES.includes(g.sound))
    const pcm = iceSamples(g.sound.slice(4))
    assert.ok(pcm.every((x) => Number.isFinite(x) && Math.abs(x) < 1))
    assert.ok(pcm.some((x) => Math.abs(x) > 0.5))
  }
})

test('Frappe de glace — la roche gronde avant le choc et se tait après les gravats', () => {
  const pcm = iceSamples('slam')
  const energy = (start, end) => {
    const part = pcm.slice(Math.round(44.1 * start), Math.round(44.1 * end))
    return part.reduce((total, x) => total + x * x, 0) / part.length
  }
  assert.ok(energy(200, 350) > 3 * energy(0, 100))
  assert.ok(energy(390, 490) > 3 * energy(200, 350))
  assert.ok(energy(550, 650) > 10 * energy(740, 800))
  // La masse du choc se trouve dans le grave et le bas médium.
  let low = 0
  let power = 0
  for (const x of pcm) {
    low += 0.055 * (x - low)
    power += low * low
  }
  assert.ok(power / pcm.length > 0.5 * energy(0, 800))
})

// L'encodeur de gen-monsters écrit un unique bloc IDAT RGBA sans filtre.
function assertFrameMargins(png, file) {
  const width = png.readUInt32BE(16)
  const data = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)))
  const stride = 4 * width + 1
  const pixels = Array(width / 64).fill(0)
  for (let y = 0; y < 64; y++) {
    assert.equal(data[y * stride], 0, file)
    for (let x = 0; x < width; x++) {
      if (!data[y * stride + 4 * x + 4]) continue
      const n = Math.floor(x / 64)
      const u = x % 64
      pixels[n]++
      if (u === 0 || u === 63 || y === 0 || y > 47) {
        assert.fail(`${file} — pose ${n + 1} coupée ou sous le sol en ${u}, ${y}`)
      }
    }
  }
  assert.ok(
    pixels.every((n) => n > 0),
    file,
  )
}

test('bestiaire interactif — toutes les fiches, formes, attaques normales et compétences du jeu', async () => {
  const { catalog } = await game.load('/scripts/bestiaire/catalog.js')
  const sfx = await game.load('/src/ui/audio/sfx.js')
  const fx = await game.load('/src/ui/fx/skillFx.js')
  const list = catalog((path) => {
    const png = readFileSync(new URL('../..' + path, import.meta.url))
    assert.equal(png.readUInt32BE(16) % png.readUInt32BE(20), 0, path)
    return path
  })
  const templates = game.data.ENEMY_TEMPLATES
  assert.deepEqual(list.map((m) => m.id).sort(), Object.keys(templates).sort())
  for (const m of list) {
    const source = templates[m.id]
    assert.equal(m.idle, source.asset)
    assert.deepEqual(m.forms ?? [], source.pattern?.phaseAssets ?? [])
    assert.equal(m.normal.stance, 'attack')
    assert.ok(sfx.SFX_NAMES.includes(m.normal.sound), m.id)
    assert.deepEqual(
      m.skills.map((s) => s.id),
      source.skills.map((s) => s.id),
    )
    for (const [i, skill] of source.skills.entries()) {
      assert.deepEqual(m.skills[i], { id: skill.id, name: skill.name, ...fx.fxForSkill(skill) })
      assert.ok(m[m.skills[i].stance], skill.id)
    }
  }
})

test('Colisée — le Champion perd son casque à la deuxième phase et conserve ses cinq gestes', async () => {
  const boss = game.data.ENEMY_TEMPLATES.boss_colosseum_champion
  assert.deepEqual(boss.pattern.phaseNames, ['Casqué', 'Sans casque'])
  const [helmet, bare] = boss.pattern.phaseAssets
  assert.equal(helmet, boss.asset)
  const { catalog } = await game.load('/scripts/bestiaire/catalog.js')
  const entry = catalog((path) => path).find((m) => m.id === boss.id)
  for (const [phase, path] of [helmet, bare].entries()) {
    const set = monsterSheet(path).set
    assert.equal(set.id, boss.id)
    assert.equal(set.boss, true)
    assert.equal(set.idle, path)
    assert.deepEqual(entry.phaseActions[phase], { attack: set.attack, cast: set.cast })
    for (const pose of ['idle', 'attack', 'cast', 'hit', 'death']) {
      const file = set[pose]
      assert.equal(monsterSheet(file).set, set)
      const png = readFileSync(new URL('../..' + file, import.meta.url))
      assert.equal(png.readUInt32BE(16), 64 * MONSTER_FRAMES[pose])
      assert.equal(png.readUInt32BE(20), 64)
      assertFrameMargins(png, file)
      if (phase === 1) {
        const original = readFileSync(
          new URL('../..' + monsterSheet(helmet).set[pose], import.meta.url),
        )
        assert.ok(!png.equals(original), pose)
      }
    }
  }
})

test('Chaque grand boss annonce une épreuve de zone différente et les monstres ordinaires ont trois ou quatre sorts', () => {
  const areas = new Set()
  for (const t of Object.values(game.data.ENEMY_TEMPLATES)) {
    if (t.id.startsWith('tutorial_')) continue
    if (!t.isBoss) {
      assert.ok([3, 4].includes(t.skills.length), t.id)
      continue
    }
    const attacks = t.skills.filter((s) => s.area)
    assert.equal(attacks.length, 1, t.id)
    const [area] = attacks
    assert.ok(t.skills.length >= 5 && t.ap >= area.apCost, t.id)
    assert.ok(area.telegraph.text.includes(area.rule), area.id)
    assert.ok(
      t.pattern.phases.some((p) => p.rotation.includes(area.id)),
      area.id,
    )
    assert.ok(!areas.has(area.id), area.id)
    areas.add(area.id)
  }
  assert.equal(areas.size, 15)
})

test('La parade à la vague se lit sans modifier la charge et distingue efforts communs et individuels', async () => {
  const { trialResult } = await game.load('/src/game/data/bossTrials.js')
  const charge = {
    skillId: 'bone_choir',
    replies: [
      { pid: 'p1', actions: ['attack'], spent: 2, left: 2 },
      { pid: 'p2', actions: ['attack'], spent: 2, left: 3 },
    ],
  }
  const before = JSON.stringify(charge)
  for (const pid of ['p1', 'p2']) assert.equal(trialResult(charge, pid).safe, true)
  assert.equal(JSON.stringify(charge), before)
  charge.skillId = 'crypt_knell'
  assert.equal(trialResult(charge, 'p1').safe, true)
  assert.equal(trialResult(charge, 'p2').safe, false)
})

test('Cerbère — trois allures, sept gestes pour chacune et six images par plan de cinématique', () => {
  const pattern = game.data.ENEMY_TEMPLATES.boss_cerberus.pattern
  assert.deepEqual(
    pattern.phaseAssets,
    CERBERUS_FORMS.map((form) => form.idle),
  )
  const paths = new Set()
  for (const form of CERBERUS_FORMS) {
    for (const [pose, count] of Object.entries(MONSTER_FRAMES)) {
      const file = form[pose]
      assert.ok(!paths.has(file), file)
      paths.add(file)
      assert.equal(monsterSheet(file).set, form)
      const png = readFileSync(new URL('../..' + file, import.meta.url))
      assert.equal(png.readUInt32BE(16), 64 * count)
      assertFrameMargins(png, file)
    }
  }
  for (const scene of [...pattern.cinematics.slice(1), pattern.deathScene]) {
    for (const art of [scene.wounded ?? scene.stand, scene.closeUp, scene.roar ?? scene.fall]) {
      const png = readFileSync(new URL('../..' + art.src, import.meta.url))
      assert.equal(png.readUInt32BE(16), art.w * 6, art.src)
      assert.equal(png.readUInt32BE(20), art.h, art.src)
    }
  }
})

test('Décor — une essence par biome et huit poses pour chaque coffre', async () => {
  const { biomeFor } = await game.load('/src/ui/cave/biomes.js')
  const biomes = new Set(Object.keys(game.data.MAPS).map((id) => biomeFor(id).name))
  const check = (name, n = 1) => {
    const png = readFileSync(new URL('../../assets/world/' + name + '.png', import.meta.url))
    assert.equal(png.readUInt32BE(16), 32 * n, name)
    assert.equal(png.readUInt32BE(20), 32, name)
    return png.toString('base64')
  }
  assert.equal(new Set([...biomes].map((name) => check('tree-' + name))).size, biomes.size)
  for (const name of ['reliquary', 'treasure-chest']) {
    assert.notEqual(check(name), check(name + '-open'))
    check(name + '-opening', 8)
  }
})

test('Éveils de Cerbère — les deux passages de phase ont leurs poses et leur accent sonore', async () => {
  const { awakeningArt, awakeningPose } = await game.load('/src/ui/fx/cerberusAwakening.js')
  const { cinematicPlan } = await game.load('/src/ui/fx/bossCinematic.js')
  for (const [key, width, height, count] of [
    ['rise2', 80, 80, 24],
    ['rise3', 80, 80, 24],
    ['head', 96, 80, 12],
    ['mask', 96, 72, 6],
  ]) {
    const png = readFileSync(new URL('../..' + awakeningArt[key], import.meta.url))
    assert.equal(png.readUInt32BE(16), width * count, key)
    assert.equal(png.readUInt32BE(20), height, key)
  }
  for (const [panels, sound] of [
    [1, 'cine-shatter'],
    [3, 'cine-erupt'],
  ]) {
    const plan = cinematicPlan({ panels })
    const impact = plan.cues.find((c) => c.sfx === sound)
    assert.ok(impact)
    assert.equal(awakeningPose(impact.at), 12)
    assert.ok(awakeningPose(impact.at + 320) >= 16)
    const poses = new Set()
    for (let ms = 0; ms < plan.total; ms += 10) poses.add(awakeningPose(ms))
    assert.deepEqual(
      [...poses],
      Array.from({ length: 24 }, (_, i) => i),
    )
  }
})
