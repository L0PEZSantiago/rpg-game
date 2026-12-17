/**
 * Simulateur d'équilibrage du solo, sans navigateur.
 *
 *   npm run sim:balance                       toutes les classes, 20 campagnes chacune
 *   node tests/engine/sim/balance.mjs --runs=40 --classes=warrior,mage --profil=optimise
 *
 * Un joueur automatique « appliqué » joue la campagne carte après carte : il ouvre les coffres,
 * récolte, s'équipe au mieux, améliore son équipement, prend ses passifs, puis affronte chaque
 * monstre et le boss, en repartant de tous ses points de vie et de mana à chaque combat. Pour
 * chaque combat on note en combien de tours du joueur le monstre tombe (les tours du monstre ne
 * comptent pas, une action bonus de rapidité non plus) et ce que le combat a coûté.
 *
 * Options :
 *   --runs=N            campagnes par classe (20)
 *   --classes=a,b       classes jouées (toutes)
 *   --profil=normal|optimise|les-deux     (les-deux)
 *       normal    : passifs équilibrés, améliorations sûres (réussite ≥ 75 %), butin d'une partie simple
 *       optimise  : passifs offensifs, améliorations poussées, donjon secret de chaque carte,
 *                   coffres rouverts deux fois (comme un joueur qui marchande et fabrique)
 *   --difficulte=normal|hard|hardcore     (normal)
 *   --niveau=carte      le personnage arrive sur chaque carte au niveau qu'elle annonce (au lieu du
 *                       niveau gagné en jouant) : ce que donnerait un joueur qui s'entraîne beaucoup
 *   --ordre=monstres    le joueur affronte les monstres de base avant d'avoir ouvert les coffres de la
 *                       carte (par défaut il fouille d'abord) : la vérité est entre les deux
 *   --ressources=garde  points de vie et mana ne remontent pas tout seuls entre deux combats, comme en
 *                       jeu : le héros boit ses potions, et va se faire soigner (« repos ») quand il est
 *                       trop blessé pour repartir. Mesure l'usure, pas seulement la durée d'un combat
 *   --immortel          en hardcore, la campagne continue après une mort (le combat reste compté comme
 *                       perdu) : sans cela presque aucune campagne ne dépasse le premier boss
 *   --cible=N           nombre de tours visé pour un monstre de base (4)
 *   --mannequin         les monstres de base ont des points de vie sans fin pendant 5 tours : mesure
 *                       les dégâts cumulés avant chaque tour, pour régler les points de vie
 *   --plan=fichier.json multiplicateurs à l'essai, par rang de carte, appliqués par-dessus le moteur :
 *                       { "basicHp": [..18], "basicAttack": [..18], "bossHp": [..18], "bossAttack": [..18] }
 *   --fabrique          le joueur automatique monte la forge du campement, améliore ses outils et
 *                       forge son équipement dès qu'il le peut : dit à quelle carte chaque palier
 *                       (rare, épique, légendaire) est vraiment forgé, et si la pièce est portée.
 *                       Il rate le jeu de la forge (« bonne » facture) ; --fabrique=parfait : il le
 *                       réussit toujours (facture « parfaite »)
 *   --detail            tableau par classe
 *   --calibrer          calcule le réglage des monstres (ENEMY_TUNING) qui suit l'escalier de
 *                       staircase.mjs, dans les trois difficultés, et l'affiche pour le recopier dans
 *                       le moteur (--runs : campagnes par classe à chaque passe, 10 par défaut ;
 *                       --seulement=hardcore : une seule difficulté, les autres gardent le réglage du moteur ;
 *                       --calibrer=boss : la vie et l'attaque des boss de fin de parcours seulement, le reste
 *                       garde le réglage du moteur ;
 *                       --calibrer=fin : la pente douce des points de vie à partir de la carte du Monarque de
 *                       l'ombre seulement, STAIRCASE.lateHp, sans rien rejouer : le reste garde le réglage du moteur ;
 *                       --calibrer=danger : l'attaque des monstres de base à partir de la même carte seulement,
 *                       pour que le danger monte d'une marche à chaque carte, STAIRCASE.lateDanger ; 320 campagnes
 *                       par passe et par difficulté, quelques minutes ; --seulement=hard pour une seule difficulté)
 *   --json              résultat brut en JSON
 *
 * La variable d'environnement ENGINE_PATH fait jouer une autre copie du moteur.
 */
import { readFileSync } from 'node:fs'
import process from 'node:process'
import { loadGame } from '../lib/load.mjs'
import { PROFILES, mean, playCampaign, summarize } from './balance-lib.mjs'
import { applyStatFloors, calibrateBasic, calibrateBossFights, calibrateBossLength, calibrateBosses, calibrateLateDanger, calibrateLateHp, measureMaps, tuningSource } from './staircase.mjs'

