<script setup>
import { ref, watch } from 'vue'
import TacticIcon from './TacticIcon.vue'

const props = defineProps({ model: Object, cost: Number, ready: Boolean, canAct: Boolean, warning: Boolean })
const emit = defineEmits(['choose'])
const panel = ref(null)
defineExpose({ open: () => panel.value?.showModal() })
watch(() => [props.model.id, props.canAct], () => panel.value?.close())
function choose(option) {
  if (!props.ready || option.disabled) return
  panel.value.close()
  emit('choose', props.model.id, option.id)
}
</script>

<template>
  <div class="tactics" :class="{ 'has-warning': warning, 'is-open': model.open }">
    <button class="tactics__toggle" type="button" aria-haspopup="dialog"
      :aria-label="(model.open ? 'Exécution' : 'Tactique') + ' · Posture ' + model.posture + ' sur ' + model.max"
      @click="panel.showModal()">
      <TacticIcon :kind="model.open ? 'execute' : model.decor?.id ?? 'shell'" />
      <strong>{{ model.open ? 'Exécution' : 'Tactique' }}</strong>
      <span class="tactics__meter" aria-hidden="true">
        <i v-for="i in model.max" :key="i" :class="{ filled: i <= model.posture }"></i>
      </span>
    </button>
    <dialog ref="panel" class="tactics__panel rpg-scroll" aria-label="Tactique" @click.self="panel.close()" @keydown.stop>
      <section>
        <header>
          <div>
            <h3>{{ model.name }}</h3>
            <span>{{ model.open ? 'Posture brisée' : 'Posture ' + model.posture + ' / ' + model.max }}</span>
            <span v-if="model.exposed"> · {{ model.exposed }} à découvert</span>
          </div>
          <button type="button" aria-label="Fermer" class="rpg-modal__close" @click="panel.close()"></button>
        </header>
        <div v-if="model.role" class="tactics__role">{{ model.role === 'heal' ? 'Soigne les alliés blessés' : 'Protège les alliés blessés' }}</div>
        <div class="tactics__choices">
          <button v-for="option in model.options" :key="option.id" :data-choice="option.id" type="button"
            :disabled="option.disabled || !ready" @click="choose(option)">
            <TacticIcon :kind="option.id" />
            <span>
              <strong>{{ option.name }}</strong>
              <small v-if="option.remaining > 0"> · {{ option.remaining }} {{ option.remaining === 1 ? 'coup' : 'coups' }}</small>
              <small class="tactics__effect">{{ option.detail }}</small>
            </span>
            <b>{{ option.disabled ? '✔' : cost + ' PA' }}</b>
          </button>
        </div>
        <footer v-if="model.hasParts">Frappe ciblée · 70 % des dégâts habituels</footer>
        <footer v-if="!model.open">Posture −1 par coup, −2 sur un critique. À zéro, l’exécution devient possible.</footer>
        <footer v-else>{{ model.lastChance ? 'Dernier tour pour frapper.' : 'Ouverture jusqu’à la fin du prochain tour des héros.' }}</footer>
      </section>
    </dialog>
  </div>
</template>

<style>
.tactics {
  grid-area: say;
  place-self: center start;
  z-index: 4;
  position: relative;
  height: 0;
  display: flex;
  align-items: center;
}
.tactics .tactics__toggle, .tactics .tactics__choices button {
  display:grid;
  min-width:0;
  min-height:0;
  align-items:center;
  text-align:left;
  color:#ffe4a5;
  background:linear-gradient(#493025,#1c1318);
  border:1px solid #b08047;
  box-shadow:inset 0 0 0 2px #1a1011,0 1px 3px #100a0c;
  border-radius:3px;
  padding:4px 10px 5px 5px;
  line-height:1.1;
  font:700 .88rem/1.1 Literata,serif;
}
.tactics .tactics__toggle {
  grid-template-columns:30px auto;
  column-gap:5px;
  height:38px;
}
.tactics svg {width:30px;height:30px;grid-row:span 2;}
.tactics__meter {display:flex;gap:3px;height:5px;transform:skewX(-20deg)}
.tactics__meter i {flex:1;background:#18131a;outline:1px solid #846243}
.tactics__meter .filled {background:linear-gradient(#fff0ac,#e28e28)}
.tactics.is-open .tactics__toggle,.tactics [data-choice=execute] {
  border-color:#ffcd62;
  color:#fff1b7;
  background:linear-gradient(#aa4021,#4e141e);
  box-shadow:inset 0 0 0 2px #431e19,0 0 10px #ff8f2f88;
}
.tactics.is-open .tactics__meter i {background:#ff7136}
.tactics .tactics__toggle:hover,.tactics .tactics__choices button:enabled:hover {border-color:#ffe07a;filter:brightness(1.2)}
.tactics .tactics__panel {
  background:#1b1216;
  color:#f4d8ac;
  border:3px double #dba45e;
  box-shadow:0 6px 24px #000b,inset 0 0 0 3px #40271d;
  padding:0;
  width:min(430px,94vw);
  max-height:90dvh;
  margin:auto;
  font: .9rem/1.4 Literata,serif;
}
.tactics__panel::backdrop {background:#0b071280}
.tactics__panel section {padding:14px}
.tactics__panel header {display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}
.tactics__panel .rpg-modal__close.rpg-modal__close {position:static;flex:none;margin:0;width:38px;height:38px}
.tactics__panel h3 {margin:0;color:#ffdf98;font-size:1.04rem}
.tactics__panel footer {margin-top:6px;font-size:.83rem;color:#d9bd9c}
.tactics__role {color:#b4ddff;margin-bottom:8px}
.tactics__choices {display:grid;gap:6px}
.tactics .tactics__choices button {grid-template-columns:36px 1fr auto;gap:5px;padding:8px;line-height:1.3}
.tactics__choices svg {grid-row:auto}
.tactics__choices b {color:#b4ddff}
.tactics__choices small {font-size:.82rem;color:#e3c9a1;font-weight:400}
.tactics__effect {display:block}
.tactics__choices button:disabled b {color:#bac88e}
.tactics__choices button:disabled {filter:saturate(.4);opacity:.73}
@media (max-width:760px),(max-height:520px) {
  .tactics.has-warning .tactics__toggle {grid-template-columns:28px;gap:0;padding:2px;height:36px}
  .tactics.has-warning .tactics__toggle strong {display:none}
  .tactics.has-warning .tactics__toggle svg {width:26px;height:24px;grid-row:auto}
  .cb.cb .tactics.has-warning ~ .cb__signal {margin-left:40px}
}
@media (max-height:500px) and (min-width:600px) {
  .tactics .tactics__panel {width:94vw}
  .tactics__choices {grid-template-columns:1fr 1fr}
}
</style>
