// Icônes des menus : barre du jeu (ordinateur et téléphone), menu du jeu, écran-titre.
// Toile de 24 × 24, pixels 1 à 22 (le bord reçoit le contour), centre en (12, 12).

function star(s, mat, cx, cy, ro, ri, points = 5, rot = -Math.PI / 2) {
  const pts = []
  for (let i = 0; i < points * 2; i += 1) {
    const r = i % 2 ? ri : ro
    const a = rot + (i * Math.PI) / points
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
  }
  s.poly(mat, pts)
}

/** Lame droite, pointe vers (tx, ty), garde à (bx, by). */
function blade(s, { tip, base, blade: steel = 'steel', guard = 'gold', grip = 'leather', width = 3, guardSpan = 4, gripLen = 4 }) {
  const [tx, ty] = tip
  const [bx, by] = base
  const len = Math.hypot(tx - bx, ty - by)
  const ux = (tx - bx) / len
  const uy = (ty - by) / len
  const nx = -uy
  const ny = ux
  const h = width / 2
  s.poly(steel, [
    [bx + nx * h, by + ny * h],
    [tx - ux * 2 + nx * h, ty - uy * 2 + ny * h],
    [tx + ux * 0.5, ty + uy * 0.5],
    [tx - ux * 2 - nx * h, ty - uy * 2 - ny * h],
    [bx - nx * h, by - ny * h],
  ])
  s.thin('white', bx + ux * 1.5 - nx * 0.4, by + uy * 1.5 - ny * 0.4, tx - ux * 2.5, ty - uy * 2.5)
  s.line(guard, bx - nx * guardSpan, by - ny * guardSpan, bx + nx * guardSpan, by + ny * guardSpan, 2)
  s.line(grip, bx - ux * 1.2, by - uy * 1.2, bx - ux * gripLen, by - uy * gripLen, 2)
  s.disc(guard, bx - ux * (gripLen + 1.2), by - uy * (gripLen + 1.2), 1.5)
}

function book(s, cover, x0 = 4, y0 = 2, w = 15, h = 19) {
  s.rect('paper', x0 + 2, y0 + 1, w, h)
  s.rect(cover, x0, y0, w, h)
  s.rect(cover, x0 - 1, y0 + 1, 2, h - 2)
  s.rect('paper', x0 + 1, y0 + h, w, 1)
  s.rect('gold', x0, y0, 2, 2)
  s.rect('gold', x0, y0 + h - 2, 2, 2)
}

/**
 * Icônes de menu dessinées à la main, ailleurs que dans ce script : le générateur garde le fichier
 * tel qu'il est dans assets/Icons/menu/ (le dessin de MENU ne sert alors qu'aux planches).
 * « bag » : sac sur plaque bleu nuit, 32 × 32, ajouté par la session de refonte graphique le 2026-12-16.
 */
export const MENU_HAND_DRAWN = new Set(['bag'])

