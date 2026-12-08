/*
 * La Salle des Enfers : une carte à part, hors du parcours, avec un seul habitant — Cerbère.
 *
 * On n'y entre pas par hasard. Il faut d'abord résoudre l'énigme d'une carte pour ouvrir sa zone
 * secrète ; là, avec de la chance, attend le Passeur. Sa propre énigme est bien plus tordue : qui y
 * répond juste voit s'ouvrir un portail des Enfers. Une seule tentative pour tout le groupe.
 */
export const HELL_HALL_ID = 'hell_hall'

/** Le Passeur : ce qu'il dit quand on l'approche. */
export const HELL_KEEPER = Object.freeze({
  name: 'Charon le Passeur',
  portrait: '/assets/Icons/hell_keeper.svg',
  dialogue: 'Tu sens le soufre ? Trois gueules gardent ce qu’il y a dessous. Réponds juste, et je t’ouvre la porte. Réponds mal, et je ne t’ai jamais vu.',
})

const riddle = (id, question, options, correctOptionId) => ({
  id,
  question,
  options,
  correctOptionId,
  successText: 'Le Passeur s’incline. Le sol se fend à tes pieds : un portail des Enfers s’ouvre.',
  failText: 'Le Passeur ricane et souffle sa lanterne. « Ce n’était pas ça. Je ne t’ai jamais vu. »',
  reward: { revealHellPortal: true },
})

/** Les énigmes du Passeur : tirées par les cheveux, exprès. Une seule lui est attribuée quand il apparaît. */
export const HELL_RIDDLES = [
  riddle('hell_riddle_pawn', 'J’avance toujours tout droit, je ne recule jamais, je tue de biais, et si j’arrive au bout du monde je deviens qui je veux. Qui suis-je ?', [
    { id: 'river', text: 'Un fleuve' },
    { id: 'pawn', text: 'Un pion' },
    { id: 'arrow', text: 'Une flèche' },
    { id: 'time', text: 'Le temps' },
  ], 'pawn'),
  riddle('hell_riddle_hole', 'Plus on m’en retire, plus je grandis ; plus on m’en donne, plus je disparais. Je ne pèse rien, et pourtant je peux couler un navire. Qui suis-je ?', [
    { id: 'debt', text: 'Une dette' },
    { id: 'shadow', text: 'Une ombre' },
    { id: 'hole', text: 'Un trou' },
    { id: 'silence', text: 'Le silence' },
  ], 'hole'),
  riddle('hell_riddle_coffin', 'Celui qui me fabrique n’en veut pas. Celui qui m’achète ne s’en sert pas. Celui qui s’en sert ne le sait pas. Qui suis-je ?', [
    { id: 'crown', text: 'Une couronne' },
    { id: 'coffin', text: 'Un cercueil' },
    { id: 'poison', text: 'Un poison' },
    { id: 'mask', text: 'Un masque' },
  ], 'coffin'),
  riddle('hell_riddle_tomorrow', 'Je suis toujours sur le point d’arriver, mais je n’arrive jamais. Tous m’attendent, personne ne m’a vu. Qui suis-je ?', [
    { id: 'death', text: 'La mort' },
    { id: 'dawn', text: 'L’aube' },
    { id: 'tomorrow', text: 'Demain' },
    { id: 'luck', text: 'La chance' },
  ], 'tomorrow'),
  riddle('hell_riddle_name', 'Je t’appartiens, mais les autres s’en servent bien plus que toi. Qui suis-je ?', [
    { id: 'name', text: 'Ton nom' },
    { id: 'gold', text: 'Ton or' },
    { id: 'shadow', text: 'Ton ombre' },
    { id: 'word', text: 'Ta parole' },
  ], 'name'),
  riddle('hell_riddle_candle', 'Grande quand je suis jeune, petite quand je suis vieille. Je vis de ce qui me tue, et un souffle suffit à m’achever. Qui suis-je ?', [
    { id: 'tree', text: 'Un arbre' },
    { id: 'candle', text: 'Une bougie' },
    { id: 'wave', text: 'Une vague' },
    { id: 'hope', text: 'L’espérance' },
  ], 'candle'),
  riddle('hell_riddle_three', 'Un chien garde trois portes. La première ment toujours, la deuxième ne ment jamais, la troisième ne dit rien. Laquelle garde l’enfer ?', [
    { id: 'first', text: 'La première' },
    { id: 'second', text: 'La deuxième' },
    { id: 'third', text: 'La troisième' },
    { id: 'all', text: 'Les trois : le chien n’a qu’un corps' },
  ], 'all'),
  riddle('hell_riddle_footsteps', 'Plus tu en fais, plus tu en laisses derrière toi. Qui suis-je ?', [
    { id: 'enemies', text: 'Des ennemis' },
    { id: 'steps', text: 'Des pas' },
    { id: 'promises', text: 'Des promesses' },
    { id: 'years', text: 'Des années' },
  ], 'steps'),
  riddle('hell_riddle_fire', 'Je mange tout ce qu’on me donne et je meurs si l’on me donne à boire. Je n’ai pas de bouche, et pourtant trois gueules me crachent. Qui suis-je ?', [
    { id: 'hunger', text: 'La faim' },
    { id: 'rust', text: 'La rouille' },
    { id: 'fire', text: 'Le feu' },
    { id: 'greed', text: 'L’avarice' },
  ], 'fire'),
  riddle('hell_riddle_ferryman', 'On me paie pour traverser, jamais pour revenir. Mon fleuve n’a qu’une rive. Qui suis-je ?', [
    { id: 'me', text: 'Toi, le Passeur' },
    { id: 'merchant', text: 'Un marchand' },
    { id: 'bridge', text: 'Un pont' },
    { id: 'sleep', text: 'Le sommeil' },
  ], 'me'),
]
