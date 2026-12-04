<template>
  <div>
    <div class="text-caption text-grey-7 q-mb-sm">Access level</div>
    <div class="row q-col-gutter-sm" role="radiogroup" aria-label="Access level">
      <div v-for="option in OPTIONS" :key="option.value" class="col-6">
        <div
          class="access-option cursor-pointer rounded-borders q-pa-md"
          :class="modelValue === option.value ? 'access-option--active' : 'access-option--inactive'"
          role="radio"
          :aria-checked="modelValue === option.value"
          tabindex="0"
          @click="emit('update:modelValue', option.value)"
          @keydown.enter.prevent="emit('update:modelValue', option.value)"
          @keydown.space.prevent="emit('update:modelValue', option.value)"
        >
          <q-icon :name="option.icon" size="20px" class="q-mb-xs" />
          <div class="text-subtitle2">{{ option.label }}</div>
          <div class="text-caption text-grey-6">{{ option.caption }}</div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
// Private/Public choice for a box, used when creating and editing one.
defineProps({
  modelValue: { type: String, default: 'private' },
})
const emit = defineEmits(['update:modelValue'])

const OPTIONS = [
  { value: 'private', icon: 'lock', label: 'Private', caption: 'Only you' },
  { value: 'public', icon: 'language', label: 'Public', caption: 'Anyone with an account' },
]
</script>

<style scoped>
.access-option {
  border: 2px solid transparent;
  transition:
    border-color 0.15s ease,
    background-color 0.15s ease;
}
.access-option--active {
  border-color: var(--q-primary);
  background-color: rgba(var(--q-primary-rgb, 25, 118, 210), 0.06);
}
.access-option--inactive {
  border-color: #e0e0e0;
  background-color: #fafafa;
}
.access-option--inactive:hover {
  border-color: #bdbdbd;
}
</style>
