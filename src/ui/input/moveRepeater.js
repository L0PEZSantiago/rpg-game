/**
 * Marche « case par case » commune au clavier, au pad tactile et à la manette, à vitesse bridée :
 * un pas n'est jamais joué avant la fin du délai depuis le pas précédent — ni en maintenant la
 * direction, ni en martelant la touche. Marteler ne va donc jamais plus vite que maintenir.
 *
 * - Direction maintenue : un pas tout de suite si le délai est écoulé, puis un pas par délai.
 * - Appui pendant le délai : il est gardé en mémoire (un seul pas, le dernier demandé — pas une
 *   file) et joué dès que le délai est écoulé, même si la touche est déjà relâchée.
 * - Plusieurs sources peuvent maintenir une direction en même temps ; la plus récente l'emporte,
 *   et relâcher rend la main à la précédente.
 *
 * `interval` : le délai entre deux pas, en millisecondes — un nombre, ou une fonction relue à chaque
 * pas (la vitesse de déplacement du héros change avec son équipement).
 * `now`, `setTimer`, `clearTimer` : l'horloge et les minuteurs (remplacés dans les tests).
 */
export function createMoveRepeater(onStep, {
  interval = 253,
  now = () => performance.now(),
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
} = {}) {
  const held = []
  let active = null
  // un appui arrivé pendant le délai : { dx, dy }, joué au prochain pas permis
  let queued = null
  let lastStepAt = -Infinity
  let timer = null

  const delay = () => Math.max(1, Number(typeof interval === 'function' ? interval() : interval) || 253)
  const readyAt = () => lastStepAt + delay()

  function cancel() {
    if (timer != null) clearTimer(timer)
    timer = null
  }

  function schedule() {
    cancel()
    timer = setTimer(tick, Math.max(0, readyAt() - now()))
  }

  function step(dir) {
    queued = null
    lastStepAt = now()
    onStep(dir.dx, dir.dy)
    // (onStep a pu tout relâcher : on ne reprogramme que s'il reste une direction tenue)
    if (active) schedule()
    else cancel()
  }

  function tick() {
    timer = null
    // l'appui gardé en mémoire est le plus récent : il passe avant une direction tenue plus ancienne
    const dir = queued ?? active
    if (!dir) return
    if (now() < readyAt()) {
      // (minuteur parti un peu tôt : on attend le reste)
      schedule()
      return
    }
    step(dir)
  }

  return {
    press(id, dx, dy) {
      const index = held.findIndex((entry) => entry.id === id)
      if (index >= 0) {
        if (held[index].dx === dx && held[index].dy === dy) return
        held.splice(index, 1)
      }
      held.push({ id, dx, dy })
      active = held[held.length - 1]
      if (now() >= readyAt()) {
        step(active)
        return
      }
      // trop tôt : cet appui attend la fin du délai (et sera joué même si la touche est relâchée d'ici là)
      queued = { dx, dy }
      if (timer == null) schedule()
    },
    release(id) {
      const index = held.findIndex((entry) => entry.id === id)
      if (index < 0) return
      held.splice(index, 1)
      active = held[held.length - 1] ?? null
      if (!active) {
        // plus rien de tenu : seul un appui gardé en mémoire reste à jouer
        if (!queued) cancel()
        return
      }
      // la direction tenue avant reprend la main, au rythme de la marche
      if (timer == null) {
        if (now() >= readyAt()) step(active)
        else schedule()
      }
    },
    releaseAll() {
      held.length = 0
      active = null
      queued = null
      cancel()
    },
  }
}
