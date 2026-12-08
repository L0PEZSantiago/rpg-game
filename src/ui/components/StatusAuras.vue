<script setup>
/**
 * Les états d'un combattant, dessinés autour de lui dans la scène de combat (voir fx/statusAuras.js) :
 * une bulle bleue pour le bouclier, des étoiles qui tournent pour l'étourdissement, des « Z » pour le
 * sommeil, des flammes aux pieds pour la brûlure… Se pose dans la boîte du sprite, sans rien déplacer.
 *
 *   kinds  : les états à montrer (auraKindsOf)
 *   facing : 'right' (un joueur, tourné vers la droite) ou 'left' (un ennemi)
 */
defineProps({
  kinds: { type: Array, default: () => [] },
  facing: { type: String, default: 'right' },
})

/** Un petit dessin en lettres → image SVG en pixels, utilisable en fond. */
function pixelArt(map, palette) {
  const rects = []
  map.forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      const color = palette[row[x]]
      let end = x + 1
      while (end < row.length && row[end] === row[x]) end += 1
      if (color) rects.push(`<rect x='${x}' y='${y}' width='${end - x}' height='1' fill='${color}'/>`)
      x = end
    }
  })
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${map[0].length} ${map.length}' shape-rendering='crispEdges'>${rects.join('')}</svg>`
  return { backgroundImage: `url("data:image/svg+xml,${encodeURIComponent(svg)}")` }
}

const K = '#12101c'
const ART = {
  star: pixelArt(['..k..', '.kyk.', 'kyYyk', '.kyk.', '..k..'], { k: '#b07a12', y: '#ffd75a', Y: '#fff6c8' }),
  zed: pixelArt(['kkkkkkk', 'kzzzzzk', 'kkkkzzk', '.kkzzkk', 'kkzzkk.', 'kzzkkkk', 'kzzzzzk', 'kkkkkkk'], { k: '#2a2f6b', z: '#e6ecff' }),
  flame: pixelArt(['..o..', '.oO..', '.oOo.', 'oOYOo', 'oOYOo', '.oOo.'], { o: '#d9482a', O: '#ff9a3c', Y: '#fff3b0' }),
  drop: pixelArt(['.k.', 'krk', 'kRk', 'kRk', '.k.'], { k: '#7a1414', r: '#ff8a7a', R: '#e0302a' }),
  skull: pixelArt(['.kkkkk.', 'kwwwwwk', 'kwKwKwk', 'kwKwKwk', 'kwwKwwk', '.kwwwk.', '.kwKwk.', '..kkk..'], { k: '#2a1640', w: '#d9c8ff', K: '#4a2f7a' }),
  wisp: pixelArt(['.vv.', 'vVVv', 'vVVv', '.vv.', '..v.'], { v: '#6a45b8', V: '#c9a8ff' }),
  shield: pixelArt(['kkkkkkkkk', 'kSSSgSSSk', 'kSsSgSsSk', 'kgggggggk', 'kSsSgSsSk', 'kSSSgSSSk', '.kSSgSSk.', '..kSgSk..', '...kkk...'], { k: K, S: '#b9c4dd', s: '#7c88a8', g: '#ffd75a' }),
  sword: pixelArt(['.....kk', '....kBk', '...kBbk', 'kk.kBk.', 'kgkBk..', '.kgk...', 'khkgk..', 'kk.kk..'], { k: K, B: '#f4f7ff', b: '#b9c4dd', g: '#ffd75a', h: '#9a6b3c' }),
  armor: pixelArt(['kkkkkkk', 'kSSSSSk', 'kSsSsSk', 'kSSSSSk', '.kSsSk.', '..kSk..', '...k...'], { k: K, S: '#8fb8ff', s: '#5a86d8' }),
  up: pixelArt(['..k..', '.kck.', 'kcCck', 'kckck', 'kk.kk'], { k: '#14401c', c: '#6fe07a', C: '#d6ffd0' }),
  down: pixelArt(['kk.kk', 'kckck', 'kcCck', '.kck.', '..k..'], { k: '#4a1010', c: '#ff5a4a', C: '#ffd0c8' }),
  reticle: pixelArt(['....r....', '..rrrrr..', '.r..r..r.', '.r.....r.', 'rrr.R.rrr', '.r.....r.', '.r..r..r.', '..rrrrr..', '....r....'], { r: '#ffd75a', R: '#ffffff' }),
  chain: pixelArt(['.kkkk.........', 'kKKKKk.cc..cc.', 'kKhKKkc..cc..c', 'kKKKKk.cc..cc.', 'kKKKKk........', '.kkkk.........'], { k: K, K: '#5a607a', h: '#c3c9dc', c: '#c3c9dc' }),
  ember: pixelArt(['e'], { e: '#ffc24a' }),
}
</script>

