<template>
  <q-page class="q-pa-md">
    <div v-if="status === 'loading'" class="row justify-center q-pa-xl">
      <q-spinner color="primary" size="40px" />
    </div>

    <q-banner v-else-if="status === 'forbidden'" rounded class="bg-orange-1 text-orange-10">
      <template #avatar>
        <q-icon name="lock" />
      </template>
      You scanned a valid QR code, but you do not have access to this box. Ask the owner to grant
      you access or make the box public.
    </q-banner>

    <q-banner v-else-if="status === 'not_found'" rounded class="bg-grey-2 text-grey-9">
      <template #avatar>
        <q-icon name="search_off" />
      </template>
      This box could not be found. The link may be incorrect or the box was removed.
    </q-banner>

    <q-banner v-else rounded class="bg-red-1 text-red-10">
      <template #avatar>
        <q-icon name="error" />
      </template>
      We could not open this box right now. Check your connection and try again.
      <template #action>
        <q-btn flat label="Retry" @click="resolve" />
      </template>
    </q-banner>
  </q-page>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useBoxesStore } from 'src/stores/boxes.store'
import { getBoxPath } from 'src/utils/boxQr'

// Landing page for printed QR labels (/b/:short_id). The router guard has
// already restored the session, so RLS sees the signed-in user.
const route = useRoute()
const router = useRouter()
const boxesStore = useBoxesStore()

const status = ref('loading') // loading | forbidden | not_found | error

const resolve = async () => {
  status.value = 'loading'
  const shortId = route.params.short_id
  try {
    const access = await boxesStore.getBoxByShortId(shortId)
    if (route.params.short_id !== shortId) return
    if (access.status_code === 200) {
      // replace, so Back doesn't land on this redirect again.
      await router.replace(getBoxPath(access.display_name, access.box_name))
      return
    }
    status.value = access.status_code === 403 ? 'forbidden' : 'not_found'
  } catch (error) {
    console.error('Unable to resolve box short link', error)
    status.value = 'error'
  }
}

onMounted(resolve)

// A second label opened while this page is showing reuses the component.
watch(
  () => route.params.short_id,
  (shortId) => {
    if (shortId) resolve()
  },
)
</script>
