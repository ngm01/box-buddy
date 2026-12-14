<template>
  <div class="q-pa-md">
    <!-- Done photos: their items are already on the session list below -->
    <div v-for="(photo, idx) in donePhotos" :key="photo.id" class="q-mb-md">
      <div class="row items-center no-wrap q-gutter-x-sm">
        <img :src="photo.dataUrl" class="result-thumb" alt="" />
        <div class="col">
          <div class="text-body2 text-weight-medium">
            Photo {{ idx + 1 }} ·
            <template v-if="photo.items.length > 0">
              {{ photo.items.length }} item{{ photo.items.length !== 1 ? 's' : '' }} added
            </template>
            <template v-else>no items recognised</template>
          </div>
          <q-btn
            flat
            dense
            no-caps
            size="sm"
            class="text-grey-6 q-px-none"
            label="Something wrong? Retry free"
            @click="$emit('retry-photo', photo.id)"
          />
        </div>
      </div>
    </div>

    <!-- Error photo groups -->
    <div v-for="photo in errorPhotos" :key="photo.id" class="q-mb-md">
      <div class="row items-center no-wrap q-gutter-x-sm">
        <img :src="photo.dataUrl" class="result-thumb" alt="" />
        <div class="col">
          <div class="text-caption text-negative q-mb-xs">
            {{ photo.error || 'Failed to identify' }}
          </div>
          <q-btn
            flat
            dense
            no-caps
            size="sm"
            color="negative"
            label="Retry"
            @click="$emit('retry-photo', photo.id)"
          />
        </div>
      </div>
    </div>

    <div v-if="totalDetected > 0" class="text-caption text-grey-7 text-center q-mb-sm">
      Remove or rename items in the list below, then add them to the box.
    </div>

    <q-btn
      outline
      color="primary"
      class="full-width"
      no-caps
      icon="add_a_photo"
      label="Scan more photos"
      @click="$emit('scan-more')"
    />
  </div>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  photos: { type: Array, required: true },
})

defineEmits(['retry-photo', 'scan-more'])

const donePhotos = computed(() => props.photos.filter((p) => p.status === 'done'))
const errorPhotos = computed(() => props.photos.filter((p) => p.status === 'error'))
const totalDetected = computed(() => donePhotos.value.reduce((n, p) => n + p.items.length, 0))
</script>

<style scoped>
.result-thumb {
  width: 48px;
  height: 48px;
  object-fit: cover;
  border-radius: 6px;
  flex-shrink: 0;
}
</style>