<template>
  <span v-if="kinds.length" class="aura" :class="`aura--${facing}`" aria-hidden="true">
    <template v-for="kind in kinds" :key="kind">
      <i v-if="kind === 'shield'" class="aura__shield"><b></b></i>

      <i v-else-if="kind === 'guard'" class="aura__bit aura__guard" :style="ART.shield"></i>

      <i v-else-if="kind === 'stun'" class="aura__ring aura__ring--stun">
        <b v-for="n in 3" :key="n" class="aura__bit" :style="ART.star"></b>
      </i>

      <i v-else-if="kind === 'sleep'" class="aura__sleep">
        <b v-for="n in 3" :key="n" class="aura__bit" :style="ART.zed"></b>
      </i>

      <i v-else-if="kind === 'fear'" class="aura__fear">
        <u></u>
        <b v-for="n in 4" :key="n"></b>
        <s v-for="n in 4" :key="`w${n}`" class="aura__bit" :style="ART.wisp"></s>
      </i>

      <i v-else-if="kind === 'blind'" class="aura__blind"><b></b><b></b></i>

      <i v-else-if="kind === 'curse'" class="aura__curse">
        <b class="aura__bit" :style="ART.skull"></b>
        <s v-for="n in 2" :key="n" class="aura__bit" :style="ART.wisp"></s>
      </i>

      <i v-else-if="kind === 'burn'" class="aura__burn">
        <b v-for="n in 5" :key="n" class="aura__bit" :style="ART.flame"></b>
        <s v-for="n in 3" :key="`e${n}`" class="aura__bit" :style="ART.ember"></s>
      </i>

      <i v-else-if="kind === 'poison'" class="aura__poison"><b v-for="n in 5" :key="n"></b></i>

      <i v-else-if="kind === 'bleed'" class="aura__bleed">
        <b v-for="n in 4" :key="n" class="aura__bit" :style="ART.drop"></b>
      </i>

      <i v-else-if="kind === 'slow'" class="aura__bit aura__slow" :style="ART.chain"></i>

      <i v-else-if="kind === 'focus'" class="aura__bit aura__focus" :style="ART.reticle"></i>

      <i v-else-if="kind === 'dodge'" class="aura__dodge"><b v-for="n in 3" :key="n"></b></i>

      <!-- hausses et baisses : l'icône dit quoi (épée, armure), la flèche dit dans quel sens -->
      <i v-else class="aura__stat" :class="`aura__stat--${kind}`">
        <b class="aura__bit" :style="kind.startsWith('atk') ? ART.sword : ART.armor"></b>
        <s class="aura__bit" :style="kind.endsWith('up') ? ART.up : ART.down"></s>
      </i>
    </template>
  </span>
</template>

<style>
.aura {
  /* l'avant du combattant : à droite pour un joueur, à gauche pour un ennemi */
  --aura-front: 1;
  position: absolute;
  inset: 0;
  z-index: 2;
  display: block;
  container-type: size;
  pointer-events: none;
}

.aura--left {
  --aura-front: -1;
}

.aura i,
.aura b,
.aura s,
.aura u {
  position: absolute;
  display: block;
  font-style: normal;
  text-decoration: none;
}

.aura__bit {
  background-position: center;
  background-repeat: no-repeat;
  background-size: contain;
  image-rendering: pixelated;
}

