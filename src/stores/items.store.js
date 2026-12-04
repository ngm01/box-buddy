import { defineStore } from 'pinia'
import { supabase } from 'src/utils/supabase'
import { ilikeContains } from 'src/utils/postgrest'

const normalizeTags = (tags) => {
  if (Array.isArray(tags)) {
    return tags.map((tag) => String(tag).trim()).filter(Boolean)
  }

  if (typeof tags === 'string') {
    return tags
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean)
  }

  return []
}

export const useItemsStore = defineStore('items', () => {
  const fetchItemsByBox = async (boxId, searchTerm = '') => {
    let query = supabase
      .from('items')
      .select('*')
      .eq('box_id', boxId)
      .order('date_updated', { ascending: false, nullsFirst: false })
      .order('created_time', { ascending: false, nullsFirst: false })

    if (searchTerm?.trim()) {
      const term = ilikeContains(searchTerm.trim())
      query = query.or(`name.ilike.${term},description.ilike.${term}`)
    }

    const { data, error } = await query
    if (error) throw error
    return data || []
  }

  // Returns { [boxId]: itemCount }. Counting in the database avoids reading
  // item rows, which PostgREST caps at 1,000 per response.
  const countItemsByBox = async (boxIds) => {
    const counts = {}
    if (!boxIds.length) return counts

    // One request: PostgREST embeds a per-box count through the
    // items.box_id → boxes.id foreign key (items_box_id_fkey).
    const { data, error } = await supabase
      .from('boxes')
      .select('id, items(count)')
      .in('id', boxIds)
    if (error) throw error
    for (const row of data) counts[row.id] = row.items?.[0]?.count ?? 0
    return counts
  }

  // One request, so PostgREST inserts every row in a single statement:
  // either all items are saved or none are, and a retry can't duplicate.
  const createItems = async (itemsData) => {
    const { data, error } = await supabase
      .from('items')
      .insert(itemsData.map((item) => ({ ...item, tags: normalizeTags(item.tags) })))
      .select()
    if (error) throw error
    return data
  }

  const updateItem = async (itemId, itemData) => {
    const { data, error } = await supabase
      .from('items')
      .update({ ...itemData, tags: normalizeTags(itemData.tags) })
      .eq('id', itemId)
      .select()
      .single()
    if (error) throw error
    return data
  }

  const deleteItem = async (itemId) => {
    const { error } = await supabase.from('items').delete().eq('id', itemId)
    if (error) throw error
  }

  return { fetchItemsByBox, countItemsByBox, createItems, updateItem, deleteItem }
})
