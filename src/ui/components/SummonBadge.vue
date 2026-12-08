<script setup>
/**
 * Le compagnon invoqué (squelette, tréant) dans la scène de combat : son image animée et sa vie.
 * Posé par-dessus la scène par le parent (position absolue) : il ne change la taille de rien.
 *   summon : { name, src, frames, hp, maxHp }
 */
defineProps({
  summon: { type: Object, required: true },
})
</script>

<template>
  <span class="pet" role="img" :aria-label="`${summon.name} : ${summon.hp} points de vie sur ${summon.maxHp}`">
    <i class="pet__sprite" :style="{ backgroundImage: `url('${encodeURI(summon.src)}')`, '--frames': summon.frames }"></i>
    <span class="pet__hp"><b :style="{ width: `${Math.max(0, Math.min(100, (summon.hp / Math.max(1, summon.maxHp)) * 100))}%` }"></b></span>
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

@keyframes pet-idle {
  from {
    background-position: 0 0;
  }

  to {
    background-position: 100% 0;
  }
}
</style>
