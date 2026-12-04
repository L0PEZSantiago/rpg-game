<script setup>
/**
 * Planche de démonstration du kit UI (développement uniquement).
 * Ouvrir l'application avec le hash `#ui-kit`.
 */
import { ref } from 'vue'
import { RpgBar, RpgButton, RpgCheckbox, RpgIconButton, RpgModal, RpgPanel, RpgSelect } from './components'

const difficulty = ref('normal')
const difficulties = [
  { value: 'easy', label: 'Facile', hint: 'Pour découvrir le Voile', icon: '/assets/Icons/life_potion.png' },
  { value: 'normal', label: 'Normal', hint: 'L’expérience prévue', icon: '/assets/Icons/sword.png' },
  { value: 'hard', label: 'Difficile', hint: 'Ennemis renforcés', icon: '/assets/Icons/armor.png' },
  { value: 'nightmare', label: 'Cauchemar', hint: 'Bientôt', icon: '/assets/Icons/quest.png', disabled: true },
]
const checked = ref(true)
const modalOpen = ref(false)
const hp = ref(64)
const name = ref('Aelys')
</script>

<template>
  <main class="kit">
    <h1 class="kit__title">Chroniques du Voile Brisé</h1>
    <div class="rpg-divider kit__divider"></div>

    <div class="kit__grid">
      <RpgPanel variant="parchment" title="Parchemin">
        <p>Panneau de contenu : encre sombre sur parchemin vieilli, cadre de cuivre riveté.</p>
        <div class="rpg-field">
          <span class="rpg-label">Nom du héros</span>
          <input v-model="name" class="rpg-input" type="text" maxlength="24" />
        </div>
        <div class="rpg-field" style="margin-top: 12px">
          <span class="rpg-label">Difficulté</span>
          <RpgSelect v-model="difficulty" :options="difficulties" label="Difficulté" />
        </div>
        <div class="rpg-divider"></div>
        <RpgCheckbox v-model="checked">Éclat de stabilité</RpgCheckbox>
      </RpgPanel>

      <RpgPanel title="Bois sombre">
        <div class="kit__row">
          <RpgButton variant="gold" icon="/assets/Icons/sword.png">Lancer</RpgButton>
          <RpgButton icon="/assets/Icons/backpack.png">Inventaire</RpgButton>
          <RpgButton variant="green">Tutoriel</RpgButton>
          <RpgButton variant="red">Effacer</RpgButton>
          <RpgButton variant="slate" disabled>Verrouillé</RpgButton>
        </div>
        <div class="kit__row">
          <RpgButton size="sm">Petit</RpgButton>
          <RpgButton size="lg" variant="gold" icon="/assets/Icons/sword.png">Grand</RpgButton>
        </div>
        <div class="kit__row">
          <RpgIconButton icon="/assets/Icons/backpack.png" label="Inventaire" :badge="3" />
          <RpgIconButton icon="/assets/Icons/skills.png" label="Passifs" active />
          <RpgIconButton icon="/assets/Icons/armor.png" label="Caractéristiques" />
          <RpgIconButton icon="/assets/Icons/quest.png" label="Quêtes" disabled />
          <RpgIconButton icon="/assets/Icons/sword.png" label="Attaque" size="lg" />
        </div>
        <div class="kit__bars">
          <RpgBar :value="hp" :max="100" show-value label="Points de vie" size="lg" />
          <RpgBar :value="35" :max="80" kind="mana" />
          <RpgBar :value="120" :max="300" kind="xp" />
        </div>
        <div class="kit__row">
          <RpgButton size="sm" variant="red" @click="hp = Math.max(0, hp - 17)">− PV</RpgButton>
          <RpgButton size="sm" variant="green" @click="hp = Math.min(100, hp + 17)">+ PV</RpgButton>
          <RpgButton size="sm" @click="modalOpen = true">Ouvrir une modale</RpgButton>
        </div>
      </RpgPanel>

      <RpgPanel variant="ornate" title="Orné">
        <p>Cadre doré à cabochons : modales et moments importants.</p>
        <span class="rpg-chip"><img src="/assets/Icons/gold_coin.png" alt="" /> 1 250</span>
      </RpgPanel>

      <RpgPanel variant="stone">
        <p>Pierre sculptée : barres de HUD.</p>
      </RpgPanel>

      <RpgPanel variant="scroll">
        <p>Parchemin nu aux bords déchirés : infobulles, bulles, notes.</p>
      </RpgPanel>
    </div>

    <RpgModal :open="modalOpen" title="Attention" width="460px" @close="modalOpen = false">
      <p>Lancer une nouvelle campagne effacera la sauvegarde en cours.</p>
      <template #actions>
        <RpgButton variant="slate" @click="modalOpen = false">Annuler</RpgButton>
        <RpgButton variant="red" @click="modalOpen = false">Effacer</RpgButton>
      </template>
    </RpgModal>
  </main>
</template>

<style scoped>
.kit {
  max-width: 1200px;
  margin: 0 auto;
  padding: 32px 20px 80px;
}

.kit__title {
  margin: 0;
  text-align: center;
  font-size: clamp(2.4rem, 7vw, 4.5rem);
  color: var(--gold-hi);
  text-shadow:
    0 4px 0 #3a1d08,
    0 0 28px rgba(255, 160, 60, 0.45);
}

.kit__divider {
  max-width: 420px;
  margin: 12px auto 48px;
}

.kit__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
  gap: 48px 28px;
  align-items: start;
}

.kit__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
}

.kit__bars {
  display: grid;
  gap: 8px;
  margin-bottom: 14px;
}

p {
  margin: 0 0 12px;
}
</style>
