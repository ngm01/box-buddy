<template>
  <q-select
    :model-value="modelValue || null"
    :options="filteredOptions"
    label="Location"
    hint="Optional · e.g. Garage, Basement, Storage unit"
    filled
    use-input
    hide-selected
    fill-input
    clearable
    input-debounce="0"
    maxlength="60"
    @filter="filterOptions"
    @input-value="(value) => emit('update:modelValue', value)"
    @update:model-value="(value) => emit('update:modelValue', value || '')"
  >
    <template #prepend>
      <q-icon name="place" />
    </template>
  </q-select>
</template>

<script setup>
import { ref } from 'vue'

// Free-text location with suggestions from the user's existing ones. Typing
// sets the value directly; picking a suggestion just fills it in.
const props = defineProps({
  modelValue: { type: String, default: '' },
  options: { type: Array, default: () => [] },
})
const emit = defineEmits(['update:modelValue'])

const filteredOptions = ref([])

const filterOptions = (input, update) => {
  update(() => {
    const needle = input.trim().toLowerCase()
    filteredOptions.value = props.options.filter((o) => o.toLowerCase().includes(needle))
  })
}
</script>
