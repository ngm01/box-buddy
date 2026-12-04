import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { isAuthRetryableFetchError } from '@supabase/supabase-js'
import { supabase } from 'src/utils/supabase'
import { markServiceUnavailable } from 'src/utils/serviceStatus'
import { getAuthRedirectUrl } from 'src/config/app.config'
import { initPayments, teardownPayments } from 'src/services/payments.service'
import { useBoxesStore } from 'src/stores/boxes.store'
import { useCreditsStore } from 'src/stores/credits.store'
import { removeAllUserPhotos } from 'src/services/boxPhotos'

const SESSION_CHECK_TIMEOUT_MS = 8000

export const useAuthStore = defineStore('auth', () => {
  const user = ref(null)
  const accessToken = ref(null)

  const token = computed(() => accessToken.value)
  const isAuthenticated = computed(() => !!user.value)
  // The username: unique, chosen at signup, and part of every box URL.
  const displayName = computed(() => user.value?.user_metadata?.display_name || '')

  // Keep store in sync whenever Supabase auth state changes
  // (login, logout, token refresh, tab focus, etc.)
  supabase.auth.onAuthStateChange((event, session) => {
    user.value = session?.user ?? null
    accessToken.value = session?.access_token ?? null

    // RevenueCat must be identified as the Supabase user id (the credit
    // webhook's join key) only once a session actually exists — never on
    // bare app load. initPayments is idempotent across repeat events.
    if (session?.user) {
      initPayments(session.user).catch((err) => console.error('Payments init failed:', err))
    } else if (event === 'SIGNED_OUT') {
      teardownPayments().catch((err) => console.error('Payments teardown failed:', err))
      // Every sign-out path (logout button, 401 handler, expired refresh)
      // lands here. In hash mode none of them reload the page, so clear the
      // previous user's data before someone else signs in.
      useBoxesStore().reset()
      useCreditsStore().reset()
    }
  })

  // The persisted session's user metadata is a snapshot from the last token
  // refresh, so a display name changed on another device stays stale here for
  // up to an hour (and new boxes would get the old name in their URLs).
  // Compare with the server on load and when the app comes back to the
  // foreground; on a mismatch, refresh the session so storage, the JWT and
  // this store all pick up the new metadata.
  const USER_SYNC_MIN_INTERVAL_MS = 30_000
  let lastUserSync = 0
  const syncUserFromServer = async () => {
    if (!user.value || Date.now() - lastUserSync < USER_SYNC_MIN_INTERVAL_MS) return
    lastUserSync = Date.now()
    try {
      const { data, error } = await supabase.auth.getUser()
      if (error || !data?.user) return
      const fresh = data.user.user_metadata?.display_name
      if (fresh && fresh !== user.value?.user_metadata?.display_name) {
        const { error: refreshError } = await supabase.auth.refreshSession()
        if (refreshError) user.value = data.user
      }
    } catch (err) {
      console.warn('Could not re-check the signed-in user', err)
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') syncUserFromServer()
    })
  }

  // Hydrates the store from the persisted Supabase session and
  // returns true if a valid session exists.
  //
  // getSession() refreshes an expired token over the network and retries for
  // ~30s when the backend is unreachable, which would hold the router guard
  // (and so the first render) that whole time. Cap it, and flag the outage so
  // App.vue shows the ServiceUnavailable screen instead of a blank page.
  const loadFromStorage = async () => {
    let timer
    const timedOut = new Promise((_, reject) => {
      timer = setTimeout(
        () => reject(new Error('Session check timed out')),
        SESSION_CHECK_TIMEOUT_MS,
      )
    })

    try {
      const {
        data: { session },
        error,
      } = await Promise.race([supabase.auth.getSession(), timedOut])
      if (error && isAuthRetryableFetchError(error)) throw error

      user.value = session?.user ?? null
      accessToken.value = session?.access_token ?? null
      if (session) syncUserFromServer()
      return !!session
    } catch (err) {
      console.error('Session check failed:', err)
      markServiceUnavailable()
      return false
    } finally {
      clearTimeout(timer)
    }
  }

  const hasValidSession = async () => loadFromStorage()

  const login = async (email, password) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
    return { ok: true, user: data.user }
  }

  // Accepts both camelCase (displayName/redirectTo) and snake_case
  // (display_name/redirect_to) so existing call sites keep working.
  const signup = async ({ email, password, display_name, redirect_to, displayName, redirectTo }) => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { display_name: display_name ?? displayName },
        emailRedirectTo: redirect_to ?? redirectTo,
      },
    })
    if (error) return { ok: false, message: error.message, error }
    return { ok: true, user: data.user, raw: data }
  }

  const logout = async () => {
    await supabase.auth.signOut()
    return { ok: true, message: 'Logged out' }
  }

  // Supabase emails a confirmation link; the address only changes once it's
  // clicked (with "secure email change" on, both old and new must confirm).
  const updateEmail = async (email) => {
    const { error } = await supabase.auth.updateUser(
      { email },
      { emailRedirectTo: getAuthRedirectUrl('/account') },
    )
    if (error) throw error
  }

  // Re-checks the current password first so an unattended signed-in device
  // can't be used to take over the account.
  const updatePassword = async (currentPassword, newPassword) => {
    const { error: verifyError } = await supabase.auth.signInWithPassword({
      email: user.value?.email,
      password: currentPassword,
    })
    if (verifyError) throw new Error('Current password is incorrect')

    const { error } = await supabase.auth.updateUser({ password: newPassword })
    if (error) throw error
  }

  // The cached session user goes stale when an email change is confirmed in
  // another tab or via a link, so re-read it from the server.
  const refreshUser = async () => {
    const { data, error } = await supabase.auth.getUser()
    if (error) throw error
    user.value = data.user
    return data.user
  }

  // Renames the user everywhere at once (see
  // 202610310003_change_display_name.sql). A rejected name throws with the
  // RPC's code and message. The new name is in the user metadata on the
  // server; refreshing the session brings it into this store.
  const changeDisplayName = async (name) => {
    const { data, error } = await supabase.rpc('change_display_name', { p_display_name: name })
    if (error) throw error
    if (!data?.ok) {
      const rejected = new Error(data?.message || 'Could not change your display name.')
      rejected.code = data?.code
      throw rejected
    }
    const { error: refreshError } = await supabase.auth.refreshSession()
    if (refreshError) throw refreshError
  }

  // See backend/Supabase/migrations/202610200001_delete_own_account.sql.
  const deleteAccount = async () => {
    // SQL can't delete storage objects, so box photos go first. Best effort,
    // so a storage hiccup never traps someone in an account they want gone.
    if (user.value?.id) {
      await removeAllUserPhotos(user.value.id).catch((error) =>
        console.error('Error removing box photos:', error),
      )
    }
    const { error } = await supabase.rpc('delete_own_account')
    if (error) throw error
    // The user no longer exists, so the server-side sign-out may fail;
    // clearing the local session is what matters.
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {})
  }

  return {
    user,
    token,
    accessToken,
    isAuthenticated,
    displayName,
    hasValidSession,
    loadFromStorage,
    signup,
    login,
    logout,
    updateEmail,
    changeDisplayName,
    refreshUser,
    updatePassword,
    deleteAccount,
  }
})
