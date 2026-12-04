<script setup>
import ItemPicker from '../components/ItemPicker.vue'
import RecipePicker from '../components/RecipePicker.vue'
import RpgBar from '../components/RpgBar.vue'
import RpgButton from '../components/RpgButton.vue'
import { GLYPHS } from '../icons/glyphs'

/**
 * Rencontre avec un PNJ : scène (portraits + bulle de parchemin), puis ce
 * qu'il propose — services, étal, atelier ou quêtes.
 *
 *   services : [{ id, label, icon, price?, disabled, note?, tip? }]
 *   shop     : fiches d'objets + { price, sold, affordable }           (marchand)
 *   recipes  : voir RecipePicker ; craftTabs / craftFilter              (artisan)
 *   quests   : [{ id, name, description, isActive, isComplete,
 *                 progress: { current, target }, rewards: [{ key, icon?, style?, text, tip }] }]
 *
 * Portraits : slots `avatar` (PNJ) et `player` (facultatif : face-à-face).
 * Slot par défaut : pied libre (boutons d'un dialogue en plusieurs pages).
 */
defineProps({
  name: { type: String, default: '' },
  speech: { type: String, default: '' },
  gold: { type: Number, default: 0 },
  services: { type: Array, default: () => [] },
  shop: { type: Array, default: null },
  recipes: { type: Array, default: null },
  craftTabs: { type: Array, default: () => [] },
  craftFilter: { type: String, default: 'all' },
  quests: { type: Array, default: null },
  purse: { type: Boolean, default: true },
  closable: { type: Boolean, default: true },
  typing: { type: Boolean, default: false },
})

const emit = defineEmits(['service', 'buy', 'craft', 'filter', 'quest-accept', 'quest-turn-in', 'speech', 'close'])

function buy(item) {
  if (!item.sold && item.affordable) emit('buy', item.id)
}
</script>

<template>
  <div class="npc" :class="{ 'npc--wide': shop || recipes, 'npc--bare': !purse && !closable }">
    <header class="npc__stage">
      <div v-if="$slots.player" class="npc__actor npc__actor--player"><slot name="player" /></div>
      <div class="npc__bubble" @click="emit('speech')">
        <h2 class="npc__name">{{ name }}</h2>
        <p class="npc__speech" aria-live="polite">{{ speech }}<span v-if="typing" class="npc__caret" aria-hidden="true"></span></p>
      </div>
      <div class="npc__actor npc__actor--npc"><slot name="avatar" /></div>
      <div v-if="purse || closable" class="npc__corner">
        <span v-if="purse" class="rpg-purse" v-tip="'Ton or'"><img src="/assets/Icons/gold_coin.png" alt="" />{{ gold }}</span>
        <button v-if="closable" type="button" class="rpg-modal__close" aria-label="Fermer" @click="emit('close')"></button>
      </div>
    </header>

    <div v-if="services.length" class="npc__services">
      <span v-for="service in services" :key="service.id" class="npc__service" v-tip="service.tip ?? ''">
        <RpgButton
          :variant="service.disabled ? 'wood' : 'gold'"
          :icon="service.icon"
          :disabled="service.disabled"
          block
          @click="emit('service', service.id)"
        >
          {{ service.label }}
          <span v-if="service.price != null" class="npc__price"><img src="/assets/Icons/gold_coin.png" alt="" />{{ service.price }}</span>
        </RpgButton>
        <small v-if="service.note" class="npc__note">{{ service.note }}</small>
      </span>
    </div>

    <ItemPicker v-if="shop" :items="shop" layout="side" :min-slots="8" label="Étal" autofocus @activate="buy">
      <template #actions="{ item }">
        <RpgButton v-if="item.sold" variant="slate" size="sm" disabled>Épuisé</RpgButton>
        <span v-else class="npc__buy" v-tip="item.affordable ? '' : `Il te manque ${item.price - gold} or`">
          <RpgButton variant="gold" size="sm" icon="/assets/Icons/gold_coin.png" :disabled="!item.affordable" @click="buy(item)">
            Acheter {{ item.price }}
          </RpgButton>
        </span>
      </template>
      <template #empty>Étal vide</template>
    </ItemPicker>

    <RecipePicker
      v-if="recipes"
      :recipes="recipes"
      :tabs="craftTabs"
      :filter="craftFilter"
      autofocus
      @craft="emit('craft', $event)"
      @filter="emit('filter', $event)"
    />

    <div v-if="quests" class="npc__quests">
      <article v-for="quest in quests" :key="quest.id" class="npc__quest rpg-well-dark" :class="{ 'is-ready': quest.isComplete }">
        <header>
          <img :src="quest.isComplete ? GLYPHS.check : GLYPHS.scroll" alt="" />
          <h3>{{ quest.name }}</h3>
        </header>
        <p>{{ quest.description }}</p>
        <div v-if="quest.isActive" class="npc__progress" v-tip="`${quest.progress.current} / ${quest.progress.target}`">
          <RpgBar kind="xp" :value="Math.min(quest.progress.current, quest.progress.target)" :max="quest.progress.target" label="Progression" />
          <strong>{{ Math.min(quest.progress.current, quest.progress.target) }}/{{ quest.progress.target }}</strong>
        </div>
        <footer>
          <div v-if="quest.rewards?.length" class="npc__rewards" aria-label="Récompenses">
            <span v-for="reward in quest.rewards" :key="reward.key" class="rpg-chip" v-tip="reward.tip">
              <img v-if="reward.icon" :src="reward.icon" alt="" /><i v-else-if="reward.style" class="rpg-mat" :style="reward.style"></i>{{ reward.text }}
            </span>
          </div>
          <RpgButton v-if="!quest.isActive" variant="gold" size="sm" :icon="GLYPHS.scroll" @click="emit('quest-accept', quest.id)">Accepter</RpgButton>
          <RpgButton v-else-if="quest.isComplete" variant="green" size="sm" :icon="GLYPHS.check" @click="emit('quest-turn-in', quest.id)">
            Rendre
          </RpgButton>
          <span v-else class="rpg-chip npc__pending"><img :src="GLYPHS.hourglass" alt="" />En cours</span>
        </footer>
      </article>
      <p v-if="!quests.length" class="npc__nothing">Rien à signaler pour le moment.</p>
    </div>

    <slot />
  </div>
