<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import RpgButton from '../components/RpgButton.vue'
import { GLYPHS } from '../icons/glyphs'
import { MENU_ICONS } from '../icons/generated-icons'

/**
 * Arbre de talents : une chaîne de médaillons par branche, reliés par un fil
 * qui s'allume à mesure qu'on avance. La fiche du nœud choisi porte le bouton.
 *
 *   branches : [{ id, name, description, passives: [{ id, name, lines, icon,
 *                 isMajor, unlocked, available, blocked }] }]
 *   innate   : { name, description } | null   (talent de classe, toujours actif)
 */
const props = defineProps({
  className: { type: String, default: '' },
  points: { type: Number, default: 0 },
  resetRemaining: { type: Number, default: 0 },
  resetLimit: { type: Number, default: 0 },
  innate: { type: Object, default: null },
  branches: { type: Array, required: true },
})

const emit = defineEmits(['unlock', 'select', 'close'])

const root = ref(null)
const selectedId = ref('')
const activeBranchId = ref('')
const justUnlockedId = ref('')

const allNodes = computed(() => props.branches.flatMap((branch) => branch.passives.map((passive) => ({ ...passive, branch }))))
const selected = computed(() => allNodes.value.find((node) => node.id === selectedId.value) ?? null)

function branchCount(branch) {
  return branch.passives.filter((passive) => passive.unlocked).length
}

function select(node, branch) {
  if (selectedId.value !== node.id) emit('select', node.id)
  selectedId.value = node.id
  activeBranchId.value = branch.id
}

function showBranch(branch) {
  activeBranchId.value = branch.id
  const node = branch.passives.find((passive) => passive.available) ?? branch.passives.findLast((passive) => passive.unlocked) ?? branch.passives[0]
  if (node) selectedId.value = node.id
}

/** Clic clavier/manette (detail === 0) : le focus passe au bouton « Débloquer ». */
function onNodeClick(event, node, branch) {
  select(node, branch)
  if (event.detail === 0 && node.available) {
    nextTick(() => root.value?.querySelector('.tree__unlock:not(:disabled)')?.focus())
  }
}

function unlock(node) {
  if (!node?.available) return
  justUnlockedId.value = node.id
  emit('unlock', node.id)
  setTimeout(() => {
    if (justUnlockedId.value === node.id) justUnlockedId.value = ''
  }, 700)
}

/* Après un déblocage : on avance au nœud suivant de la branche et on y remet le focus. */
watch(
  () => selected.value?.unlocked,
  (unlocked, before) => {
    if (!unlocked || before !== false) return
    const branch = selected.value.branch
    const next = branch.passives.find((passive) => !passive.unlocked)
    if (next) selectedId.value = next.id
    nextTick(() => root.value?.querySelector('.tree__step.is-selected .rpg-node')?.focus())
  },
)

onMounted(() => {
  const first = allNodes.value.find((node) => node.available) ?? allNodes.value[0]
  if (first) {
    selectedId.value = first.id
    activeBranchId.value = first.branch.id
  }
  nextTick(() => root.value?.querySelector('.tree__step.is-selected .rpg-node')?.focus({ preventScroll: true }))
})
</script>