/* ── Options ─────────────────────────────────────────────────────────────────────────────── */

function readOptions(argv) {
  const options = { runs: 20, classes: null, profil: 'les-deux', difficulte: 'normal', niveau: 'jeu', ordre: 'coffres', ressources: 'pleines', cible: 4, immortel: false, fabrique: false, calibrer: false, seulement: '', mannequin: false, plan: null, detail: false, json: false }
  for (const arg of argv) {
    const [key, value] = arg.replace(/^--/, '').split('=')
    if (key === 'runs' || key === 'cible') options[key] = Number(value)
    else if (key === 'classes') options.classes = value.split(',')
    else if (key === 'plan') options.plan = JSON.parse(readFileSync(value, 'utf8'))
    else if (key in options) options[key] = value ?? true
    else throw new Error(`Option inconnue : ${arg}`)
  }
  return options
}

const pct = (value) => (Number.isNaN(value) ? '   —' : `${String(Math.round(value * 100)).padStart(3)} %`)
const num = (value, digits = 1) => (Number.isNaN(value) || value == null ? '  —' : value.toFixed(digits).padStart(5))

function printTable(title, rows, wear = false) {
  console.log(`\n${title}`)
  console.log(`carte                        niv   PV monstre  att. | tours  p10   méd.  moy.   p90 | < cible | victoires | PV perdus (moy., p90) | mana${wear ? ' | mana au départ | repos avant | potions bues' : ''}`)
  for (const row of rows) {
    const s = row.summary
    console.log(
      `${row.label.padEnd(28)} ${num(s.level)} ${num(s.enemyHp, 0).padStart(8)} ${num(s.enemyAttack, 0)} |      ${num(s.turnsP10)} ${num(s.turnsMedian)} ${num(s.turnsMean)} ${num(s.turnsP90)} |  ${pct(s.underTarget)} |     ${pct(s.winRate)} |        ${pct(s.hpLost)}  ${pct(s.hpLostP90)} | ${pct(s.manaSpent)}${wear ? ` |          ${pct(s.manaAtStart)} |       ${pct(s.rests)} | ${num(s.potions, 2)}` : ''}`,
    )
  }
}

function printDummy(title, rows) {
  console.log(`\n${title}`)
  console.log('carte                        niv   PV monstre | dégâts cumulés avant le tour 2 / 3 / 4 / 5 (médiane)      | avant le tour 4 : p75    p90 | PV pour tenir 3 tours pleins (p90) ÷ PV actuels')
  for (const row of rows) {
    const s = row.summary
    const c = s.cumulative
    if (!c[2]) continue
    console.log(
      `${row.label.padEnd(28)} ${num(s.level)} ${num(s.enemyHp, 0).padStart(8)}   | ${c.map((entry) => num(entry?.median ?? NaN, 0).padStart(7)).join(' ')}                         | ${num(c[2].p75, 0).padStart(12)} ${num(c[2].p90, 0).padStart(6)} | ×${(c[2].p90 / s.enemyHp).toFixed(2)}`,
    )
  }
}

/**
 * Ce que le joueur « fabrique » a réussi : pour chaque étape (niveau de forge, rang d'outil, premier
 * équipement forgé de chaque palier), la carte où elle arrive — au plus tôt, médiane, au plus tard —
 * et la part des campagnes qui y arrivent. Les cartes sont comptées à partir de 1, comme le joueur les voit.
 */
function craftReport(works) {
  const line = (label, maps, extra = {}) => {
    const sorted = maps.filter((value) => value != null).map((value) => value + 1).sort((a, b) => a - b)
    return { label, share: sorted.length / Math.max(1, works.length), first: sorted[0] ?? null, median: sorted[Math.floor((sorted.length - 1) / 2)] ?? null, last: sorted.at(-1) ?? null, ...extra }
  }
  const firstForged = (work, rarity) => work.forged.find((piece) => piece.rarity === rarity)?.mapIndex
  const rows = [
    line('Forge niveau 2', works.map((work) => work.forge[2])),
    line('Forge niveau 3', works.map((work) => work.forge[3])),
    line('Pioche en fer', works.map((work) => work.tools.pickaxe2)),
    line('Pioche en obsidienne', works.map((work) => work.tools.pickaxe3)),
    line('Faucille runique', works.map((work) => work.tools.sickle4)),
  ]
  for (const [rarity, label] of [['uncommon', 'peu commun'], ['rare', 'rare'], ['epic', 'épique'], ['legendary', 'légendaire']]) {
    const pieces = works.flatMap((work) => work.forged.filter((piece) => piece.rarity === rarity))
    rows.push(line(`Premier équipement ${label}`, works.map((work) => firstForged(work, rarity)), {
      pieces: pieces.length / Math.max(1, works.length),
      worn: pieces.length ? pieces.filter((piece) => piece.worn).length / pieces.length : NaN,
    }))
  }
  return rows
}