/* ── bouclier : une bulle bleue autour du combattant ── */
.aura__shield {
  inset: 1% 5% 2%;
  border: max(2px, 1.8cqw) solid rgba(150, 212, 255, 0.95);
  border-radius: 50%;
  background: radial-gradient(ellipse at 34% 28%, rgba(214, 240, 255, 0.4), rgba(70, 150, 255, 0.17) 55%, rgba(40, 110, 230, 0.1) 74%);
  box-shadow: 0 0 3cqw rgba(110, 180, 255, 0.85), inset 0 0 7cqw rgba(110, 180, 255, 0.5);
  animation: aura-shield 1.8s ease-in-out infinite;
}

/* le reflet qui glisse sur la bulle */
.aura__shield b {
  top: 12%;
  left: 18%;
  width: 22%;
  height: 9%;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.8);
  rotate: -32deg;
  animation: aura-glint 1.8s ease-in-out infinite;
}

@keyframes aura-shield {
  0%, 100% { scale: 1; opacity: 0.86; }
  50% { scale: 1.035; opacity: 1; }
}

@keyframes aura-glint {
  0%, 100% { opacity: 0.35; translate: 0 0; }
  50% { opacity: 0.95; translate: 6% 8%; }
}

/* ── garde : un bouclier d'acier tenu devant soi ── */
.aura__guard {
  top: 40%;
  left: calc(50% + var(--aura-front) * 27% - 17cqw);
  width: 34cqw;
  height: 34cqw;
  filter: drop-shadow(0 0 1.2cqw rgba(255, 215, 90, 0.9));
  animation: aura-bob 1.4s ease-in-out infinite;
}

@keyframes aura-bob {
  0%, 100% { translate: 0 0; }
  50% { translate: 0 -2.5cqh; }
}

/* ── étourdi : trois étoiles tournent au-dessus de la tête ── */
.aura__ring {
  top: 5%;
  left: 50%;
  width: 0;
  height: 0;
}

.aura__ring b {
  top: -6.5cqw;
  left: -6.5cqw;
  width: 13cqw;
  height: 13cqw;
  animation: aura-orbit 1.5s linear infinite;
}

.aura__ring b:nth-child(2) { animation-delay: -0.5s; }
.aura__ring b:nth-child(3) { animation-delay: -1s; }

/* une ellipse aplatie : l'étoile passe devant (plus grosse) puis derrière (plus petite) */
@keyframes aura-orbit {
  0% { translate: 22cqw 0; scale: 1; }
  12.5% { translate: 15.5cqw 4cqh; scale: 1.12; }
  25% { translate: 0 5.5cqh; scale: 1.2; }
  37.5% { translate: -15.5cqw 4cqh; scale: 1.12; }
  50% { translate: -22cqw 0; scale: 1; }
  62.5% { translate: -15.5cqw -4cqh; scale: 0.82; }
  75% { translate: 0 -5.5cqh; scale: 0.72; }
  87.5% { translate: 15.5cqw -4cqh; scale: 0.82; }
  100% { translate: 22cqw 0; scale: 1; }
}

/* ── endormi : des « Z » qui s'envolent ── */
.aura__sleep {
  top: 16%;
  left: calc(50% - var(--aura-front) * 8%);
  width: 0;
  height: 0;
}

.aura__sleep b {
  top: -7cqw;
  left: -7cqw;
  width: 15cqw;
  height: 15cqw;
  opacity: 0;
  animation: aura-zzz 2.4s ease-out infinite;
}

.aura__sleep b:nth-child(2) { animation-delay: 0.8s; }
.aura__sleep b:nth-child(3) { animation-delay: 1.6s; }

@keyframes aura-zzz {
  0% { opacity: 0; translate: 0 0; scale: 0.6; }
  15% { opacity: 1; }
  70% { opacity: 1; }
  100% { opacity: 0; translate: calc(var(--aura-front) * -20cqw) -30cqh; scale: 1.5; }
}

/* ── terrifié : un halo violet, des traits d'angoisse sur la tête, des feux follets ── */
.aura__fear {
  inset: 0;
}

.aura__fear u {
  inset: 2% 5% 1%;
  border: max(2px, 1.6cqw) dashed rgba(176, 130, 255, 0.95);
  border-radius: 50%;
  background: radial-gradient(ellipse at 50% 45%, rgba(130, 80, 230, 0.4), rgba(80, 45, 170, 0.2) 60%, rgba(60, 30, 130, 0.08) 78%);
  box-shadow: 0 0 4cqw rgba(140, 90, 240, 0.6), inset 0 0 6cqw rgba(110, 60, 220, 0.45);
  animation: aura-dread 0.9s ease-in-out infinite;
}