<template>
  <div ref="root" class="tree">
    <header class="rpg-win-head">
      <h2 class="rpg-win-head__title"><img :src="MENU_ICONS.talents" alt="" />Talents</h2>
      <span v-if="className" class="rpg-win-head__sub tree__class">{{ className }}</span>
      <span class="tree__spacer"></span>
      <span v-if="resetLimit" class="rpg-chip tree__resets" v-tip="'Réinitialisations restantes (auprès d’un maître des talents)'">
        <img :src="GLYPHS.hourglass" alt="" />{{ resetRemaining }}/{{ resetLimit }}
      </span>
      <span class="tree__points" :class="{ 'is-empty': points <= 0 }" v-tip="'Points de talent à dépenser'">
        <img :src="GLYPHS.star" alt="" /><strong>{{ points }}</strong>
      </span>
      <button type="button" class="rpg-modal__close" aria-label="Fermer" @click="emit('close')"></button>
    </header>

    <div v-if="innate" class="tree__innate rpg-well-dark">
      <span class="rpg-node is-on tree__innate-node"><img :src="innate.icon || GLYPHS.star" alt="" /></span>
      <p>
        <strong>{{ innate.name }}</strong>
        <span>{{ innate.description }}</span>
      </p>
    </div>

    <div v-if="branches.length > 1" class="tree__tabs" role="group" aria-label="Branches">
      <button
        v-for="branch in branches"
        :key="branch.id"
        type="button"
        class="tree__tab"
        :class="{ 'is-active': branch.id === activeBranchId }"
        :aria-pressed="branch.id === activeBranchId"
        @click="showBranch(branch)"
      >
        <span>{{ branch.name }}</span>
        <small>{{ branchCount(branch) }}/{{ branch.passives.length }}</small>
      </button>
    </div>

    <div class="tree__branches rpg-scroll">
      <section
        v-for="branch in branches"
        :key="branch.id"
        class="tree__branch"
        :class="{ 'is-active': branch.id === activeBranchId }"
        :aria-label="branch.name"
      >
        <header class="tree__branch-head" v-tip="branch.description">
          <strong>{{ branch.name }}</strong>
          <small>{{ branchCount(branch) }}/{{ branch.passives.length }}</small>
          <span>{{ branch.description }}</span>
        </header>
        <ol class="tree__chain">
          <li
            v-for="node in branch.passives"
            :key="node.id"
            class="tree__step"
            :class="{
              'is-on': node.unlocked,
              'is-open': node.available,
              'is-selected': node.id === selectedId,
              'is-major': node.isMajor,
            }"
            @click="select(node, branch)"
          >
            <button
              type="button"
              class="rpg-node"
              :class="{
                'is-on': node.unlocked,
                'is-available': node.available,
                'is-selected': node.id === selectedId,
                'rpg-node--major': node.isMajor,
                'is-fresh': node.id === justUnlockedId,
              }"
              :aria-label="`${node.name} — ${node.unlocked ? 'acquis' : node.available ? 'disponible' : 'verrouillé'}`"
              :aria-pressed="node.id === selectedId"
              @click.stop="onNodeClick($event, node, branch)"
              @focus="select(node, branch)"
              @dblclick="unlock(node)"
            >
              <img :src="node.icon" alt="" />
              <img v-if="!node.unlocked && !node.available" class="rpg-node__mark" :src="GLYPHS.lock" alt="" />
            </button>
            <span class="tree__step-text">
              <strong>{{ node.name }}</strong>
              <small>{{ node.lines[0] }}</small>
            </span>
          </li>
        </ol>
      </section>
    </div>

    <aside v-if="selected" class="tree__detail rpg-well-dark" aria-live="polite">
      <div class="tree__detail-scroll rpg-scroll">
        <header class="tree__card">
          <span
            class="rpg-node tree__card-node"
            :class="{ 'is-on': selected.unlocked, 'is-available': selected.available && !selected.unlocked }"
          >
            <img :src="selected.icon" alt="" />
          </span>
          <div class="tree__card-title">
            <h3>{{ selected.name }}</h3>
            <div class="tree__chips">
              <span class="rpg-chip">{{ selected.branch.name }}</span>
              <span v-if="selected.isMajor" class="rpg-chip tree__chip-major">Majeur</span>
              <span v-if="selected.unlocked" class="rpg-chip tree__chip-on">Acquis</span>
            </div>
          </div>
        </header>
        <ul class="tree__lines">
          <li v-for="(line, index) in selected.lines" :key="index">{{ line }}</li>
        </ul>
      </div>
      <div v-if="!selected.unlocked" class="tree__actions">
        <p v-if="selected.blocked" class="tree__blocked"><img :src="GLYPHS.lock" alt="" />{{ selected.blocked }}</p>
        <RpgButton
          v-else
          class="tree__unlock"
          variant="gold"
          size="sm"
          :icon="GLYPHS.star"
          :disabled="!selected.available"
          @click="unlock(selected)"
        >
          Débloquer
        </RpgButton>
      </div>
    </aside>
  </div>
</template>

<style>
.tree {
  --tree-node: 46px;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 280px;
  grid-template-rows: auto auto minmax(0, 1fr);
  grid-template-areas:
    'head head'
    'innate innate'
    'branches detail';
  gap: calc(var(--px-ui) * 5);
  flex: 1 1 auto;
  min-height: 0;
  color: var(--text);
  font-family: var(--font-ui);
  text-align: left;
}

