<template>
  <q-dialog v-model="isOpen">
    <q-card class="qr-dialog column no-wrap">
      <!-- Header -->
      <div class="row items-start q-px-lg q-pt-lg q-pb-md">
        <div class="col">
          <div class="text-h6 text-weight-bold">QR code &amp; label</div>
          <div class="text-body2 text-grey-6">{{ props.box?.name }}</div>
        </div>
        <q-btn flat round dense icon="close" aria-label="Close dialog" v-close-popup />
      </div>

      <q-separator />

      <!-- Body -->
      <div class="col overflow-auto q-pa-lg">
        <!-- Preview: the same SVG that prints and downloads -->
        <div class="label-preview row items-center justify-center q-mb-md">
          <img
            v-if="svgDataUrl"
            :src="svgDataUrl"
            :alt="`${previewAlt} for ${props.box?.name}`"
            class="label-preview__image"
            :style="previewStyle"
          />
          <q-spinner v-else color="primary" size="32px" />
        </div>

        <div class="text-caption text-grey-7 q-mb-xs">Print</div>
        <q-btn-toggle
          v-model="variant"
          spread
          no-caps
          unelevated
          toggle-color="primary"
          color="grey-2"
          text-color="grey-9"
          class="q-mb-md"
          :options="[
            { label: 'Full label', value: 'label' },
            { label: 'QR code only', value: 'qr' },
          ]"
        />

        <div class="text-caption text-grey-7 q-mb-xs">Size</div>
        <q-btn-toggle
          v-model="preset"
          spread
          no-caps
          unelevated
          toggle-color="primary"
          color="grey-2"
          text-color="grey-9"
          :options="presetOptions"
        />
        <div class="text-caption text-grey-6 q-mt-xs">{{ sizeCaption }}</div>
      </div>

      <q-separator />

      <!-- Actions -->
      <div class="row items-center q-gutter-x-sm q-pa-md">
        <q-btn
          unelevated
          color="primary"
          no-caps
          icon="print"
          label="Print"
          :loading="busy === 'print'"
          :disable="!svg || !!busy"
          @click="print"
        />
        <q-btn
          outline
          color="primary"
          no-caps
          icon="download"
          label="Download"
          :loading="busy === 'download'"
          :disable="!svg || !!busy"
        >
          <q-menu anchor="top left" self="bottom left">
            <q-list style="min-width: 160px">
              <q-item v-close-popup clickable @click="download('png')">
                <q-item-section avatar><q-icon name="image" /></q-item-section>
                <q-item-section>PNG image</q-item-section>
              </q-item>
              <q-item v-close-popup clickable @click="download('svg')">
                <q-item-section avatar><q-icon name="code" /></q-item-section>
                <q-item-section>SVG (scalable)</q-item-section>
              </q-item>
            </q-list>
          </q-menu>
        </q-btn>
        <q-space />
        <q-btn
          flat
          round
          color="primary"
          icon="share"
          aria-label="Share"
          :loading="busy === 'share'"
          :disable="!svg || !!busy"
          @click="share"
        >
          <q-tooltip>Share</q-tooltip>
        </q-btn>
      </div>
    </q-card>
  </q-dialog>

  <!-- Print-only surface; hidden on screen, see .bb-print-root in app.scss -->
  <Teleport v-if="isOpen" to="body">
    <div class="bb-print-root">
      <img
        v-if="svgDataUrl"
        ref="printImageRef"
        :src="svgDataUrl"
        alt=""
        :style="{ width: `${size.widthMm}mm`, height: `${size.heightMm}mm`, display: 'block' }"
      />
    </div>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useQuasar } from 'quasar'
import { Capacitor } from '@capacitor/core'
import { getBoxQrValue, getBoxShortIdentifier } from 'src/utils/boxQr'
import {
  DEFAULT_PRESET,
  LABEL_PRESETS,
  buildLabelSvg,
  getLabelSize,
  svgToDataUrl,
  svgToPngBlob,
} from 'src/utils/labelSvg'
import { printDocument, printImage } from 'src/services/print.service'

const $q = useQuasar()

const props = defineProps({
  box: {
    type: Object,
    required: true,
  },
})

const isOpen = ref(false)
defineExpose({ isOpen })

const isNative = Capacitor.isNativePlatform()

// The last size used is remembered per device: people tend to own one stock.
const PRESET_STORAGE_KEY = 'bb.labelPreset'
const readStoredPreset = () => {
  try {
    const stored = window.localStorage.getItem(PRESET_STORAGE_KEY)
    return stored in LABEL_PRESETS ? stored : DEFAULT_PRESET
  } catch {
    return DEFAULT_PRESET
  }
}

const variant = ref('label')
const preset = ref(readStoredPreset())
const busy = ref('') // '' | 'print' | 'download' | 'share'
const svg = ref('')
const printImageRef = ref(null)