.aura__fear b {
  top: 2%;
  width: max(2px, 1.8cqw);
  height: 11cqh;
  background: linear-gradient(#b9a8ff, rgba(120, 100, 230, 0));
  animation: aura-gloom 1.1s ease-in infinite;
}

.aura__fear b:nth-of-type(1) { left: 36%; }
.aura__fear b:nth-of-type(2) { left: 45%; animation-delay: -0.3s; height: 14cqh; }
.aura__fear b:nth-of-type(3) { left: 54%; animation-delay: -0.6s; }
.aura__fear b:nth-of-type(4) { left: 63%; animation-delay: -0.85s; height: 13cqh; }

.aura__fear s {
  bottom: 4%;
  width: 9cqw;
  height: 11cqw;
  opacity: 0;
  animation: aura-wisp 1.9s ease-out infinite;
}

.aura__fear s:nth-of-type(1) { left: 6%; }
.aura__fear s:nth-of-type(2) { left: 84%; animation-delay: -0.5s; }
.aura__fear s:nth-of-type(3) { left: 16%; animation-delay: -1s; }
.aura__fear s:nth-of-type(4) { left: 74%; animation-delay: -1.45s; }

@keyframes aura-dread {
  0%, 100% { opacity: 0.55; scale: 0.98; }
  50% { opacity: 1; scale: 1.04; }
}

@keyframes aura-gloom {
  0% { opacity: 0; translate: 0 -3cqh; }
  30% { opacity: 1; }
  100% { opacity: 0; translate: 0 7cqh; }
}

@keyframes aura-wisp {
  0% { opacity: 0; translate: 0 0; }
  20% { opacity: 0.95; }
  100% { opacity: 0; translate: 0 -62cqh; }
}

/* ── aveuglé : un bandeau d'ombre sur les yeux ── */
.aura__blind {
  top: 15%;
  right: 20%;
  left: 20%;
  height: 14%;
  border-radius: 40%;
  background: #120a1e;
  box-shadow: 0 0 0 max(2px, 1.1cqw) #6a45b8, 0 0 3cqw #120a1e;
  animation: aura-blind 1.6s ease-in-out infinite;
}

.aura__blind b {
  top: 30%;
  width: 14%;
  height: 40%;
  background: #6a45b8;
  opacity: 0.8;
}

.aura__blind b:nth-child(1) { left: 22%; }
.aura__blind b:nth-child(2) { right: 22%; }

@keyframes aura-blind {
  0%, 100% { opacity: 0.86; scale: 1 1; }
  50% { opacity: 1; scale: 1.08 1.12; }
}

/* ── maudit : un crâne violet flotte au-dessus de la tête ── */
.aura__curse {
  top: 0;
  left: 50%;
  width: 0;
  height: 0;
}

.aura__curse b {
  top: -9cqw;
  left: -9cqw;
  width: 18cqw;
  height: 18cqw;
  filter: drop-shadow(0 0 1.5cqw rgba(160, 100, 255, 0.9));
  animation: aura-bob 1.7s ease-in-out infinite;
}

.aura__curse s {
  top: -3cqw;
  width: 7cqw;
  height: 9cqw;
  animation: aura-haunt 1.7s linear infinite;
}

.aura__curse s:nth-of-type(1) { left: -20cqw; }
.aura__curse s:nth-of-type(2) { left: 13cqw; animation-delay: -0.85s; }

@keyframes aura-haunt {
  0%, 100% { translate: 0 2cqh; opacity: 0.4; }
  50% { translate: 0 -4cqh; opacity: 1; }
}

/* ── en feu : des flammes aux pieds, des braises qui montent ── */
.aura__burn {
  right: 6%;
  bottom: 1%;
  left: 6%;
  height: 26%;
}

.aura__burn b {
  bottom: 0;
  width: 17cqw;
  height: 20cqw;
  transform-origin: 50% 100%;
  animation: aura-flicker 0.42s steps(3) infinite alternate;
}

.aura__burn b:nth-of-type(1) { left: 0; }
.aura__burn b:nth-of-type(2) { left: 20%; animation-delay: -0.15s; scale: 1.2; }
.aura__burn b:nth-of-type(3) { left: 41%; animation-delay: -0.3s; }
.aura__burn b:nth-of-type(4) { left: 61%; animation-delay: -0.07s; scale: 1.25; }
.aura__burn b:nth-of-type(5) { left: 81%; animation-delay: -0.22s; }

.aura__burn s {
  bottom: 60%;
  width: max(2px, 2cqw);
  height: max(2px, 2cqw);
  opacity: 0;
  animation: aura-ember 1.3s ease-out infinite;
}

.aura__burn s:nth-of-type(1) { left: 22%; }
.aura__burn s:nth-of-type(2) { left: 52%; animation-delay: -0.45s; }
.aura__burn s:nth-of-type(3) { left: 76%; animation-delay: -0.9s; }

@keyframes aura-flicker {
  0% { transform: scaleY(0.82) skewX(-4deg); }
  100% { transform: scaleY(1.18) skewX(4deg); }
}

@keyframes aura-ember {
  0% { opacity: 0; translate: 0 0; }
  20% { opacity: 1; }
  100% { opacity: 0; translate: 3cqw -45cqh; }
}

/* ── empoisonné : des bulles vertes qui montent ── */
.aura__poison {
  inset: 0;
}

.aura__poison b {
  bottom: 6%;
  width: 7cqw;
  height: 7cqw;
  border: max(1px, 0.9cqw) solid #2f7a34;
  border-radius: 50%;
  background: radial-gradient(circle at 32% 30%, #e9ffb0 0 22%, #8fe04a 30%, #4fae3c 78%);
  opacity: 0;
  animation: aura-bubble 2s ease-in infinite;
}

.aura__poison b:nth-child(1) { left: 14%; }
.aura__poison b:nth-child(2) { left: 34%; animation-delay: -0.45s; scale: 1.35; }
.aura__poison b:nth-child(3) { left: 55%; animation-delay: -0.9s; }
.aura__poison b:nth-child(4) { left: 74%; animation-delay: -1.3s; scale: 1.25; }
.aura__poison b:nth-child(5) { left: 44%; animation-delay: -1.7s; scale: 0.8; }

@keyframes aura-bubble {
  0% { opacity: 0; translate: 0 0; }
  15% { opacity: 1; }
  45% { translate: 2.5cqw -28cqh; }
  85% { opacity: 1; translate: -2cqw -56cqh; }
  100% { opacity: 0; translate: 0 -62cqh; scale: 1.8; }
}

/* ── saigne : des gouttes rouges tombent ── */
.aura__bleed {
  inset: 0;
}

.aura__bleed b {
  top: 42%;
  width: 6cqw;
  height: 10cqw;
  opacity: 0;
  animation: aura-drip 1.3s ease-in infinite;
}

.aura__bleed b:nth-child(1) { left: 30%; }
.aura__bleed b:nth-child(2) { left: 56%; animation-delay: -0.35s; }
.aura__bleed b:nth-child(3) { left: 42%; animation-delay: -0.7s; }
.aura__bleed b:nth-child(4) { left: 66%; animation-delay: -1s; }

@keyframes aura-drip {
  0% { opacity: 0; translate: 0 0; }
  15% { opacity: 1; }
  85% { opacity: 1; translate: 0 44cqh; }
  100% { opacity: 0; translate: 0 48cqh; scale: 1.6 0.4; }
}

/* ── ralenti : un boulet au pied ── */
.aura__slow {
  bottom: 0;
  left: calc(50% - var(--aura-front) * 16% - 22cqw);
  width: 44cqw;
  height: 19cqw;
  filter: drop-shadow(0 0 1cqw rgba(0, 0, 0, 0.9));
  animation: aura-drag 1.6s ease-in-out infinite;
}

@keyframes aura-drag {
  0%, 100% { translate: 0 0; }
  50% { translate: calc(var(--aura-front) * -2.5cqw) 0; }
}

/* ── concentration : un viseur doré à hauteur d'œil ── */
.aura__focus {
  top: 12%;
  left: calc(50% + var(--aura-front) * 16% - 11cqw);
  width: 22cqw;
  height: 22cqw;
  filter: drop-shadow(0 0 1.2cqw rgba(255, 215, 90, 0.9));
  animation: aura-aim 1.2s steps(6) infinite;
}

@keyframes aura-aim {
  0%, 100% { scale: 1.15; opacity: 0.75; }
  50% { scale: 0.86; opacity: 1; }
}

/* ── esquive : des traits de vent filent derrière le combattant ── */
.aura__dodge {
  inset: 0;
  overflow: hidden;
}

.aura__dodge b {
  width: 34%;
  height: max(2px, 1.6cqw);
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.9), transparent);
  opacity: 0;
  animation: aura-wind 1.1s linear infinite;
}

