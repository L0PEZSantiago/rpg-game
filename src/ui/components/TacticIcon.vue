<script setup>
import { art, palette } from '../icons/tacticIcons'
defineProps({ kind: String })
</script>

<template>
  <svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
    <path v-for="(path, color) in art[kind]" :key="color" :d="path" :fill="palette[color]" />
  </svg>
</template>
