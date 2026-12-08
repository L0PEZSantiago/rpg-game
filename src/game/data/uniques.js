/*
 * L'équipement « Unique » : l'arsenal flamboyant des Enfers. Seul Cerbère en laisse — une pièce par
 * joueur présent, toujours pour sa classe. Au-dessus du mythique : cinq bonus, et la forge le pousse
 * jusqu'à +10 (voir UNIQUE_RULES dans le moteur). Chaque pièce a son icône, dessinée pour elle
 * (docs/outils-dessin/make_unique_icons.py).
 */
const ICONS = '/assets/Icons/unique'

export const UNIQUE_GEAR = Object.freeze({
  /** Une arme par type : celle que manie la classe du joueur. */
  weapon: Object.freeze({
    sword: { name: 'Épée flamboyante des Enfers', icon: `${ICONS}/sword.png` },
    axe: { name: 'Hache flamboyante des Enfers', icon: `${ICONS}/axe.png` },
    dagger: { name: 'Dague flamboyante des Enfers', icon: `${ICONS}/dagger.png` },
    bow: { name: 'Arc flamboyant des Enfers', icon: `${ICONS}/bow.png` },
    staff: { name: 'Bâton flamboyant des Enfers', icon: `${ICONS}/staff.png` },
    sickle: { name: 'Faucille flamboyante des Enfers', icon: `${ICONS}/sickle.png` },
    scepter: { name: 'Sceptre flamboyant des Enfers', icon: `${ICONS}/scepter.png` },
    instrument: { name: 'Luth flamboyant des Enfers', icon: `${ICONS}/instrument.png` },
    mace: { name: 'Masse flamboyante des Enfers', icon: `${ICONS}/mace.png` },
  }),
  armor: Object.freeze([{ name: 'Armure flamboyante des Enfers', icon: `${ICONS}/armor.png` }]),
  trinket: Object.freeze([
    { name: 'Anneau flamboyant des Enfers', icon: `${ICONS}/ring.png` },
    { name: 'Amulette flamboyante des Enfers', icon: `${ICONS}/amulet.png` },
  ]),
})