.aura__dodge b:nth-child(1) { top: 30%; }
.aura__dodge b:nth-child(2) { top: 52%; animation-delay: -0.37s; }
.aura__dodge b:nth-child(3) { top: 74%; animation-delay: -0.74s; }

@keyframes aura-wind {
  0% { opacity: 0; left: calc(50% + var(--aura-front) * 50% - 17%); }
  25% { opacity: 1; }
  75% { opacity: 1; }
  100% { opacity: 0; left: calc(50% - var(--aura-front) * 50% - 17%); }
}

/* ── hausses et baisses : épée (attaque) ou armure (défense), flèche verte qui monte ou rouge qui descend ── */
/* Trois réglages, que la boîte du combattant peut changer (un géant au bord d'un petit écran) :
   --aura-stat : la largeur du signe ; --aura-back : sa distance au milieu, vers le dos ; --aura-stat-lift : plus haut ou plus bas. */
.aura__stat {
  left: calc(50% - var(--aura-front) * var(--aura-back, 40%) - var(--aura-stat, 19cqw) / 2);
  width: var(--aura-stat, 19cqw);
  height: calc(var(--aura-stat, 19cqw) * 1.74);
}

/* les hausses en haut du dos, les baisses plus bas ; la défense à côté de l'attaque */
.aura__stat--atk-up { top: calc(14% + var(--aura-stat-lift, 0%)); }
.aura__stat--def-up { top: calc(14% + var(--aura-stat-lift, 0%)); left: calc(50% - var(--aura-front) * (var(--aura-back, 40%) - 21%) - var(--aura-stat, 19cqw) / 2); }
.aura__stat--atk-down { top: calc(54% + var(--aura-stat-lift, 0%)); }
.aura__stat--def-down { top: calc(54% + var(--aura-stat-lift, 0%)); left: calc(50% - var(--aura-front) * (var(--aura-back, 40%) - 21%) - var(--aura-stat, 19cqw) / 2); }