export const MENU = {
  /** Sac / inventaire : sac de cuir à rabat, boucle dorée, sangles. */
  bag: (s) => {
    // poignée d'abord (la découpe ne garde que son arc), puis le sac par-dessus
    s.ring('wood', 12, 6.5, 2.6, 4.4)
    s.cut((c) => c.rect('#', 0, 6, 24, 18))
    s.ellipse('red', 12, 15.5, 9.5, 6.6)
    s.rect('red', 3, 9, 18, 7)
    s.rect('cloth', 3, 15, 4, 5)
    s.rect('cloth', 17, 15, 4, 5)
    s.poly('leather', [[3, 8], [21, 8], [20, 13], [12, 15.5], [4, 13]])
    s.thin('bronze', 4, 9, 20, 9)
    s.rect('gold', 10, 12, 4, 4)
    s.rect('hole', 11, 13, 2, 2)
  },
  /** Compétences : une épée croisée avec un bâton à cristal. */
  skills: (s) => {
    s.line('wood', 19.5, 21.5, 7, 7, 2)
    s.disc('cyan', 6, 5.5, 3.4)
    s.ring('gold', 6, 5.5, 3.4, 4.6)
    s.rect('glint', 5, 4, 1, 1)
    blade(s, { tip: [21, 2], base: [8.5, 15.5], width: 3, guardSpan: 3.6, gripLen: 3.8 })
  },
  /** Talents : un petit arbre de médaillons reliés, le sommet allumé. */
  talents: (s) => {
    s.line('gold', 12, 5, 5, 13, 2.2)
    s.line('gold', 12, 5, 19, 13, 2.2)
    s.line('gold', 5, 13, 5, 19.5, 2.2)
    s.line('gold', 19, 13, 19, 19.5, 2.2)
    s.line('gold', 12, 5, 12, 20, 2.2)
    for (const [x, y] of [[5, 13], [19, 13], [5, 19.5], [19, 19.5], [12, 20]]) {
      s.disc('gold', x, y, 3)
      s.disc('blue', x, y, 1.6)
    }
    s.disc('gold', 12, 5, 3.8)
    star(s, 'sun', 12, 5.2, 2.6, 1.1, 5)
    s.disc('gold', 12, 13, 2.8)
    s.disc('sun', 12, 13, 1.5)
  },
  /** Caractéristiques / personnage : buste de chevalier casqué. */
  character: (s) => {
    s.poly('blue', [[2, 22], [3, 17], [7, 14.5], [17, 14.5], [21, 17], [22, 22]])
    s.rect('gold', 11, 15, 2, 7)
    s.ellipse('steel', 12, 9, 6.4, 7.4)
    s.rect('steel', 6, 9, 13, 6)
    s.rect('hole', 8, 9, 9, 2)
    s.rect('hole', 11, 11, 3, 3)
    s.poly('red', [[11, 0.5], [16, 2], [14, 4], [11, 3]])
    s.thin('white', 8, 5, 9, 3)
  },
  /** Quêtes : parchemin déroulé, point d'exclamation doré et sceau de cire. */
  quests: (s) => {
    s.rect('paper', 5, 3, 14, 17)
    s.ellipse('wood', 5, 11.5, 1.6, 9)
    s.ellipse('wood', 19, 11.5, 1.6, 9)
    s.rect('bronze', 4, 1, 2, 1)
    s.rect('bronze', 18, 21, 2, 1)
    s.rect('paper', 6, 2, 12, 1)
    s.rect('gold', 11, 5, 3, 8)
    s.rect('gold', 11, 15, 3, 2)
    s.disc('red', 16, 18.5, 2.6)
    s.poly('red', [[14.5, 20], [15.5, 23], [16.5, 20.5]])
    s.rect('glint', 15, 17, 1, 1)
  },
  /** Groupe / jouer à plusieurs : deux compagnons côte à côte, bleu et rouge. */
  party: (s) => {
    s.disc('flesh', 15.5, 7, 3.6)
    s.poly('red', [[9.5, 21.5], [10.5, 14], [13, 11.5], [18, 11.5], [21, 14], [22, 21.5]])
    s.rect('wood', 12, 3, 7, 2)
    s.disc('flesh', 8, 9, 3.8)
    s.poly('blue', [[1.5, 22], [2.5, 16], [5, 13.5], [11, 13.5], [13.5, 16], [14.5, 22]])
    s.rect('steel', 4, 4.5, 8, 2)
    s.rect('gold', 7, 15, 2, 7)
    s.set(7, 9, 'pupil')
    s.set(16, 7, 'pupil')
  },
  /** Menu du jeu : roue dentée de bronze, gemme au centre. */
  system: (s) => {
    for (let i = 0; i < 8; i += 1) {
      const a = (i * Math.PI) / 4
      s.line('steel', 12, 12, 12 + Math.cos(a) * 10.4, 12 + Math.sin(a) * 10.4, 4)
    }
    s.disc('steel', 12, 12, 8)
    s.disc('hole', 12, 12, 4.2)
    s.disc('ruby', 12, 12, 2.6)
    s.set(11, 11, 'glint')
  },
  /** Équipement et butin : coffre ouvert, casque et pièces. */
  gear: (s) => {
    s.rect('wood', 2, 12, 20, 10)
    s.rect('gold', 2, 12, 20, 2)
    s.rect('gold', 11, 15, 3, 4)
    s.rect('hole', 12, 16, 1, 2)
    s.poly('wood', [[2, 12], [4, 5], [20, 5], [22, 12]])
    s.rect('gold', 3, 5, 18, 1)
    s.disc('steel', 9, 8.5, 4.2)
    s.rect('steel', 5, 8, 8, 4)
    s.rect('hole', 6, 8, 6, 1)
    s.rect('hole', 8, 9, 2, 3)
    s.ellipse('gold', 16, 10.5, 3, 1.4)
    s.ellipse('gold', 18, 9, 2.4, 1.2)
    s.set(15, 10, 'glint')
  },
  /** Jouer : écu frappé d'une épée dressée. */
  play: (s) => {
    s.poly('steel', [[4, 3], [20, 3], [20, 12], [12, 22], [4, 12]])
    s.poly('crimson', [[6, 5], [18, 5], [18, 12], [12, 19.5], [6, 12]])
    blade(s, { tip: [12, 1], base: [12, 15], width: 2.6, guardSpan: 4, gripLen: 3.4 })
  },
  /** Continuer : livre marqué d'un signet rouge. */
  continue: (s) => {
    book(s, 'blue', 4, 2, 15, 19)
    s.poly('red', [[13, 0.5], [17, 0.5], [17, 11], [15, 9], [13, 11]])
    s.ring('gold', 10.5, 13, 2, 3.4)
  },
  /** Campagnes : carte dépliée, chemin pointillé et croix rouge. */
  campaigns: (s) => {
    s.poly('paper', [[2, 4], [8, 2], [16, 4], [22, 2], [22, 20], [16, 22], [8, 20], [2, 22]])
    s.thin('bronze', 8, 2, 8, 20)
    s.thin('bronze', 16, 4, 16, 22)
    for (const [x, y] of [[4, 18], [6, 16], [8, 15], [10, 13], [12, 12], [14, 10]]) s.set(x, y, 'blood')
    s.line('red', 15, 5, 19, 9, 1.6)
    s.line('red', 19, 5, 15, 9, 1.6)
    s.ellipse('leaf', 6, 8, 2.4, 1.6)
    s.ellipse('blue', 18, 17, 2.6, 1.6)
  },
  /** Tutoriel : livre vert frappé d'un point d'interrogation doré. */
  tutorial: (s) => {
    book(s, 'emerald', 4, 2, 15, 19)
    s.art(9, 5, ['.gggg.', 'gg..gg', '....gg', '...gg.', '..gg..', '..gg..', '......', '..gg..', '..gg..'], { g: 'gold' })
  },
  /** Légende du Voile : grimoire pourpre, l'œil du Voile sur la couverture. */
  lore: (s) => {
    book(s, 'crimson', 4, 2, 15, 19)
    s.ellipse('gold', 12, 11.5, 5, 3.2)
    s.ellipse('purple', 12, 11.5, 3.6, 2.2)
    s.disc('void', 12, 11.5, 1.2)
    s.thin('gold', 12, 5, 12, 7)
    s.thin('gold', 12, 16, 12, 18)
  },
  /** Chroniques : parchemins roulés, plume et encrier. */
  chronicles: (s) => {
    s.rect('paper', 2, 15, 15, 5)
    s.ellipse('paper', 2, 17.5, 1.6, 2.6)
    s.ellipse('bronze', 17, 17.5, 1.6, 2.6)
    s.rect('paper', 4, 9, 13, 5)
    s.ellipse('paper', 4, 11.5, 1.6, 2.6)
    s.ellipse('bronze', 17, 11.5, 1.6, 2.6)
    s.rect('ink', 17, 17, 5, 5)
    s.rect('dark', 17, 16, 5, 1)
    s.poly('white', [[22, 0.5], [18, 2], [14, 8], [13, 12], [17, 9], [21, 4]])
    s.thin('bone', 21, 1, 18, 16)
  },
  /** Reprendre : épée dressée, prête au combat. */
  resume: (s) => {
    blade(s, { tip: [20.5, 2], base: [8.5, 14], width: 3.2, guardSpan: 4.4, gripLen: 4.4 })
    s.set(21, 7, 'spark')
    s.set(16, 1, 'spark')
  },
  /** Écran-titre : château et sa porte. */
  title: (s) => {
    s.rect('stone', 3, 9, 18, 13)
    for (const x of [3, 7, 11, 15, 19]) s.rect('stone', x, 6, 2, 3)
    s.rect('stone', 1, 4, 5, 18)
    s.rect('stone', 18, 4, 5, 18)
    for (const x of [1, 4, 18, 21]) s.rect('stone', x, 2, 2, 2)
    s.disc('wood', 12, 16, 3.6)
    s.rect('wood', 8.5, 16, 7, 6)
    s.thin('iron', 12, 13, 12, 21)
    s.rect('hole', 3, 9, 1, 3)
    s.rect('hole', 20, 9, 1, 3)
    s.poly('crimson', [[3, 0.5], [7, 1.5], [3, 2.5]])
  },
  /** Abandonner : drapeau blanc déchiré sur une hampe brisée. */
  abandon: (s) => {
    s.line('wood', 4, 22, 5, 2, 1.8)
    s.poly('white', [[6, 2], [20, 3], [17, 6], [21, 9], [16, 10], [19, 13], [6, 13]])
    s.thin('slate', 9, 6, 13, 6)
    s.thin('slate', 9, 9, 12, 9)
    s.set(4, 22, 'wood')
  },
  /** Outils de test : marteau et clé croisés. */
  'test-tools': (s) => {
    s.line('wood', 3, 21, 14, 10, 2.2)
    s.poly('iron', [[10, 6], [15, 1], [22, 8], [17, 13]])
    s.thin('steel', 12, 5, 16, 1)
    s.line('steel', 20, 21, 8, 9, 2.2)
    s.disc('steel', 6.5, 7.5, 3.6)
    s.cut((c) => c.rect('#', 3, 4, 3, 3))
    s.disc('steel', 20.5, 21, 1.6)
  },
  /** Interagir : main ouverte qui touche une étincelle. */
  interact: (s) => {
    star(s, 'sun', 17, 5.5, 5, 1.8, 4, 0)
    s.rect('flesh', 4, 12, 11, 7)
    for (const x of [4, 7, 10, 13]) s.rect('flesh', x, 7, 2, 5)
    s.rect('flesh', 15, 13, 3, 3)
    s.rect('cloth', 5, 19, 9, 3)
    s.set(17, 5, 'glint')
  },
  /** Changer de cible : réticule et deux flèches qui tournent. */
  'target-cycle': (s) => {
    s.ring('red', 12, 12, 4.4, 6)
    s.rect('red', 11, 4, 2, 4)
    s.rect('red', 11, 16, 2, 4)
    s.rect('red', 4, 11, 4, 2)
    s.rect('red', 16, 11, 4, 2)
    s.ring('green', 12, 12, 8.6, 10.2)
    s.cut((c) => c.poly('#', [[12, 12], [24, 0], [24, 7]]))
    s.cut((c) => c.poly('#', [[12, 12], [0, 24], [0, 17]]))
    s.poly('green', [[18, 0.5], [23, 3], [19, 6]])
    s.poly('green', [[6, 23.5], [1, 21], [5, 18]])
    s.rect('glint', 11, 11, 2, 2)
  },
}
