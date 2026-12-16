// Trois gestes à partir de bruit filtré. Les résonances très brèves des
// fragments se chevauchent sans former de suite de notes.
export function iceSamples(gesture, rate = 44100) {
  const pcm = new Float32Array(Math.round(rate * 0.8))
  let seed = 7521
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  function sweep(t, length, low, high, width, gain, peak) {
    const start = Math.round(t * rate)
    const n = Math.min(Math.round(length * rate), pcm.length - start)
    let a = 0
    let b = 0
    for (let j = 0; j < n; j++) {
      const k = j / n
      const f = low * (high / low) ** k
      const w = 2 * Math.sin((Math.PI * f) / rate)
      const input = rand() * 2 - 1
      a += w * b
      b += w * (input - a - width * b)
      const envelope = k < peak ? k / peak : ((1 - k) / (1 - peak)) ** 3
      pcm[start + j] += b * gain * envelope
    }
  }
  function fracture(t, mass) {
    sweep(t, 0.19, 650, 90, 0.46, 0.58 * mass, 0.025)
    sweep(t, 0.07, 4100, 980, 0.7, 0.29 * mass, 0.02)
    for (let j = 0; j < 19; j++) {
      const hz = 1250 + rand() * 3600
      sweep(t + rand() ** 2 * 0.21, 0.028 + rand() * 0.1, hz, hz * 0.71, 0.065, 0.056 * mass, 0.055)
    }
  }
  if (gesture === 'slam') {
    // La dalle se soulève, puis cède au contact du poing (image 6).
    sweep(0, 0.79, 58, 158, 0.82, 2.8, 0.49)
    sweep(0.055, 0.56, 125, 360, 0.64, 0.74, 0.54)
    for (let i = 0; i < 12; i++) {
      const t = 0.09 + i * 0.023 + rand() * 0.009
      sweep(t, 0.09, 410 + 520 * rand(), 125, 0.8, 0.1 + i * 0.025, 0.09)
    }
    // Choc mat et front de rupture qui avance de bloc en bloc.
    sweep(0.39, 0.39, 148, 48, 0.26, 3.8, 0.025)
    for (const t of [0.39, 0.432, 0.499, 0.551, 0.615]) {
      const mass = 1 - (t - 0.39) * 2.2
      sweep(t, 0.18, 355 + 240 * rand(), 95, 0.51, 1.7 * mass, 0.035)
      sweep(t, 0.058, 1620, 380, 0.78, 0.44 * mass, 0.03)
    }
    // Petits gravats, irréguliers et de moins en moins forts.
    for (let i = 0; i < 28; i++) {
      const t = 0.45 + rand() * 0.31
      sweep(t, 0.025 + rand() * 0.055, 670 + rand() * 1750, 295, 0.52, (0.8 - t) * 0.68, 0.06)
    }
  } else if (gesture === 'shell') {
    sweep(0, 0.8, 170, 1400, 0.19, 0.39, 0.46)
    for (let j = 0; j < 5; j++) fracture(0.085 * j + 0.12, 0.18 + j * 0.06)
  } else {
    sweep(0, 0.8, 3400, 470, 0.64, 0.15, 0.29)
    for (let j = 0; j < 7; j++) fracture(0.17 + j * 0.075, 0.44 + rand() * 0.37)
  }
  let max = 0.001
  for (const x of pcm) max = Math.max(max, Math.abs(x))
  return pcm.map((x) => (x * 0.85) / max)
}
