/** Hasard et horloge déterministes pour rejouer exactement la même partie. */

export function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const RealDate = Date
const FIXED_NOW = RealDate.UTC(2026, 0, 1, 12, 0, 0)

/** Remplace Math.random et fige l'heure. Renvoie une fonction qui remet tout en place. */
export function installDeterminism(seed) {
  const realRandom = Math.random
  Math.random = mulberry32(seed)
  class FixedDate extends RealDate {
    constructor(...args) {
      if (args.length) super(...args)
      else super(FIXED_NOW)
    }
    static now() {
      return FIXED_NOW
    }
  }
  globalThis.Date = FixedDate
  return () => {
    Math.random = realRandom
    globalThis.Date = RealDate
  }
}
