/**
 * Le déroulé des cinématiques d'un boss (components/BossCinematic.vue les joue) : de courtes scènes de
 * film entre deux bandes noires, en quatre plans puis un fondu.
 *
 * Il change de phase (`kind: 'phase'`) :
 *   fall   plan large — le boss chancelle, têtes basses ; l'air s'alourdit, un cœur bat
 *   wake   gros plan — un œil s'ouvre (une tête, ou plusieurs l'une après l'autre)
 *   roar   plan large — il se redresse et rugit ; le décor s'embrase
 *   name   le carton — le nom de la phase, la barre de vie qui se remplit
 *   out    fondu au noir, retour au combat
 *
 * Il meurt (`kind: 'death'`) :
 *   blow   plan large — le dernier coup : un éclair, il vacille
 *   dusk   gros plan — les regards s'éteignent, l'un après l'autre
 *   drop   plan large — il s'effondre et vire à la cendre ; le décor retombe
 *   rest   le carton — il est tombé ; sa barre de vie se vide
 *   out    fondu au noir, retour à la salle
 *
 * Les temps sont en millisecondes depuis le début. Pour un changement de phase, le moteur fait attendre
 * le combat un peu plus longtemps que le total (BOSS_CINEMATIC_MS) : la scène démarre un instant plus
 * tard chez un invité. À sa mort le combat est fini : rien n'attend.
 */
export const CINEMATIC_SHOTS = [
  { id: 'fall', at: 0 },
  { id: 'wake', at: 2700 },
  { id: 'roar', at: 4900 },
  { id: 'name', at: 7300 },
  { id: 'out', at: 10000 },
]

/** La durée de la scène d'un changement de phase. */
export const CINEMATIC_TOTAL_MS = 10600

export const DEATH_SHOTS = [
  { id: 'blow', at: 0 },
  { id: 'dusk', at: 1900 },
  { id: 'drop', at: 4800 },
  { id: 'rest', at: 7400 },
  { id: 'out', at: 10200 },
]

/** La durée de la scène de sa mort. */
export const DEATH_TOTAL_MS = 10800

/** Mouvement réduit : seulement le carton, immobile. */
const CALM = {
  phase: { shots: [{ id: 'name', at: 0 }, { id: 'out', at: 4400 }], total: 5000 },
  death: { shots: [{ id: 'rest', at: 0 }, { id: 'out', at: 4400 }], total: 5000 },
}

const at = (shots, id) => shots.find((shot) => shot.id === id).at

/**
 * Le gros plan : quand chaque tête ouvre l'œil (ou le ferme, à sa mort). Rend, pour `panels` têtes,
 * [{ delay, duration }] en millisecondes depuis le début du plan — une seule tête prend son temps,
 * plusieurs s'enchaînent ; à sa mort elles s'éteignent plus lentement.
 */
export function closeUpTimings(panels = 1, kind = 'phase') {
  if (kind === 'death') {
    return Array.from({ length: Math.max(1, panels) }, (_, index) => ({ delay: 350 + index * 650, duration: 900 }))
  }
  if (panels <= 1) return [{ delay: 300, duration: 1300 }]
  return Array.from({ length: panels }, (_, index) => ({ delay: 150 + index * 280, duration: 1000 }))
}

/**
 * Le plan de la scène : { shots, cues, total }. `cues` : les bruitages, [{ at, sfx }] (noms de ui/audio/sfx.js).
 * `kind` : 'phase' ou 'death' ; `calm` : mouvement réduit demandé par le joueur.
 */
export function cinematicPlan({ kind = 'phase', panels = 1, calm = false } = {}) {
  const death = kind === 'death'
  if (calm) {
    return { ...CALM[death ? 'death' : 'phase'], cues: [{ at: 120, sfx: 'cine-toll' }] }
  }
  if (death) {
    const dusk = at(DEATH_SHOTS, 'dusk')
    const drop = at(DEATH_SHOTS, 'drop')
    return {
      shots: DEATH_SHOTS,
      total: DEATH_TOTAL_MS,
      cues: [
        { at: 40, sfx: 'cine-blow' },
        { at: 900, sfx: 'cine-heart' },
        // une plainte par regard qui s'éteint, au moment où la paupière se ferme
        ...closeUpTimings(panels, 'death').map((eye) => ({ at: dusk + eye.delay + Math.round(eye.duration * 0.4), sfx: 'cine-whimper' })),
        { at: drop + 60, sfx: 'cine-calm' },
        // il touche le sol
        { at: drop + 1250, sfx: 'slam' },
        { at: at(DEATH_SHOTS, 'rest') + 60, sfx: 'cine-toll' },
        { at: at(DEATH_SHOTS, 'rest') + 900, sfx: 'cine-rest' },
      ],
    }
  }
  const wake = at(CINEMATIC_SHOTS, 'wake')
  const cues = [
    { at: 80, sfx: 'cine-drone' },
    { at: 950, sfx: 'cine-heart' },
    { at: 1800, sfx: 'cine-heart' },
    { at: wake + 40, sfx: panels === 3 ? 'cine-inhale' : 'cine-chains' },
    // l'éclat du regard : à l'instant où l'œil est grand ouvert (quatrième image sur cinq pas)
    ...closeUpTimings(panels).map((eye) => ({ at: wake + eye.delay + Math.round(eye.duration * 0.8), sfx: 'cine-glint' })),
    { at: at(CINEMATIC_SHOTS, 'roar') + 620, sfx: panels === 3 ? 'cine-erupt' : 'cine-shatter' },
    { at: at(CINEMATIC_SHOTS, 'roar') + 810, sfx: 'cine-roar' },
    { at: at(CINEMATIC_SHOTS, 'roar') + 1250, sfx: panels === 3 ? 'cine-choir' : 'cine-pack' },
    { at: at(CINEMATIC_SHOTS, 'name') + 60, sfx: 'cine-toll' },
  ]
  return { shots: CINEMATIC_SHOTS, cues, total: CINEMATIC_TOTAL_MS }
}
