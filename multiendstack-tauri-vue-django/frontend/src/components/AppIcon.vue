<script setup lang="ts">
import { icons } from '@/utils/icons';
defineProps({ name: { type: String, required: true } });
</script>
<template>
  <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
    <path :d="icons[name] ?? icons.file" />
  </svg>
</template>