.tree > .rpg-win-head {
  grid-area: head;
}

.tree .rpg-win-head__title {
  flex: none;
}

.tree__spacer {
  flex: 1;
}

.tree__points {
  display: inline-flex;
  align-items: center;
  gap: calc(var(--px-ui) * 2);
  padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 5);
  background: var(--wood-900);
  box-shadow: 0 0 0 var(--px-ui) var(--gold);
  color: var(--gold-hi);
  font: 700 1.15rem/1.2 var(--font-ui);
}

.tree__points.is-empty {
  box-shadow: 0 0 0 var(--px-ui) var(--wood-500);
  color: var(--text-dim);
}

.tree__points.is-empty img {
  filter: grayscale(1) brightness(0.7);
}

.tree__points img {
  width: calc(var(--px-ui) * 9);
  height: calc(var(--px-ui) * 9);
  image-rendering: pixelated;
}

/* ── talent de classe ── */
.tree__innate {
  grid-area: innate;
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 5);
  padding: calc(var(--px-ui) * 3) calc(var(--px-ui) * 5);
}

.tree__innate .tree__innate-node {
  --node: 34px;
}

.tree.tree .tree__innate p {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0 calc(var(--px-ui) * 4);
  margin: 0;
  min-width: 0;
  font-size: 0.95rem;
  line-height: 1.25;
}

.tree__innate strong {
  color: var(--gold-hi);
}

.tree__innate p span {
  color: var(--text-dim);
}

/* ── onglets de branche (mobile) ── */
.tree__tabs {
  display: none;
}

/* ── branches ── */
.tree__branches {
  grid-area: branches;
  display: flex;
  flex-direction: column;
  justify-content: space-around;
  gap: calc(var(--px-ui) * 6);
  min-height: 0;
  padding: calc(var(--px-ui) * 3);
}

.tree__branch {
  display: grid;
  gap: calc(var(--px-ui) * 3);
}

.tree__branch-head {
  display: flex;
  align-items: baseline;
  gap: calc(var(--px-ui) * 4);
  min-width: 0;
  font-size: 0.9rem;
}

.tree__branch-head strong {
  color: var(--gold-hi);
  font-size: 1rem;
  text-shadow: var(--shadow-text);
  white-space: nowrap;
}

.tree__branch-head small {
  color: var(--text-faint);
  font-weight: 700;
}