watch(preset, (value) => {
  try {
    window.localStorage.setItem(PRESET_STORAGE_KEY, value)
  } catch {
    // Storage blocked (private mode): the choice just isn't remembered.
  }
})

const presetOptions = Object.entries(LABEL_PRESETS).map(([value, p]) => ({ label: p.label, value }))
const size = computed(() => getLabelSize(preset.value, variant.value))
const formatInches = (mm) => `${Math.round((mm / 25.4) * 100) / 100} in`
const sizeCaption = computed(() =>
  variant.value === 'qr'
    ? `${formatInches(size.value.widthMm)} square`
    : LABEL_PRESETS[preset.value].stock,
)
// Fit the preview in a fixed box, keeping the label's proportions, so a
// 1 in QR code and a 4×6 label both show at a readable size.
const PREVIEW_MAX = { width: 360, height: 260 }
const previewStyle = computed(() => {
  const { widthMm, heightMm } = size.value
  const scale = Math.min(PREVIEW_MAX.width / widthMm, PREVIEW_MAX.height / heightMm)
  return { width: `${widthMm * scale}px`, height: `${heightMm * scale}px` }
})
const previewAlt = computed(() => (variant.value === 'qr' ? 'QR code' : 'Label'))
const svgDataUrl = computed(() => (svg.value ? svgToDataUrl(svg.value) : ''))

const qrValue = computed(() => getBoxQrValue(props.box))
const baseFilename = computed(() => {
  const name = props.box?.name || 'box'
  return `${name}-${variant.value === 'qr' ? 'qr' : 'label'}-${preset.value}`
})

// Rebuilt whenever the box, format or size changes. A newer build wins if
// two overlap.
let latestBuild = 0
watch(
  [isOpen, qrValue, () => props.box?.name, variant, preset],
  async () => {
    if (!isOpen.value || !qrValue.value) return
    const buildId = ++latestBuild
    const built = await buildLabelSvg({
      qrValue: qrValue.value,
      name: props.box?.name || 'Untitled box',
      identifier: getBoxShortIdentifier(props.box),
      preset: preset.value,
      variant: variant.value,
    })
    if (buildId === latestBuild) svg.value = built
  },
  { immediate: true },
)

const blobToDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })

// Runs one action at a time and turns failures into a toast.
const run = async (kind, action) => {
  if (busy.value) return
  busy.value = kind
  try {
    await action()
  } catch (err) {
    if (err?.name === 'AbortError') return
    console.error(`Label ${kind} failed:`, err)
    $q.notify({ type: 'negative', message: err?.message || 'Something went wrong.' })
  } finally {
    busy.value = ''
  }
}

// <a download> does nothing inside the iOS WebView, so native hands the file
// to the share sheet (which offers Save to Files / Photos / Print).
const shareFiles = async (files, extra = {}) => {
  if (!navigator.canShare?.({ files })) {
    throw new Error('Sharing files is not supported on this device.')
  }
  await navigator.share({ files, title: props.box.name, ...extra })
}

const saveFile = async (blob, filename) => {
  if (isNative) return shareFiles([new File([blob], filename, { type: blob.type })])
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

// iOS prints a rendered PNG at the label's physical size, because the
// WebView print formatter came out blank; the web prints `.bb-print-root`.
const print = () =>
  run('print', async () => {
    const jobName = `${props.box.name || 'Box'} ${variant.value === 'qr' ? 'QR code' : 'label'}`
    if (isNative) {
      const dataUrl = await blobToDataUrl(await svgToPngBlob(svg.value, size.value))
      await printImage({ dataUrl, ...size.value, jobName })
      return
    }
    await nextTick()
    await printImageRef.value?.decode?.().catch(() => {})
    await printDocument({ jobName })
  })

const download = (format) =>
  run('download', async () => {
    const blob =
      format === 'svg'
        ? new Blob([svg.value], { type: 'image/svg+xml;charset=utf-8' })
        : await svgToPngBlob(svg.value, size.value)
    await saveFile(blob, `${baseFilename.value}.${format}`)
  })

const share = () =>
  run('share', async () => {
    const blob = await svgToPngBlob(svg.value, size.value)
    const file = new File([blob], `${baseFilename.value}.png`, { type: 'image/png' })
    if (navigator.canShare?.({ files: [file] })) {
      await shareFiles([file], { url: qrValue.value })
    } else if (navigator.share) {
      await navigator.share({ title: props.box.name, url: qrValue.value })
    } else {
      throw new Error('Sharing is not supported on this browser.')
    }
  })
</script>

<style scoped>
.qr-dialog {
  width: min(440px, 95vw);
}

.label-preview {
  background: #f5f5f5;
  border-radius: 12px;
  padding: 16px;
  min-height: 200px;
}

.label-preview__image {
  display: block;
  max-width: 100%;
  object-fit: contain;
  background: #fff;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.15);
}
</style>
