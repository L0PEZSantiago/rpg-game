/**
 * Session de test : lie un moteur, une campagne et un personnage.
 *
 * Les tests et le joueur automatique (bot.mjs) passent par elle pour agir « au nom de »
 * ce personnage sans répéter (run, pid) partout. Plusieurs sessions peuvent partager la
 * même campagne : elles reçoivent alors le même `holder`, pour qu'un rechargement de la
 * sauvegarde (reload) vaille pour toutes.
 *
 *   const holder = { run: engine.createRun({ name, classId, difficulty }) }
 *   const alice = sessionFor(engine, holder, holder.run.playerOrder[0])
 *   alice.call('attemptMove', 1, 0)
 */

function leadingParams(fn) {
  const match = /^(?:async\s+)?function\s*[\w$]*\s*\(([^)]*)\)/.exec(fn.toString())
  return (match?.[1] ?? '').split(',').map((part) => part.trim().split(/[\s=]/)[0])
}

export function sessionFor(engine, holder, pid) {
  const signatures = new Map()
  const signatureOf = (name) => {
    if (!signatures.has(name)) signatures.set(name, leadingParams(engine[name]))
    return signatures.get(name)
  }
  const me = () => engine.playerOf(holder.run, pid)

  return {
    pid,
    get run() {
      return holder.run
    },
    /** Appelle une fonction du moteur ; `run` et le personnage sont fournis si elle les attend. */
    call(name, ...args) {
      const [first, second] = signatureOf(name)
      if (first === 'run' && second === 'pid') return engine[name](holder.run, pid, ...args)
      if (first === 'run') return engine[name](holder.run, ...args)
      return engine[name](...args)
    },
    me,
    pos: () => me().position,
    setPos: (cell) => {
      me().position = { x: cell.x, y: cell.y }
    },
    mapId: () => me().mapId,
    map: () => engine.currentMap(holder.run, pid),
    mapState: () => engine.currentMapState(holder.run, pid),
    combat: () => engine.combatOf(holder.run, pid),
    phase: () => me().phase,
    loot: () => me().pendingLootModal,
    clearLoot: () => {
      me().pendingLootModal = null
      return null
    },
    levelUp: () => me().levelUpModal,
    over: () => holder.run.gameOver,
    // ce que l'hôte fait tourner pour la carte de ce personnage
    enemyMoveOptions: (enemy) => engine.getEnemyMoveOptions(holder.run, me().mapId, enemy),
    moveEnemy: (enemy, nx, ny) => engine.moveEnemyTo(holder.run, enemy, nx, ny),
    stepNpcs: () => engine.stepWanderingNpcs(holder.run, me().mapId),
    enemyAt: (x, y) => engine.enemyAtPosition(holder.run, x, y, me().mapId),
    isCellFree: (x, y) => engine.isCellFreeForEnemy(holder.run, me().mapId, x, y),
    /** Passe la campagne par une sauvegarde puis un chargement, comme le ferait l'application. */
    reload() {
      holder.run = engine.hydrateRun(JSON.parse(JSON.stringify(holder.run)))
      return null
    },
    raw: () => JSON.stringify(holder.run),
  }
}

/** Session du premier personnage d'une campagne (le solo). */
export function soloSession(engine, run) {
  return sessionFor(engine, { run }, run.playerOrder[0])
}
