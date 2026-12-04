<script setup>
/**
 * Corps d'une fenêtre v2 : bandeau (icône, titre, à-côté, sceau de fermeture),
 * sous-titre, contenu, pied d'actions. Se place dans `.meta-modal.rpg-win`.
 *
 *   tone : '' | 'good' | 'bad' | 'moon' — teinte du titre
 */
defineProps({
  title: { type: String, default: '' },
  sub: { type: String, default: '' },
  icon: { type: String, default: '' },
  tone: { type: String, default: '' },
  closable: { type: Boolean, default: true },
  center: { type: Boolean, default: false },
})

const emit = defineEmits(['close'])
</script>

<template>
  <div class="win" :class="[tone && `win--${tone}`, center && 'win--center']">
    <header class="rpg-win-head">
      <h2 class="rpg-win-head__title"><img v-if="icon" :src="icon" alt="" />{{ title }}</h2>
      <slot name="aside" />
      <button v-if="closable" type="button" class="rpg-modal__close" aria-label="Fermer" @click="emit('close')"></button>
    </header>
    <p v-if="sub" class="win__sub">{{ sub }}</p>
    <div v-if="$slots.default" class="win__body"><slot /></div>
    <footer v-if="$slots.actions" class="win__actions"><slot name="actions" /></footer>
  </div>
</template>

<style>
.win {
  display: grid;
  gap: calc(var(--px-ui) * 6);
  min-width: 0;
  color: var(--text);
  font-family: var(--font-ui);
  text-align: left;
}

.win--good .rpg-win-head__title {
  color: var(--xp-hi);
}

.win--bad .rpg-win-head__title {
  color: var(--hp-hi);
}

.win--moon .rpg-win-head__title {
  color: #c7d9f5;
}

/* teinte libre : style="--win-title: …" */
.win--tinted .rpg-win-head__title {
  color: var(--win-title, inherit);
}

.win.win .win__sub {
  margin: calc(var(--px-ui) * -3) 0 0;
  color: var(--text-dim);
  font-size: 0.98rem;
  line-height: 1.4;
}

.win__body {
  display: grid;
  gap: calc(var(--px-ui) * 5);
  min-width: 0;
}

.win.win .win__body p {
  margin: 0;
  color: var(--text);
  font-size: 0.98rem;
  line-height: 1.4;
}

.win__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: calc(var(--px-ui) * 5);
}

.win--center {
  text-align: center;
}

.win--center .rpg-win-head {
  justify-content: center;
}

.win--center .rpg-win-head__title {
  flex: none;
}

.win--center .win__actions {
  justify-content: center;
}

@media (max-width: 760px) {
  .win {
    gap: calc(var(--px-ui) * 5);
  }

  .win__actions > .rpg-btn {
    flex: 1 1 auto;
  }
}
</style>