function printCraft(rows, runs) {
  console.log(`\nFabrique (${runs} campagnes) : à quelle carte chaque étape arrive`)
  console.log('étape                            campagnes | carte : au plus tôt  médiane  au plus tard | pièces par campagne | portées')
  for (const row of rows) {
    const map = (value) => (value == null ? '  —' : String(value).padStart(3))
    console.log(
      `${row.label.padEnd(32)} ${pct(row.share)}    |        ${map(row.first)}          ${map(row.median)}       ${map(row.last)}        | ${row.pieces == null ? '                   ' : `       ${num(row.pieces)}       `} | ${row.worn == null ? '' : pct(row.worn)}`,
    )
  }
}

/* ── Programme ───────────────────────────────────────────────────────────────────────────── */

const options = readOptions(process.argv.slice(2))
const enginePath = process.env.ENGINE_PATH
const { engine, data, close } = await loadGame(enginePath ? { enginePath } : undefined)

if (options.calibrer) {
  const pctText = (value) => `${(value * 100).toFixed(0)} %`
  const runs = options.runs === 20 ? 10 : options.runs
  const bossOnly = options.calibrer === 'boss'
  const lateOnly = options.calibrer === 'fin'
  const lateRamp = (difficulty) => {
    for (const change of calibrateLateHp({ engine, data, difficulty })) {
      console.log(`${difficulty} : carte ${change.index + 1} (${data.MAP_ORDER[change.index]}), points de vie × ${change.before} → × ${change.after}, ${Math.round(change.hpBefore)} → ${Math.round(change.hpAfter)} PV en moyenne`)
    }
  }
  // (--calibrer=danger : le danger des cartes de fin seulement, par l'attaque de leurs monstres ; --seulement=hard pour une difficulté)
  if (options.calibrer === 'danger') {
    const pctOf = (value) => (value * 100).toFixed(1)
    for (const difficulty of options.seulement ? options.seulement.split(',') : ['normal', 'hard', 'hardcore']) {
      const { targets, measured, changes } = calibrateLateDanger({ engine, data, difficulty, ...(options.runs === 20 ? {} : { runs: options.runs }), log: (line) => console.log(line) })
      console.log(`${difficulty} : marche    ${targets.map(pctOf).join(' ')}`)
      console.log(`${difficulty} : obtenu    ${measured.hpLost.map(pctOf).join(' ')}`)
      console.log(`${difficulty} : victoires ${measured.wins.map(pctOf).join(' ')}`)
      console.log(`${difficulty} : tours     ${measured.turns.map((value) => value.toFixed(2)).join(' ')}`)
      for (const change of changes) console.log(`${difficulty} : carte ${change.index + 1} (${data.MAP_ORDER[change.index]}), attaque × ${change.before} → × ${change.after}`)
    }
    console.log('\nÀ recopier dans src/game/engine.js :\n')
    console.log(tuningSource(engine.ENEMY_TUNING))
    await close()
    process.exit(0)
  }
  if (lateOnly) {
    for (const difficulty of ['normal', 'hard', 'hardcore']) lateRamp(difficulty)
    console.log('\nÀ recopier dans src/game/engine.js :\n')
    console.log(tuningSource(engine.ENEMY_TUNING))
    await close()
    process.exit(0)
  }
  for (const difficulty of bossOnly ? [] : options.seulement ? options.seulement.split(',') : ['normal', 'hard', 'hardcore']) {
    const { targets } = calibrateBasic({ engine, data, difficulty, runs, log: (line) => console.log(line) })
    const raised = applyStatFloors({ engine, data, difficulty })
    if (raised.length) console.log(`${difficulty} : statistiques relevées pour ne pas redescendre, cartes ${raised.map((index) => index + 1).join(', ')}`)
    // la pente douce de fin de parcours passe après l'escalier : elle baisse les points de vie qu'il vient de poser
    lateRamp(difficulty)
    // et le danger de fin de parcours après elle : l'attaque rattrape ce que les combats raccourcis ne coûtent plus
    calibrateLateDanger({ engine, data, difficulty, log: (line) => console.log(line) })
    const measured = measureMaps({ engine, data, difficulty, runs })
    console.log(`\n${difficulty} : carte, tours (marche → obtenu), points de vie perdus (marche → obtenu), victoires, PV et attaque moyens du monstre`)
    data.MAP_ORDER.forEach((mapId, index) => {
      console.log(
        `${String(index).padStart(2)} ${mapId.padEnd(27)} ${targets.turns[index].toFixed(2)} → ${measured.turns[index].toFixed(2)}   ${pctText(targets.hpLost[index])} → ${pctText(measured.hpLost[index])}   ${pctText(measured.wins[index])}   ${Math.round(measured.enemyHp[index])}  ${measured.enemyAttack[index].toFixed(1)}`,
      )
    })
  }
  // (--calibrer=boss : les boss des premières cartes restent ceux du moteur)
  if (!bossOnly) calibrateBosses({ engine, data })
  // la vie d'abord (elle ne change pas ce qu'enlève un tour du boss), puis l'attaque
  calibrateBossLength({ engine, data, runs, log: (line) => console.log(line) })
  calibrateBossFights({ engine, data, runs, log: (line) => console.log(line) })
  console.log('\nÀ recopier dans src/game/engine.js :\n')
  console.log(tuningSource(engine.ENEMY_TUNING))
  await close()
  process.exit(0)
}

