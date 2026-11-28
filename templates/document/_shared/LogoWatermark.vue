<script setup lang="ts">
import { Image, View } from './pdf'

defineProps<{ src?: string }>()

/**
 * A large faded logo in the bottom-left corner, whole on the page: 20pt in from the left and bottom edges. Footers start
 * 40pt in, hence -20. It reaches higher than the bottom margin, so place it in the first element on the page: that way
 * all text is drawn on top of it.
 */
const position = { position: 'absolute', left: -20, bottom: -20, width: 180, height: 180 } as const
</script>

<template>
  <template v-if="src">
    <Image :src="src" :style="{ ...position, objectFit: 'contain' }" />
    <View :style="{ ...position, backgroundColor: 'white', opacity: 0.8 }" />
  </template>
</template>