.aura__stat b {
  bottom: 0;
  left: 0;
  width: var(--aura-stat, 19cqw);
  height: var(--aura-stat, 19cqw);
  filter: drop-shadow(0 0 1cqw rgba(0, 0, 0, 0.95));
}

.aura__stat s {
  top: 0;
  left: calc(var(--aura-stat, 19cqw) * 0.16);
  width: calc(var(--aura-stat, 19cqw) * 0.68);
  height: calc(var(--aura-stat, 19cqw) * 0.68);
  filter: drop-shadow(0 0 0.8cqw rgba(0, 0, 0, 0.95));
  animation: aura-rise 0.9s steps(4) infinite;
}

.aura__stat--atk-down s,
.aura__stat--def-down s {
  animation-name: aura-sink;
}

@keyframes aura-rise {
  0% { translate: 0 2.5cqw; opacity: 0.5; }
  100% { translate: 0 -2.5cqw; opacity: 1; }
}

@keyframes aura-sink {
  0% { translate: 0 -2.5cqw; opacity: 0.5; }
  100% { translate: 0 2.5cqw; opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .aura *,
  .aura {
    animation: none !important;
    opacity: 1;
  }

  .aura__sleep b,
  .aura__fear s,
  .aura__burn s,
  .aura__poison b,
  .aura__bleed b,
  .aura__dodge b {
    opacity: 0.9;
  }
}
</style>