const classes = options.classes ?? data.CLASS_DEFINITIONS.map((entry) => entry.id)
const wear = options.ressources === 'garde'
const profiles = options.profil === 'les-deux' ? [PROFILES.normal, PROFILES.optimise] : [PROFILES[options.profil]]
if (profiles.some((profile) => !profile)) throw new Error(`Profil inconnu : ${options.profil}`)

const output = {}
for (const profile of profiles) {
  const all = []
  const levels = []
  const works = []
  for (const classId of classes) {
    for (let seed = 1; seed <= options.runs; seed += 1) {
      const result = playCampaign({ engine, data, classId, seed: seed * 7919 + classes.indexOf(classId) * 104729, profile, options })
      for (const fight of result.fights) all.push({ ...fight, classId })
      levels.push(result.level)
      works.push({ classId, ...result.works, left: result.materials })
    }
  }

  const byMap = (list) =>
    data.MAP_ORDER.map((mapId, index) => ({
      label: `${String(index).padStart(2)} ${mapId}`,
      index,
      summary: summarize(list.filter((fight) => fight.mapIndex === index), options.cible),
    })).filter((row) => row.summary.fights)

  const basic = all.filter((fight) => !fight.boss && !fight.secret)
  const bosses = all.filter((fight) => fight.boss && !fight.secret)
  const hidden = all.filter((fight) => !fight.boss && fight.secret)
  output[profile.id] = {
    basic: byMap(basic),
    bosses: byMap(bosses),
    secrets: byMap(hidden),
    byClass: Object.fromEntries(classes.map((classId) => [classId, byMap(basic.filter((fight) => fight.classId === classId))])),
    finalLevel: mean(levels),
    ...(options.fabrique ? { fabrique: craftReport(works) } : {}),
  }

  if (options.json) continue
  const head = `Profil ${profile.label} — ${classes.length} classe(s) × ${options.runs} campagne(s), difficulté ${options.difficulte}${options.niveau === 'carte' ? ', niveau des cartes' : ''}${options.ordre === 'monstres' ? ', monstres d’abord' : ''}${options.ressources === 'garde' ? ', ressources gardées' : ''}${options.immortel ? ', sans mort définitive' : ''}${options.plan ? ', plan à l’essai' : ''} — niveau final moyen ${mean(levels).toFixed(1)}`
  console.log(`\n══ ${head}`)
  if (options.mannequin) {
    printDummy('Monstres de base, mesure au mannequin', output[profile.id].basic)
  } else {
    printTable(`Monstres de base (cible : au moins ${options.cible} tours du joueur)`, output[profile.id].basic, wear)
  }
  printTable('Boss', output[profile.id].bosses, wear)
  if (hidden.length && !options.mannequin) printTable('Monstres de base des zones secrètes (rang de la carte d’origine)', output[profile.id].secrets, wear)
  if (options.fabrique) printCraft(output[profile.id].fabrique, works.length)
  if (options.detail) {
    console.log('\nMédiane des tours par classe (monstres de base)')
    console.log(`carte                        ${classes.map((classId) => classId.slice(0, 8).padStart(9)).join('')}`)
    for (const row of output[profile.id].basic) {
      const cells = classes.map((classId) => {
        const entry = output[profile.id].byClass[classId].find((candidate) => candidate.index === row.index)
        if (!entry) return '        —'
        const value = options.mannequin ? entry.summary.cumulative[2]?.median : entry.summary.turnsMedian
        return num(value ?? NaN, options.mannequin ? 0 : 1).padStart(9)
      })
      console.log(`${row.label.padEnd(28)} ${cells.join('')}`)
    }
  }
}

if (options.json) console.log(JSON.stringify(output))
await close()
