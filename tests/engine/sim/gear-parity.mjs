// node tests/engine/sim/gear-parity.mjs [révision avant le catalogue]
// Le chargeur sert deux copies en mémoire, sans modifier la campagne ni le dépôt.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { argv } from 'node:process'
import { createServer } from 'vite'
import { installDeterminism } from '../lib/seed.mjs'

const read = (ref, path) => execFileSync('git', ['show', ref + ':src/game/' + path], { encoding: 'utf8', maxBuffer: 4000000 })
const revision = argv[2] ?? (read('HEAD', 'engine.js').includes('function pickLootBase(') ? 'HEAD' : 'ac653be')
const before = read(revision, 'engine.js')
assert.ok(before.includes('function pickLootBase('), 'Choisir la révision précédant le catalogue')
const engine = readFileSync(new URL('../../../src/game/engine.js', import.meta.url), 'utf8')
const expose = source => source.replaceAll("from './", "from '/src/game/") + '\nexport { buildLootItem }'
const modules = {
  '/reference.js': expose(before).replace("from '/src/game/data'", "from '/reference-data.js'"),
  '/reference-data.js': read(revision, 'data/index.js').replaceAll("from './", "from '/src/game/data/")
    .replace("'/src/game/data/economy'", "'/reference-economy.js'").replace("'/src/game/data/weapons'", "'/reference-weapons.js'"),
  '/reference-economy.js': read(revision, 'data/economy.js'),
  '/reference-weapons.js': read(revision, 'data/weapons.js'),
  '/catalogue.js': expose(engine),
}
const server = await createServer({
  configFile: false, appType: 'custom', logLevel: 'error',
  server: { middlewareMode: true, hmr: false, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
  plugins: [{ name: 'comparaison', resolveId: id => Object.hasOwn(modules, id) ? id : null, load: id => modules[id] }],
})
const draws = 1000
try {
  const old = await server.ssrLoadModule('/reference.js')
  const now = await server.ssrLoadModule('/catalogue.js')
  const data = await server.ssrLoadModule('/src/game/data/index.js')
  function sample(api, seed, classId, difficulty) {
    const restore = installDeterminism(seed)
    try {
      const run = api.createRun({ name: 'Test', classId, difficulty })
      if (seed % 2) api.addPlayer(run, { name: 'Allié', classId: 'mage' })
      const pid = 'p1'
      run.players[pid].level = 1 + seed % 20
      api.navigateToMap(run, pid, data.MAP_ORDER[9])
      return Array.from({ length: draws }, (_, i) => {
        const isBoss = i % 3 === 0
        const options = { run, pid, isBoss, bossId: 'boss_bone_emperor', sourceName: 'Empereur des os',
          rarityBias: i % 5 === 0 ? 'epic' : null, forWielder: i % 7 === 0 ? pid : null,
          forcedRarity: i % 13 === 0 ? 'mythic' : null }
        const item = i % 11 === 0 ? api.buildUniqueItem(run, pid) : api.buildLootItem(options)
        if (api === now) {
          const g = data.GEAR_BY_ID[item.gearId]
          assert.ok(g && g.origin !== 'forge')
          assert.equal(item.rarity, g.rarity)
          assert.equal(item.slot, g.slot)
          assert.equal(item.name, g.name)
          assert.equal(item.icon, g.icon)
          if (item.slot === 'weapon') assert.equal(item.weaponType, g.weaponType)
          if (item.rarity === 'mythic' && isBoss && ['sword','scepter','trinket'].includes(g.type)) assert.equal(g.bossId, options.bossId)
        }
        const result = { ...item, sell: api.sellValueForItem(item) }
        for (const key of ['gearId', 'name', 'icon']) delete result[key]
        return result
      })
    } finally { restore() }
  }
  let seed = 0
  for (const difficulty of ['normal', 'hard', 'hardcore']) {
    for (const classId of Object.keys(data.CLASS_WEAPON_TYPES)) {
      const reference = sample(old, ++seed, classId, difficulty)
      const current = sample(now, seed, classId, difficulty)
      // L'égalité de chaque tirage implique celle des distributions et de toutes les moyennes.
      current.forEach((item, i) => assert.deepEqual(item, reference[i], [difficulty, classId, i].join(' / ')))
    }
  }
  console.log(seed * draws, 'tirages identiques hors identité visuelle et nom, prix de revente inclus.')
} finally { await server.close() }
