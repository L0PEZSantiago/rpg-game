/**
 * Le déroulé de la cinématique d'un boss qui change de phase (components/BossCinematic.vue la joue).
 * Quatre plans, comme une courte scène de film entre deux bandes noires, puis un fondu :
 *
 *   fall   plan large — le boss chancelle, têtes basses ; l'air s'alourdit, un cœur bat
 *   wake   gros plan — un œil s'ouvre (une tête, ou plusieurs l'une après l'autre)
 *   roar   plan large — il se redresse et rugit ; le décor s'embrase
 *   name   le carton — le nom de la phase, la barre de vie qui se remplit
 *   out    fondu au noir, retour au combat
 *
 * Les temps sont en millisecondes depuis le début. Le moteur fait attendre le combat un peu plus
 * longtemps que le total (BOSS_CINEMATIC_MS) : la scène démarre un instant plus tard chez un invité.
 */
export const CINEMATIC_SHOTS = [
  { id: 'fall', at: 0 },
  { id: 'wake', at: 2700 },
  { id: 'roar', at: 4900 },
  { id: 'name', at: 7300 },
  { id: 'out', at: 10000 },
]

/** La durée de toute la scène. */
export const CINEMATIC_TOTAL_MS = 10600

/** Mouvement réduit : seulement le carton, immobile. */
const CALM_SHOTS = [
  { id: 'name', at: 0 },
  { id: 'out', at: 4400 },
]
const CALM_TOTAL_MS = 5000

const at = (id) => CINEMATIC_SHOTS.find((shot) => shot.id === id).at

/**
 * Le gros plan : quand chaque tête ouvre l'œil. Rend, pour `panels` têtes, [{ delay, duration }] en
 * millisecondes depuis le début du plan — une seule tête prend son temps, trois s'enchaînent.
 */
export function closeUpTimings(panels = 1) {
  if (panels <= 1) return [{ delay: 300, duration: 1300 }]
  return Array.from({ length: panels }, (_, index) => ({ delay: 150 + index * 280, duration: 1000 }))
}

/**
 * Le plan de la scène : { shots, cues, total }. `cues` : les bruitages, [{ at, sfx }] (noms de ui/audio/sfx.js).
 * `calm` : mouvement réduit demandé par le joueur.
 */
export function cinematicPlan({ panels = 1, calm = false } = {}) {
  if (calm) {
    return { shots: CALM_SHOTS, cues: [{ at: 120, sfx: 'cine-toll' }], total: CALM_TOTAL_MS }
  }
  const cues = [
    { at: 80, sfx: 'cine-drone' },
    { at: 950, sfx: 'cine-heart' },
    { at: 1800, sfx: 'cine-heart' },
    { at: at('wake') + 40, sfx: 'cine-chains' },
    // l'éclat du regard : à l'instant où l'œil est grand ouvert (quatrième image sur cinq pas)
    ...closeUpTimings(panels).map((eye) => ({ at: at('wake') + eye.delay + Math.round(eye.duration * 0.8), sfx: 'cine-glint' })),
    { at: at('roar') + 60, sfx: 'cine-roar' },
    { at: at('roar') + 420, sfx: 'cine-erupt' },
    { at: at('name') + 60, sfx: 'cine-toll' },
  ]
  return { shots: CINEMATIC_SHOTS, cues, total: CINEMATIC_TOTAL_MS }
}
