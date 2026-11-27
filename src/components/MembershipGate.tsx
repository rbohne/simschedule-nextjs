'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { usePathname } from 'next/navigation'
import { getStoredSession, supabaseUrl, supabaseAnonKey } from '@/lib/supabase'
import { logout } from '@/lib/logout'

const RENEWAL_EMAIL = 'golfthecave@gmail.com'
const RENEWAL_FEE = '$420'

// Pages that must stay reachable regardless of membership status
const UNGATED_PATHS = ['/login', '/display']

/** expiredOn is null when the membership is active (or the user is an admin). */
type CheckResult = { userId: string; expiredOn: Date | null }

/** A non-admin member is expired once their active_until date has passed. */
function isExpired(profile: { role?: string; active_until?: string | null } | undefined) {
  if (!profile || profile.role === 'admin' || !profile.active_until) return false
  return new Date(profile.active_until) <= new Date()
}

function formatDateWithOrdinal(date: Date) {
  const day = date.getDate()
  const month = date.toLocaleDateString('en-US', { month: 'long' })
  const year = date.getFullYear()
  const s = ['th', 'st', 'nd', 'rd']
  const v = day % 100
  return `${month} ${day}${s[(v - 20) % 10] || s[v] || s[0]}, ${year}`
}

/**
 * Wraps the whole app. When a logged-in, non-admin member's membership has
 * expired, the navbar and every page are replaced with a single renewal screen.
 */
function subscribeToStorage(onChange: () => void) {
  window.addEventListener('storage', onChange)
  return () => window.removeEventListener('storage', onChange)
}

function getStoredUserId(): string | null {
  return getStoredSession()?.user?.id ?? null
}

/**
 * Wraps the whole app. When a logged-in, non-admin member's membership has
 * expired, the navbar and every page are replaced with a single renewal screen.
 */
export default function MembershipGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const userId = useSyncExternalStore(subscribeToStorage, getStoredUserId, () => null)
  const [checked, setChecked] = useState<CheckResult | null>(null)

  // Re-check on login/logout and on every navigation, so a renewal (or an
  // expiry) takes effect without a hard refresh.
  useEffect(() => {
    if (!userId) return
    let cancelled = false
    const stored = getStoredSession()

    fetch(
      `${supabaseUrl}/rest/v1/profiles?select=role,active_until&id=eq.${userId}`,
      { headers: { Authorization: `Bearer ${stored?.access_token}`, apikey: supabaseAnonKey } }
    )
      .then(res => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then(profiles => {
        if (cancelled) return
        const profile = profiles?.[0]
        setChecked({
          userId,
          expiredOn: isExpired(profile) ? new Date(profile.active_until) : null,
        })
      })
      // On an error, keep the last known status. The booking API enforces
      // expiry on the server regardless.
      .catch(() => {})

    return () => { cancelled = true }
  }, [userId, pathname])

  const expiredOn = checked && checked.userId === userId ? checked.expiredOn : null

  if (!userId || !expiredOn || UNGATED_PATHS.includes(pathname)) {
    return <>{children}</>
  }

  return (
    <div className="min-h-screen bg-black text-gray-100 flex items-center justify-center px-4 py-12 relative">
      <div
        className="absolute inset-0 opacity-20"
        style={{
          backgroundImage: 'url(/images/golf-simulator-bg.jpg)',
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      />
      <div className="relative z-10 max-w-xl w-full bg-gray-900/90 border border-gray-700 rounded-xl shadow-2xl p-8 sm:p-10 text-center">
        <img
          src="/images/TheCave_Nav_LOGO_Small.png"
          alt="The Cave Golf"
          className="h-20 w-auto mx-auto mb-6"
        />
        <h1 className="text-3xl font-bold mb-3">Your Membership Has Expired</h1>
        <p className="text-gray-400 mb-6">
            Your membership expired on{' '}
            <span className="font-semibold text-gray-200">{formatDateWithOrdinal(expiredOn)}</span>.
          </p>
        <p className="text-lg text-gray-300 leading-relaxed mb-6">
          Thanks for being part of The Cave! If you&apos;d like to keep using the Cave golf
          simulators, we&apos;d love to have you back. To renew, simply e-transfer your
          membership fee to:
        </p>
        <div className="bg-green-900/40 border border-green-700 rounded-lg p-5 mb-6">
          <p className="text-xl sm:text-2xl font-bold text-green-200 break-all">{RENEWAL_EMAIL}</p>
          <p className="text-3xl font-bold text-gray-100 mt-2">{RENEWAL_FEE}</p>
          <p className="text-sm text-gray-400">(includes GST)</p>
        </div>
        <p className="text-gray-400 mb-8">
          Once your payment is received, your membership will be reactivated and you&apos;ll
          have full access to booking again.
        </p>
        <button
          onClick={() => logout()}
          className="bg-gray-700 hover:bg-gray-600 text-gray-100 font-semibold px-6 py-2 rounded-lg transition-colors"
        >
          Log Out
        </button>
      </div>
    </div>
  )
}
