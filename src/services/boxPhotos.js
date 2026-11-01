import { supabase } from 'src/utils/supabase'

// Box photos live in the private `box-photos` bucket at
// <user_id>/<box_id>/<file>.jpg, and boxes.photo_path points at the current
// one (see 202610310005_box_photos.sql).
const BUCKET = 'box-photos'
const MAX_EDGE_PX = 1280
const JPEG_QUALITY = 0.8
const SIGNED_URL_TTL_S = 60 * 60

const loadImage = (src) =>
  new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not read the photo.'))
    img.src = src
  })

// Scan photos can be several MB straight off the camera; a 1280px JPEG is
// plenty for a thumbnail and a full-screen view.
async function compressPhoto(dataUrl) {
  const img = await loadImage(dataUrl)
  const scale = Math.min(1, MAX_EDGE_PX / Math.max(img.naturalWidth, img.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(img.naturalWidth * scale)
  canvas.height = Math.round(img.naturalHeight * scale)
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not compress the photo.'))),
      'image/jpeg',
      JPEG_QUALITY,
    ),
  )
}

/**
 * Uploads a photo as the box's current photo and removes the previous one.
 * Returns the new storage path, or null when the user doesn't own the box
 * (someone a box is shared with can add items but not change its photo).
 */
export async function replaceBoxPhoto({ userId, boxId, dataUrl }) {
  const { data: current, error: readError } = await supabase
    .from('boxes')
    .select('user_id, photo_path')
    .eq('id', boxId)
    .single()
  if (readError) throw readError
  if (current.user_id !== userId) return null
  const previousPath = current.photo_path

  const blob = await compressPhoto(dataUrl)
  const path = `${userId}/${boxId}/${Date.now()}.jpg`

  const { error: uploadError } = await supabase.storage
    .from(BUCKET)
    .upload(path, blob, { contentType: 'image/jpeg' })
  if (uploadError) throw uploadError

  const { error: updateError } = await supabase
    .from('boxes')
    .update({ photo_path: path })
    .eq('id', boxId)
  if (updateError) {
    await supabase.storage.from(BUCKET).remove([path])
    throw updateError
  }

  // Best effort: a leftover old photo only costs storage.
  if (previousPath) {
    const { error } = await supabase.storage.from(BUCKET).remove([previousPath])
    if (error) console.error('Could not remove the previous box photo:', error)
  }

  return path
}

/** Signed URLs for many photo paths in one request, keyed by path. */
export async function getBoxPhotoUrls(paths) {
  const unique = [...new Set(paths.filter(Boolean))]
  if (!unique.length) return {}
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrls(unique, SIGNED_URL_TTL_S)
  if (error) throw error
  return Object.fromEntries(
    data.filter((entry) => entry.signedUrl).map((entry) => [entry.path, entry.signedUrl]),
  )
}

/** Removes every photo stored for a box, including any stray older ones. */
export async function removeBoxPhotos(userId, boxId) {
  const folder = `${userId}/${boxId}`
  const { data, error } = await supabase.storage.from(BUCKET).list(folder, { limit: 1000 })
  if (error) throw error
  if (!data.length) return
  const { error: removeError } = await supabase.storage
    .from(BUCKET)
    .remove(data.map((file) => `${folder}/${file.name}`))
  if (removeError) throw removeError
}

/** Removes all of a user's box photos, before their account is deleted. */
export async function removeAllUserPhotos(userId) {
  const { data: folders, error } = await supabase.storage.from(BUCKET).list(userId, { limit: 1000 })
  if (error) throw error
  for (const folder of folders) {
    await removeBoxPhotos(userId, folder.name)
  }
}
