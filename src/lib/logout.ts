import { createClient } from '@/lib/supabase'

/**
 * Signs the user out, clears any stored Supabase session, and hard-reloads to /login.
 * A hard reload reinitializes the Supabase client, which avoids a broken client
 * state when the session has already expired.
 */
export async function logout() {
  try {
    // Try to sign out, but don't wait too long
    await Promise.race([
      createClient().auth.signOut(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), 2000))
    ])
  } catch (error) {
    // If signOut fails or times out, continue anyway
    console.log('SignOut error (continuing anyway):', error)
  }

  if (typeof window !== 'undefined') {
    // Clear all Supabase-related items from both localStorage and sessionStorage
    // (especially important for mobile)
    const storageKeys = ['supabase.auth.token', 'sb-uxtdsiqlzhzrwqyozuho-auth-token']

    storageKeys.forEach(key => {
      try {
        localStorage.removeItem(key)
        sessionStorage.removeItem(key)
      } catch (e) {
        console.log('Storage clear error:', e)
      }
    })

    window.location.href = '/login'
  }
}
