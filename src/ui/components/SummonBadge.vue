<script setup>
/**
 * Le compagnon invoqué (squelette, tréant) dans la scène de combat : son image animée et sa vie.
 * Il bondit sur l'ennemi quand il attaque (`summon.strikes` augmente) et tressaille quand il encaisse
 * à la place de son maître (`summon.guards`) ; les dégâts s'affichent au-dessus de lui.
 * Posé par-dessus la scène par le parent (position absolue) : il ne change la taille de rien.
 * Il joue son propre tour, juste après son maître : pendant ce tour (`summon.turn`) un halo d'or bat sous ses pieds.
 *   summon : { name, src, frames, hp, maxHp, strikes, guards, lastHit, lastTaken, turn }
 */
import { onBeforeUnmount, ref, watch } from 'vue'
import { playSfx } from '../audio/sfx.js'

const props = defineProps({
  summon: { type: Object, required: true },
})

/** Ce qu'il fait à l'instant : '' (au repos), 'strike' (il attaque) ou 'guard' (il encaisse) ; et le chiffre affiché. */
const act = ref('')
const popup = ref(null)
let timer = null
let frame = null
let seq = 0

function play(kind, text, ms) {
  window.clearTimeout(timer)
  window.cancelAnimationFrame(frame)
  // (remis au repos une image : l'animation repart même si la précédente n'était pas finie)
  act.value = ''
  frame = window.requestAnimationFrame(() => { act.value = kind })
  seq += 1
  popup.value = text ? { id: seq, text, kind } : null
  timer = window.setTimeout(() => {
    // (onglet en arrière-plan : l'image d'animation attendue n'est jamais venue — elle ne doit plus rallumer le geste)
    window.cancelAnimationFrame(frame)
    act.value = ''
    popup.value = null
  }, ms)
}

watch(
  () => props.summon.strikes ?? 0,
  (now, before) => {
    if (now <= before) return
    play('strike', props.summon.lastHit ? `${props.summon.lastHit}` : '', 640)
    playSfx('fx-clang')
  },
)
watch(
  () => props.summon.guards ?? 0,
  (now, before) => {
    if (now <= before) return
    play('guard', props.summon.lastTaken ? `-${props.summon.lastTaken}` : '', 560)
    playSfx('crash')
  },
)

onBeforeUnmount(() => {
  window.clearTimeout(timer)
  window.cancelAnimationFrame(frame)
})
</script>

<template>
  <span class="pet" :class="[act ? `is-${act}` : '', { 'is-turn': summon.turn }]" role="img" :aria-label="`${summon.name} : ${summon.hp} points de vie sur ${summon.maxHp}`">
    <i class="pet__sprite" :class="{ 'pet__sprite--skeleton': summon.kind === 'skeleton' }" :style="{ backgroundImage: `url('${encodeURI(summon.src)}')`, '--frames': summon.frames }"></i>
    <span class="pet__hp"><b :style="{ width: `${Math.max(0, Math.min(100, (summon.hp / Math.max(1, summon.maxHp)) * 100))}%` }"></b></span>
    <b v-if="popup" :key="popup.id" class="pet__pop" :class="`is-${popup.kind}`" aria-hidden="true">{{ popup.text }}</b>
  </span>
</template>

<style>
.pet {
  position: absolute;
  z-index: 2;
  display: grid;
  justify-items: center;
  gap: 2px;
  pointer-events: none;
  transition: scale 160ms steps(3);
}

.pet__sprite {
  display: block;
  width: 100%;
  aspect-ratio: 1;
  background-repeat: no-repeat;
  background-size: calc(var(--frames, 4) * 100%) 100%;
  image-rendering: pixelated;
  filter: drop-shadow(0 2px 0 rgba(0, 0, 0, 0.55));
  animation: pet-idle 0.8s steps(var(--frames, 4), jump-none) infinite;
}

