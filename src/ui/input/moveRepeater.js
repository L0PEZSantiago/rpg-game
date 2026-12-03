/**
 * Répétition de déplacement « case par case » commune au clavier, au pad
 * tactile et à la manette : un pas immédiat à l'appui, puis une cadence fixe
 * tant que la direction est maintenue (indépendante de l'auto-répétition de l'OS).
 *
 * Plusieurs sources peuvent maintenir une direction en même temps ; la plus
 * récente l'emporte, et relâcher rend la main à la précédente.
 */
export function createMoveRepeater(onStep, { firstDelay = 240, interval = 190 } = {}) {
  const held = []
  let active = null
  let timer = null

  function schedule(delay) {
    clearTimeout(timer)
    timer = setTimeout(tick, delay)
  }

  function tick() {
    if (!active) return
    onStep(active.dx, active.dy)
    if (active) schedule(interval)
  }

  function sync() {
    const top = held[held.length - 1] ?? null
    if (!top) {
      active = null
      clearTimeout(timer)
      timer = null
      return
    }
    if (active && active.dx === top.dx && active.dy === top.dy) {
      active = top
      return
    }
    active = top
    onStep(top.dx, top.dy)
    if (active) schedule(firstDelay)
  }

  return {
    press(id, dx, dy) {
      const index = held.findIndex((entry) => entry.id === id)
      if (index >= 0) {
        if (held[index].dx === dx && held[index].dy === dy) return
        held.splice(index, 1)
      }
      held.push({ id, dx, dy })
      sync()
    },
    release(id) {
      const index = held.findIndex((entry) => entry.id === id)
      if (index < 0) return
      held.splice(index, 1)
      sync()
    },
    releaseAll() {
      held.length = 0
      sync()
    },
  }
}
