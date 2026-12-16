// npm run gen:bestiaire — galerie locale autonome, hors du jeu et des sauvegardes.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { build, createServer } from 'vite'
import vue from '@vitejs/plugin-vue'
import { awakeningArt } from '../src/ui/fx/cerberusAwakening.js'
import { heroSprites } from '../src/game/data/heroSprites.js'

const read = (path) => readFileSync(path, 'utf8')
const uri = (path, mime) => 'data:' + mime + ';base64,' + readFileSync(path).toString('base64')
const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, watch: null, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] },
})

const images = {}
function add(path) {
  images[path] ??= uri('.' + path, 'image/png')
  return path
}
let monsters
try {
  const { catalog } = await server.ssrLoadModule('/scripts/bestiaire/catalog.js')
  monsters = catalog(add)
} finally {
  await server.close()
}
const heroes = ['warrior', 'mage', 'archer'].map((id) => {
  const sprite = heroSprites(id)
  return { idle: add(sprite.idle), hit: add(sprite.hit) }
})
const cinematicImages = Object.fromEntries(
  Object.entries(awakeningArt).map(([key, path]) => [key, uri('.' + path, 'image/png')]),
)
const bundle = await build({
  plugins: [vue()],
  configFile: false,
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    write: false,
    lib: { entry: 'scripts/bestiaire/view.js', name: 'Bestiaire', formats: ['iife'] },
  },
})
const js = [bundle]
  .flat()
  .flatMap((result) => result.output)
  .find((item) => item.type === 'chunk').code
const css = [bundle]
  .flat()
  .flatMap((result) => result.output)
  .filter((item) => item.fileName.endsWith('.css'))
  .map((item) => item.source)
  .join('\n')
const html = read('scripts/bestiaire/view.html')
  .replace('/*SCENE*/', () => css)
  .replace(
    'CINZEL_URL',
    uri('node_modules/@fontsource/cinzel/files/cinzel-latin-700-normal.woff2', 'font/woff2'),
  )
  .replace(
    'LITERATA_URL',
    uri('node_modules/@fontsource/literata/files/literata-latin-400-normal.woff2', 'font/woff2'),
  )
  .replace('/*DATA*/', () =>
    JSON.stringify({ monsters, images, heroes, cinematicImages }).replaceAll('<', '\\u003c'),
  )
  .replace('/*BUNDLE*/', () => js.replaceAll('</script', '<\\/script'))
mkdirSync('docs/outils-dessin', { recursive: true })
writeFileSync('docs/outils-dessin/bestiaire.html', html)
console.log(monsters.length, 'monstres,', monsters.flatMap((m) => m.skills).length, 'compétences')