/* La bande du squelette contient de larges marges. Seul le dessin grandit. */
@media (max-width: 760px), (max-height: 500px) {
  .pet__sprite--skeleton {
    transform-origin: 50% 71%;
    transform: translateY(20%) scale(2.2);
  }

  .ps__pet .pet__sprite--skeleton {
    transform: translate(-16%, 19%) scale(1.85);
  }
}

.pet__hp {
  display: block;
  width: 78%;
  height: 4px;
  border: 1px solid #1a0d07;
  background: #2b1a12;
}

.pet__hp b {
  display: block;
  height: 100%;
  background: #7bd66a;
  transition: width 200ms;
}

/* c'est son tour : un halo d'or bat sous ses pieds, il s'avance et s'éclaire (rien d'autre ne bouge) */
.pet::before {
  content: '';
  position: absolute;
  right: -8%;
  bottom: 2px;
  left: -8%;
  z-index: -1;
  height: 26%;
  border-radius: 50%;
  background: radial-gradient(ellipse at center, rgba(255, 205, 90, 0.95), rgba(255, 170, 60, 0.35) 55%, transparent 72%);
  opacity: 0;
  transition: opacity 120ms;
}

.pet.is-turn {
  z-index: 5;
  scale: 1.18;
}

.pet.is-turn::before {
  opacity: 1;
  animation: pet-halo 0.9s steps(4) infinite;
}

.pet.is-turn .pet__sprite {
  filter: drop-shadow(0 2px 0 rgba(0, 0, 0, 0.55)) drop-shadow(0 0 5px rgba(255, 205, 90, 0.9)) brightness(1.15);
}

/* il attaque : un pas en arrière, un bond sur l'ennemi, puis il revient à sa place */
.pet.is-strike {
  z-index: 6;
  animation: pet-strike 640ms cubic-bezier(0.3, 0.7, 0.4, 1) both;
}

.pet.is-strike .pet__sprite {
  animation-duration: 0.28s;
  filter: drop-shadow(0 2px 0 rgba(0, 0, 0, 0.55)) brightness(1.35);
}

/* il encaisse à la place de son maître : il tressaille et rougit */
.pet.is-guard {
  animation: pet-guard 560ms linear both;
}

.pet.is-guard .pet__sprite {
  filter: drop-shadow(0 2px 0 rgba(0, 0, 0, 0.55)) brightness(1.5) sepia(1) saturate(5) hue-rotate(-35deg);
}

/* le chiffre : les dégâts qu'il inflige (or) ou qu'il encaisse (rouge) */
.pet__pop {
  position: absolute;
  top: -28%;
  left: 50%;
  translate: -50% 0;
  color: #ffe08a;
  font: 700 1.05rem/1 var(--font-ui, sans-serif);
  text-shadow: 0 2px 0 #000, 0 0 6px rgba(0, 0, 0, 0.8);
  white-space: nowrap;
  animation: pet-pop 640ms ease-out both;
}

.pet__pop.is-guard {
  color: #ff8a70;
}

@keyframes pet-halo {
  0%,
  100% {
    opacity: 0.55;
  }

  50% {
    opacity: 1;
  }
}

@keyframes pet-idle {
  from {
    background-position: 0 0;
  }

  to {
    background-position: 100% 0;
  }
}

@keyframes pet-strike {
  0% {
    translate: 0 0;
  }

  16% {
    translate: -18% 0;
  }

  44% {
    translate: 250% -10%;
    scale: 1.12;
  }

  58% {
    translate: 236% 0;
    scale: 1.12;
  }

  100% {
    translate: 0 0;
  }
}

@keyframes pet-guard {
  0%,
  100% {
    translate: 0 0;
  }

  20% {
    translate: -10% 0;
  }

  40% {
    translate: 8% 0;
  }

  60% {
    translate: -6% 0;
  }

  80% {
    translate: 4% 0;
  }
}

@keyframes pet-pop {
  0% {
    opacity: 0;
    translate: -50% 40%;
  }

  25% {
    opacity: 1;
  }

  100% {
    opacity: 0;
    translate: -50% -90%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pet.is-strike,
  .pet.is-guard {
    animation: none;
  }
}
</style>