.tree__branch-head span {
  overflow: hidden;
  color: var(--text-dim);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tree.tree .tree__chain {
  display: flex;
  align-items: center;
  margin: 0;
  padding: calc(var(--px-ui) * 3) calc(var(--px-ui) * 2);
  list-style: none;
}

.tree.tree .tree__step {
  position: relative;
  display: flex;
  flex: 1 1 0;
  align-items: center;
  margin: 0;
  padding: 0;
  border: 0;
  background: none;
}

.tree.tree .tree__step:first-child {
  flex: 0 0 auto;
}

/* le fil qui relie au nœud précédent */
.tree__step:not(:first-child)::before {
  content: '';
  flex: 1 1 0;
  min-width: calc(var(--px-ui) * 3);
  height: calc(var(--px-ui) * 2);
  background: var(--wood-500);
  box-shadow: 0 var(--px-ui) 0 rgba(0, 0, 0, 0.45);
}

.tree__step.is-open:not(:first-child)::before {
  background: repeating-linear-gradient(90deg, var(--ember) 0 calc(var(--px-ui) * 3), var(--wood-500) 0 calc(var(--px-ui) * 5));
}

.tree__step.is-on:not(:first-child)::before {
  background: var(--gold);
}

.tree .tree__step .rpg-node {
  --node: var(--tree-node);
}

.tree .tree__step .rpg-node--major {
  --node: calc(var(--tree-node) * 1.3);
}

/*
 * Chaque talent a son icône (motif, emblème en bas à droite, couronne des majeurs) : elle remplit
 * davantage son médaillon, et le cadenas passe en haut à droite pour laisser l'emblème visible.
 * Verrouillée, elle reste grise mais lisible.
 */
.tree .rpg-node > img:not(.rpg-node__mark) {
  width: 78%;
  height: 78%;
}

.tree .tree__step .rpg-node > .rpg-node__mark {
  top: -10%;
  bottom: auto;
  width: 38%;
  height: 38%;
}

.tree .tree__step .rpg-node:not(.is-on):not(.is-available) > img:not(.rpg-node__mark) {
  filter: grayscale(0.9) brightness(0.72);
}

.tree__step-text {
  display: none;
}

.rpg-node.is-fresh {
  animation: tree-unlock 0.6s steps(8) 1;
}

@keyframes tree-unlock {
  0% {
    scale: 0.7;
    filter: brightness(2.6) drop-shadow(0 0 0 #fff);
  }
  40% {
    scale: 1.35;
    filter: brightness(1.8) drop-shadow(0 0 12px rgba(255, 220, 130, 1));
  }
  100% {
    scale: 1.12;
    filter: brightness(1) drop-shadow(0 0 6px rgba(255, 210, 110, 0.9));
  }
}

/* ── fiche du nœud ── */
.tree__detail {
  grid-area: detail;
  display: flex;
  flex-direction: column;
  gap: calc(var(--px-ui) * 4);
  min-height: 0;
  padding: calc(var(--px-ui) * 5);
}

.tree__detail-scroll {
  display: grid;
  align-content: start;
  gap: calc(var(--px-ui) * 5);
  flex: 1 1 auto;
  min-height: 0;
}

.tree__card {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 5);
}

.tree__card .tree__card-node {
  --node: 60px;
  animation: none;
}

.tree__card-title {
  display: grid;
  gap: calc(var(--px-ui) * 3);
  min-width: 0;
}

.tree.tree .tree__card-title h3 {
  margin: 0;
  color: var(--gold-hi);
  font: 700 1.1rem/1.15 var(--font-ui);
  letter-spacing: 0;
  text-shadow: var(--shadow-text);
  overflow-wrap: anywhere;
}

.tree__chips {
  display: flex;
  flex-wrap: wrap;
  gap: calc(var(--px-ui) * 3);
}

.tree__chip-major.rpg-chip {
  color: var(--gold-hi);
  box-shadow:
    0 0 0 var(--px-ui) var(--wood-900),
    inset 0 0 0 var(--px-ui) var(--gold);
}

.tree__chip-on.rpg-chip {
  background: var(--xp-lo);
  color: var(--xp-hi);
}

.tree.tree .tree__lines {
  display: grid;
  gap: calc(var(--px-ui) * 2);
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 1rem;
  line-height: 1.3;
}

.tree.tree .tree__lines li {
  position: relative;
  display: block;
  margin: 0;
  padding: 0 0 0 calc(var(--px-ui) * 7);
  border: 0;
  background: none;
}

.tree__lines li::before {
  content: '';
  position: absolute;
  left: calc(var(--px-ui) * 1);
  top: 0.45em;
  width: calc(var(--px-ui) * 3);
  height: calc(var(--px-ui) * 3);
  background: var(--gold);
  rotate: 45deg;
}

.tree__actions {
  display: flex;
  flex: none;
}

.tree__actions .rpg-btn {
  flex: 1 1 auto;
}

.tree.tree .tree__blocked {
  display: flex;
  align-items: center;
  gap: calc(var(--px-ui) * 3);
  margin: 0;
  color: var(--text-dim);
  font-size: 0.95rem;
  line-height: 1.25;
}

.tree__blocked img {
  width: calc(var(--px-ui) * 8);
  height: calc(var(--px-ui) * 8);
  flex: none;
  image-rendering: pixelated;
}

/* ── écrans bas (téléphone en paysage) ── */
@media (max-height: 520px) and (min-width: 761px) {
  .tree {
    --tree-node: 38px;
    gap: calc(var(--px-ui) * 3);
    grid-template-areas:
      'head head'
      'branches detail';
    grid-template-rows: auto minmax(0, 1fr);
  }

  .tree__innate {
    display: none;
  }

  .tree__branches {
    gap: calc(var(--px-ui) * 2);
    padding: 0 calc(var(--px-ui) * 3);
  }

  .tree.tree .tree__chain {
    padding-block: calc(var(--px-ui) * 2);
  }

  .tree__card .tree__card-node {
    --node: 44px;
  }
}

/* ── téléphone : une branche à la fois, chaîne verticale ── */
@media (max-width: 760px) {
  .tree {
    --tree-node: 44px;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto auto auto minmax(0, 1fr) auto;
    grid-template-areas: 'head' 'innate' 'tabs' 'branches' 'detail';
    gap: calc(var(--px-ui) * 4);
  }

  .tree__class,
  .tree__resets {
    display: none;
  }

  .tree.tree .tree__innate p {
    font-size: 0.86rem;
  }

  .tree__tabs {
    grid-area: tabs;
    display: flex;
    gap: calc(var(--px-ui) * 3);
  }

  .tree .tree__tab {
    display: grid;
    flex: 1 1 0;
    justify-items: center;
    gap: 0;
    min-width: 0;
    min-height: 44px;
    margin: 0;
    padding: calc(var(--px-ui) * 2) calc(var(--px-ui) * 2);
    border: 0;
    border-radius: 0;
    background: var(--wood-800);
    box-shadow: 0 0 0 var(--px-ui) var(--wood-900), inset 0 calc(var(--px-ui) * -2) 0 rgba(0, 0, 0, 0.3);
    color: var(--text-dim);
    font: 700 0.9rem/1.15 var(--font-ui);
    transform: none;
  }

  .tree .tree__tab span {
    max-width: 100%;
    overflow-wrap: anywhere;
    text-align: center;
  }

  .tree .tree__tab small {
    color: var(--text-faint);
    font-size: 0.82rem;
  }

  .tree .tree__tab.is-active {
    background: var(--wood-500);
    box-shadow: 0 0 0 var(--px-ui) var(--gold), inset 0 calc(var(--px-ui) * -2) 0 rgba(0, 0, 0, 0.3);
    color: var(--gold-hi);
  }

  .tree__branches {
    justify-content: flex-start;
    padding: 0 calc(var(--px-ui) * 2);
  }

  .tree__branch:not(.is-active),
  .tree__branch-head {
    display: none;
  }

  .tree.tree .tree__chain {
    flex-direction: column;
    align-items: stretch;
    gap: calc(var(--px-ui) * 4);
    padding: calc(var(--px-ui) * 3) 0;
  }

  .tree.tree .tree__step,
  .tree.tree .tree__step:first-child {
    flex: none;
    gap: calc(var(--px-ui) * 5);
    padding: calc(var(--px-ui) * 1) calc(var(--px-ui) * 3);
    cursor: pointer;
  }

  .tree.tree .tree__step.is-selected {
    background: rgba(255, 210, 110, 0.1);
    box-shadow: inset 0 0 0 var(--px-ui) var(--gold-lo);
  }

  /* fil vertical : du centre du nœud précédent au centre de celui-ci */
  .tree__step:not(:first-child)::before {
    position: absolute;
    left: calc(var(--px-ui) * 3 + var(--tree-node) / 2 - var(--px-ui));
    bottom: 100%;
    width: calc(var(--px-ui) * 2);
    min-width: 0;
    height: calc(var(--px-ui) * 6);
    flex: none;
    box-shadow: none;
  }

  .tree__step.is-open:not(:first-child)::before {
    background: repeating-linear-gradient(180deg, var(--ember) 0 calc(var(--px-ui) * 2), var(--wood-500) 0 calc(var(--px-ui) * 3));
  }

  .tree .tree__step .rpg-node,
  .tree .tree__step .rpg-node--major {
    --node: var(--tree-node);
  }

  .tree .tree__step .rpg-node.is-selected {
    scale: 1;
  }

  .tree__step-text {
    display: grid;
    min-width: 0;
    line-height: 1.2;
  }

  .tree__step-text strong {
    font-size: 1rem;
    color: var(--text-dim);
  }

  .tree__step.is-on .tree__step-text strong {
    color: var(--gold-hi);
  }

  .tree__step.is-open .tree__step-text strong {
    color: var(--text);
  }

  .tree__step.is-major .tree__step-text strong::after {
    content: ' ★';
    color: var(--gold);
  }

  .tree__step-text small {
    overflow: hidden;
    color: var(--text-faint);
    font-size: 0.86rem;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tree__detail {
    max-height: 34dvh;
    padding: calc(var(--px-ui) * 4);
  }

  .tree__card {
    display: none;
  }

  .tree.tree .tree__lines {
    font-size: 0.9rem;
  }
}
</style>
