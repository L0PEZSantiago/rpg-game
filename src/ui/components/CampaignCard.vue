<script setup>
/**
 * Carte d'une campagne enregistrée : ses personnages, où elle en est, depuis quand.
 * Purement présentative. Les boutons d'action se glissent dans l'emplacement par défaut.
 *
 * `campaign` : { title, players: [{ name, classId, className, level }], difficultyLabel,
 *                where, playTime, isTutorial, ended, coop (jouée à plusieurs) }
 */
import { computed } from 'vue'
import { trimmedIcon } from '../icons/trimIcon'
import { MENU_ICONS } from '../icons/generated-icons'

const props = defineProps({
  campaign: { type: Object, required: true },
  /** Ligne de date déjà rédigée : « Jouée le … », « Exportée le … ». */
  dateLabel: { type: String, default: '' },
})

const ICON = '/assets/Icons'
const ENDED = { victory: 'Victoire', hardcore_death: 'Mort définitive', retired: 'Terminée' }

const who = computed(() =>
  (props.campaign.players ?? []).map((player) => `${player.name}, ${player.className} niv. ${player.level}`).join(' · '),
)
const chips = computed(() =>
  [
    props.campaign.isTutorial && { key: 'tutorial', label: 'Tutoriel' },
    props.campaign.coop && { key: 'coop', label: `Coop · ${props.campaign.players.length} joueurs`, icon: MENU_ICONS.party },
    props.campaign.ended && { key: 'ended', label: ENDED[props.campaign.ended] ?? 'Terminée' },
    props.campaign.difficultyLabel && { key: 'difficulty', label: props.campaign.difficultyLabel, icon: `${ICON}/ui/shield.png` },
    props.campaign.where && { key: 'where', label: props.campaign.where, icon: `${ICON}/firecamp.png` },
    props.campaign.playTime && { key: 'time', label: props.campaign.playTime, icon: `${ICON}/cooldown.svg` },
  ].filter(Boolean),
)
</script>

<template>
  <div class="camp-card">
    <div class="camp-card__party" aria-hidden="true">
      <span v-for="(player, index) in campaign.players" :key="index" class="camp-card__medal">
        <img :src="`${ICON}/class_${player.classId}.svg`" alt="" />
      </span>
    </div>
    <div class="camp-card__main">
      <strong class="camp-card__title">{{ campaign.title }}</strong>
      <span v-if="who" class="camp-card__who">{{ who }}</span>
      <span v-if="chips.length" class="camp-card__chips">
        <span v-for="chip in chips" :key="chip.key" class="rpg-chip" :class="`camp-card__chip--${chip.key}`">
          <img v-if="chip.icon" :src="trimmedIcon(chip.icon)" alt="" />{{ chip.label }}
        </span>
      </span>
      <small v-if="dateLabel" class="camp-card__date">{{ dateLabel }}</small>
    </div>
    <div v-if="$slots.default" class="camp-card__acts">
      <slot />
    </div>
  </div>
</template>

<style>
.camp-card {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: calc(var(--px-ui) * 6);
  padding: calc(var(--px-ui) * 5) calc(var(--px-ui) * 6);
  background: rgba(0, 0, 0, 0.25);
  box-shadow: inset 0 0 0 var(--px-ui) var(--wood-900);
  text-align: left;
}

.camp-card__party {
  display: grid;
  grid-template-columns: repeat(2, auto);
  gap: calc(var(--px-ui) * 1);
}

.camp-card__medal {
  display: grid;
  place-items: center;
  width: calc(var(--px-ui) * 20);
  height: calc(var(--px-ui) * 20);
  background: var(--img-medallion-gold) center / 100% 100% no-repeat;
  image-rendering: pixelated;
}

/* seul, le médaillon prend toute la place ; à plusieurs, ils se serrent en carré */
.camp-card__party > :only-child {
  grid-column: span 2;
  width: calc(var(--px-ui) * 28);
  height: calc(var(--px-ui) * 28);
}

.camp-card__medal img {
  width: 52%;
  height: 52%;
  object-fit: contain;
}

.camp-card__main {
  display: grid;
  gap: calc(var(--px-ui) * 2);
  min-width: 0;
}

.camp-card__title {
  color: var(--gold-hi);
  font: 700 1.15rem/1.2 var(--font-heading);
  overflow-wrap: anywhere;
}

.camp-card__who {
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.camp-card__chips {
  display: flex;
  flex-wrap: wrap;
  gap: calc(var(--px-ui) * 3);
}

.camp-card__chip--tutorial,
.camp-card__chip--ended {
  color: var(--gold-hi);
}

.camp-card__date {
  color: var(--text-dim);
  font-size: 0.86rem;
}

/* l'action principale sur toute la largeur, les deux autres côte à côte dessous */
.camp-card__acts {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: calc(var(--px-ui) * 3);
}

.camp-card__acts > :first-child,
.camp-card__acts > :nth-child(2):last-child {
  grid-column: 1 / -1;
}

.camp-card__acts > .rpg-btn {
  min-width: 0;
}

@media (max-width: 620px) {
  .camp-card {
    grid-template-columns: auto minmax(0, 1fr);
  }

  .camp-card__acts {
    grid-column: 1 / -1;
  }
}
</style>