</template>

<style>
.npc {
  --npc-actor: 96px;
  display: grid;
  gap: calc(var(--px-ui) * 6);
  color: var(--text);
  font-family: var(--font-ui);
  text-align: left;
}

/* ── scène ── */
.npc__stage {
  position: relative;
  display: flex;
  align-items: flex-end;
  gap: calc(var(--px-ui) * 5);
  min-height: var(--npc-actor);
  padding-top: calc(var(--px-ui) * 16);
}

.npc--bare .npc__stage {
  padding-top: 0;
}

.npc__caret {
  display: inline-block;
  width: 0.5em;
  height: 1em;
  margin-left: 2px;
  background: var(--ink-soft);
  vertical-align: text-bottom;
  animation: npc-caret 0.8s steps(2) infinite;
}

@keyframes npc-caret {
  50% {
    opacity: 0;
  }
}

.npc__corner {
  position: absolute;
  top: 0;
  right: 0;
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 5);
}

.npc__corner .rpg-modal__close.rpg-modal__close {
  position: static;
}

/* le cadrage du sprite (échelle, décalage) est calculé par App.vue : avatarFitStyle */
.npc__actor {
  flex: none;
  width: var(--npc-actor);
  height: var(--npc-actor);
  overflow: hidden;
  background: rgba(22, 14, 9, 0.6);
  box-shadow: inset 0 0 0 var(--px-ui) rgba(255, 203, 115, 0.22);
}

.npc .npc__actor > .animated-avatar {
  width: 100%;
  height: 100%;
  border: 0;
  background: none;
}

.npc__actor--npc > .animated-avatar {
  transform: scaleX(-1);
}

/* bulle de parchemin, avec sa pointe vers le PNJ */
.npc__bubble {
  position: relative;
  flex: 1 1 auto;
  align-self: stretch;
  display: grid;
  align-content: start;
  gap: calc(var(--px-ui) * 2);
  min-width: 0;
  min-height: 4.6rem;
  border: solid transparent;
  border-width: calc(var(--px-ui) * 6);
  border-image: var(--img-panel-parchment) 12 fill / calc(var(--px-ui) * 12) / 0 repeat;
  padding: calc(var(--px-ui) * 4) calc(var(--px-ui) * 7);
  color: var(--ink);
}

