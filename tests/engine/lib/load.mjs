/**
 * Charge un module du jeu hors navigateur, via le chargeur SSR de Vite
 * (imports sans extension, JSON, alias : exactement comme dans l'application).
 *
 *   const { engine, data, close } = await loadGame()
 *   …
 *   await close()
 */
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const ROOT = fileURLToPath(new URL('../../../', import.meta.url))

export async function loadGame({ enginePath = '/src/game/engine.js' } = {}) {
  const server = await createServer({
    root: ROOT,
    configFile: false,
    appType: 'custom',
    logLevel: 'error',
    server: { middlewareMode: true, hmr: false, watch: null, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  })
  const engine = await server.ssrLoadModule(enginePath)
  const data = await server.ssrLoadModule('/src/game/data/index.js')
  return { engine, data, close: () => server.close() }
}
