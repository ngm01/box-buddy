// Small helpers shared by pages, stores and composables.

// Tags arrive as an array or a comma-separated string; always returns a
// clean array of non-empty strings.
export const normalizeTags = (tags) => {
  if (Array.isArray(tags)) {
    return tags
      .filter((tag) => tag != null)
      .map((tag) => String(tag).trim())
      .filter(Boolean)
  }
  if (typeof tags === 'string') {
    return tags
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean)
  }
  return []
}

// "Dec 4, 2026", or a dash when there's no date.
export const formatDate = (value) => {
  if (!value) return '—'
  return new Date(value).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

// Message for a failed API (axios) or Supabase call.
export const errorText = (error) =>
  error?.response?.data?.message || error?.message || 'Something went wrong. Please try again.'