.npc__bubble::after {
  content: '';
  position: absolute;
  right: calc(var(--px-ui) * -11);
  bottom: calc(var(--px-ui) * 8);
  border: calc(var(--px-ui) * 5) solid transparent;
  border-left-color: var(--parchment);
}

.npc.npc .npc__name {
  margin: 0;
  color: var(--ink-accent);
  font: 400 1.5rem/1 var(--font-heading);
  letter-spacing: 0.01em;
  text-shadow: none;
}

.npc.npc .npc__speech {
  margin: 0;
  color: var(--ink);
  font-size: 1rem;
  font-weight: 600;
  line-height: 1.35;
}

/* ── services ── */
.npc__services {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: calc(var(--px-ui) * 5);
}

.npc__service {
  display: grid;
  gap: calc(var(--px-ui) * 2);
}

.npc__price {
  display: inline-flex;
  align-items: center;
  gap: calc(var(--px-ui) * 1);
  margin-left: calc(var(--px-ui) * 4);
  padding: 0 calc(var(--px-ui) * 3);
  background: rgba(0, 0, 0, 0.28);
  color: var(--gold-glint);
  text-shadow: var(--shadow-text);
}

.npc__price img {
  width: calc(var(--px-ui) * 8);
  height: calc(var(--px-ui) * 8);
  image-rendering: pixelated;
}

.npc__note {
  color: var(--text-faint);
  font-size: 0.8rem;
  text-align: center;
}

.npc__buy {
  display: inline-flex;
  flex: 1 1 auto;
}

.npc__buy .rpg-btn {
  flex: 1 1 auto;
}

/* ── quêtes ── */
.npc__quests {
  display: grid;
  gap: calc(var(--px-ui) * 5);
}

.npc__quest {
  display: grid;
  gap: calc(var(--px-ui) * 4);
  padding: calc(var(--px-ui) * 5) calc(var(--px-ui) * 6);
}

.npc__quest.is-ready {
  box-shadow: inset 0 0 0 var(--px-ui) var(--xp);
}

.npc__quest > header {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 4);
}

.npc__quest > header img {
  width: calc(var(--px-ui) * 11);
  height: calc(var(--px-ui) * 11);
  flex: none;
  image-rendering: pixelated;
}

.npc.npc .npc__quest h3 {
  margin: 0;
  color: var(--gold-hi);
  font: 700 1.1rem/1.15 var(--font-ui);
  letter-spacing: 0;
  text-shadow: var(--shadow-text);
}

.npc.npc .npc__quest p {
  margin: 0;
  color: var(--text-dim);
  font-size: 0.94rem;
  line-height: 1.35;
}

.npc__progress {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 5);
}

.npc__progress .rpg-bar {
  flex: 1 1 auto;
}

.npc__progress strong {
  color: var(--xp-hi);
  font-size: 0.95rem;
}

.npc__quest > footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: calc(var(--px-ui) * 4);
}

.npc__rewards {
  display: flex;
  flex-wrap: wrap;
  gap: calc(var(--px-ui) * 3);
}

.npc__pending.rpg-chip {
  color: var(--text-dim);
}

.npc.npc .npc__nothing {
  margin: 0;
  padding: calc(var(--px-ui) * 6);
  color: var(--text-faint);
  text-align: center;
}

@media (max-width: 760px) {
  .npc {
    --npc-actor: 68px;
    gap: calc(var(--px-ui) * 5);
  }

  .npc__actor--player {
    display: none;
  }

  .npc.npc .npc__name {
    font-size: 1.3rem;
  }

  .npc.npc .npc__speech {
    font-size: 0.92rem;
  }

  .npc__buy,
  .npc__buy .rpg-btn {
    flex: 1 1 auto;
  }
}

@media (max-height: 520px) and (min-width: 761px) {
  .npc {
    --npc-actor: 64px;
    gap: calc(var(--px-ui) * 4);
  }

  .npc__stage {
    padding-top: 0;
    padding-right: 150px;
  }

  .npc__bubble {
    min-height: 0;
  }
}
</style>
