<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { ENEMY_TEMPLATES, MAPS } from '../../game/data'
import { RpgButton, RpgCheckbox, RpgPanel, RpgSelect } from '../components'
import { biomeFor } from './biomes'
import { monsterSheet } from '../../game/data/monsterSprites'
import CaveCanvas from './CaveCanvas.vue'

/**
 * Banc d'essai du rendu de grotte (développement uniquement : `#cave-lab`).
 * Affiche n'importe quelle carte du jeu, révélée ou non, sans lancer de partie.
 * Clic sur une case voisine ou flèches : déplacer le héros.
 */
const PLAYER = {
  idleSrc: '/assets/Entities/Characters/Body_A/Animations/Idle_Base/Idle_Down-Sheet.png',
  walkSrc: '/assets/Entities/Characters/Body_A/Animations/Run_Base/Run_Down-Sheet.png',
}
const PORTAL_BLUE = '/assets/world/PORTAL BLUE-Sheet.png'
const PORTAL_RED = '/assets/world/PORTAL RED-Recovered-Recovered-Sheet.png'
const RESOURCES = {
  ore: { src: '/assets/Environment/Props/Static/Rocks.png', frames: 1, crop: [96, 14, 32, 50], className: 'entity-resource' },
  herb: { src: '/assets/Environment/Props/Static/Vegetation.png', frames: 1, crop: [0, 0, 32, 32], className: 'entity-resource' },
}

const mapOptions = Object.values(MAPS).map((map) => ({ value: map.id, label: map.name, hint: map.id }))
const mapId = ref(new URLSearchParams(window.location.search).get('map') ?? mapOptions[0].value)
const revealAll = ref(new URLSearchParams(window.location.search).get('fog') !== '1')
const torch = ref(false)
const talk = ref(false)
const map = computed(() => MAPS[mapId.value])
const hero = reactive({ x: 1, y: 1, walking: false })
let walkTimer = null

watch(
  map,
  (next) => {
    hero.x = next.start?.x ?? 1
    hero.y = next.start?.y ?? 1
  },
  { immediate: true },
)

const radius = computed(() => (torch.value ? 3 : 2))

const cells = computed(() => {
  const def = map.value
  const list = []
  for (let y = 0; y < def.height; y += 1) {
    for (let x = 0; x < def.width; x += 1) {
      const here = (entry) => entry && entry.x === x && entry.y === y
      const discovered = revealAll.value || Math.max(Math.abs(x - hero.x), Math.abs(y - hero.y)) <= radius.value
      const cell = {
        id: `${x},${y}`,
        x,
        y,
        tile: def.tiles[y]?.[x] ?? '#',
        discovered,
        enemy: (def.enemies ?? []).find(here) ?? null,
        npc: (def.npcs ?? []).find(here) ?? null,
        resource: (def.resources ?? []).find(here) ?? null,
        chest: (def.chests ?? []).find(here) ?? null,
        lever: (def.levers ?? []).find(here) ?? null,
        isExit: here(def.exit),
        hasPortal: here(def.secretPortal),
        hasBackPortal: here(def.backPortal),
        inAgro: (def.enemies ?? []).some((enemy) => Math.abs(enemy.x - x) + Math.abs(enemy.y - y) === 1) && def.tiles[y]?.[x] === '.',
        sprite: null,
      }
      if (cell.npc) cell.sprite = { src: cell.npc.portrait, frames: cell.npc.portrait?.endsWith('.svg') ? 1 : 4, className: 'entity-npc' }
      else if (cell.lever) cell.sprite = { src: '/assets/Icons/levier-non-actionne.png', frames: 1, className: 'entity-lever' }
      else if (cell.resource) cell.sprite = RESOURCES[cell.resource.type] ?? { src: '/assets/world/tree-' + biomeFor(def.id).name + '.png', frames: 1, className: 'entity-resource' }
      else if (cell.chest) cell.sprite = { src: cell.chest.reward ? '/assets/world/reliquary.png' : '/assets/world/treasure-chest.png', frames: 1, frame: 0, className: 'entity-chest' }
      else if (cell.hasPortal) cell.sprite = { src: PORTAL_RED, frames: 8, className: 'entity-portal secret' }
      else if (cell.hasBackPortal) cell.sprite = { src: PORTAL_BLUE, frames: 8, className: 'entity-portal return' }
      else if (cell.isExit) cell.sprite = { src: PORTAL_BLUE, frames: 8, className: 'entity-portal exit' }
      list.push(cell)
    }
  }
  return list
})

const enemies = computed(() =>
  (map.value.enemies ?? [])
    .filter((enemy) => revealAll.value || Math.max(Math.abs(enemy.x - hero.x), Math.abs(enemy.y - hero.y)) <= radius.value)
    .map((enemy) => {
      const template = ENEMY_TEMPLATES[enemy.templateId]
      const src = monsterSheet(template?.asset)?.set['map-idle'] ?? template?.asset
      return { id: enemy.id, src, frames: monsterSheet(src)?.frames ?? 4, x: enemy.x, y: enemy.y, walking: false, scale: template?.giant ? 2.2 : 1 }
    }),
)

function step(dx, dy) {
  const x = hero.x + dx
  const y = hero.y + dy
  if ((map.value.tiles[y]?.[x] ?? '#') !== '.') return
  hero.x = x
  hero.y = y
  hero.walking = true
  clearTimeout(walkTimer)
  walkTimer = setTimeout(() => {
    hero.walking = false
  }, 190)
}

function onCell(cell) {
  const dx = cell.x - hero.x
  const dy = cell.y - hero.y
  if (Math.abs(dx) + Math.abs(dy) === 1) step(dx, dy)
}

const KEYS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }
window.addEventListener('keydown', (event) => {
  const dir = KEYS[event.code]
  if (dir && event.target?.getAttribute?.('role') !== 'combobox') {
    event.preventDefault()
    step(...dir)
  }
})
</script>

<template>
  <main class="cave-lab">
    <RpgPanel variant="stone" class="cave-lab__bar">
      <RpgSelect v-model="mapId" label="Carte" :options="mapOptions" class="cave-lab__select" />
      <RpgCheckbox v-model="revealAll">Tout révéler</RpgCheckbox>
      <RpgCheckbox v-model="torch">Torche runique</RpgCheckbox>
      <RpgCheckbox v-model="talk">Bulle</RpgCheckbox>
      <RpgButton size="sm" variant="slate" @click="hero.x = map.start?.x ?? 1; hero.y = map.start?.y ?? 1">Replacer le héros</RpgButton>
    </RpgPanel>
    <RpgPanel variant="ornate" :title="map.name" class="cave-lab__frame" :style="{ '--ratio': map.width / map.height }">
      <CaveCanvas
        :map-id="map.id"
        :cols="map.width"
        :rows="map.height"
        :cells="cells"
        :player="{ ...hero, ...PLAYER }"
        :enemies="enemies"
        :light-radius="torch ? 4.1 : 3.1"
        :torch-lit="torch"
        :speech="talk ? 'Des leviers… Il doit y avoir un ordre à respecter.' : ''"
        @cell-click="onCell"
      />
    </RpgPanel>
  </main>
</template>

<style>
.cave-lab {
  display: grid;
  justify-items: center;
  gap: 18px;
  padding: 18px;
}

.cave-lab__bar.rpg-panel {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 18px;
}

.cave-lab__select {
  min-width: 260px;
}

.cave-lab__frame.rpg-panel {
  width: min(100%, calc((100dvh - 190px) * var(--ratio)));
  margin-top: 12px;
}
</style>
