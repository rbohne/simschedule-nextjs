import { createAdminSupabaseClient } from '@/lib/supabase-server'
import { NextResponse } from 'next/server'
import type { Simulator } from '@/types/database'

// Public GET endpoint for display monitors - uses admin client to bypass RLS
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const simulator = searchParams.get('simulator') as Simulator
  const date = searchParams.get('date')

  if (!simulator || !date) {
    return NextResponse.json({ error: 'Missing parameters' }, { status: 400 })
  }

  // Use admin client to bypass RLS for public display
  const supabase = createAdminSupabaseClient()

  // The date parameter is in Alberta time (e.g., 2026-11-21T06:00:00.000Z represents local midnight)
  // We need to convert local day boundaries to UTC for the database query
  // Alberta is on permanent UTC-6, so local midnight = 6:00 UTC same day
  // and 11:59:59 PM local = 5:59:59 UTC next day
  const startOfDay = new Date(date)
  startOfDay.setHours(0, 0, 0, 0)
  // Add 6 hours to get UTC time for local midnight
  const startOfDayUTC = new Date(startOfDay.getTime() + (6 * 3600000))

  const endOfDay = new Date(date)
  endOfDay.setHours(23, 59, 59, 999)
  // Add 6 hours to get UTC time for local end of day
  const endOfDayUTC = new Date(endOfDay.getTime() + (6 * 3600000))

  console.log('[Display API] Querying with UTC times:', {
    startOfDayUTC: startOfDayUTC.toISOString(),
    endOfDayUTC: endOfDayUTC.toISOString(),
  })

  const { data: bookings, error } = await supabase
    .from('bookings')
    .select('*')
    .eq('simulator', simulator)
    .gte('start_time', startOfDayUTC.toISOString())
    .lte('start_time', endOfDayUTC.toISOString())
    .order('start_time', { ascending: true })

  if (error) {
    console.error('[Display API] Error fetching bookings:', error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  console.log(`[Display API] Found ${bookings?.length || 0} bookings for ${simulator} on ${date}`)

  // Fetch profiles for the bookings
  if (bookings && bookings.length > 0) {
    const userIds = [...new Set(bookings.map((b: any) => b.user_id))]
    const { data: profiles } = await supabase
      .from('profiles')
      .select('*')
      .in('id', userIds)

    console.log(`[Display API] Fetched ${profiles?.length || 0} profiles for bookings`)

    // Fetch guest fee transactions for these bookings
    const bookingIds = bookings.map((b: any) => b.id)
    const { data: transactions } = await supabase
      .from('user_transactions')
      .select('*')
      .in('booking_id', bookingIds)
      .eq('type', 'guest_fee')

    console.log(`[Display API] Fetched ${transactions?.length || 0} guest fee transactions`)

    // Group transactions by booking_id
    const transactionsByBooking: { [key: number]: any[] } = {}
    transactions?.forEach((trans) => {
      if (trans.booking_id) {
        if (!transactionsByBooking[trans.booking_id]) {
          transactionsByBooking[trans.booking_id] = []
        }
        transactionsByBooking[trans.booking_id].push(trans)
      }
    })

    // Attach profiles and guest transactions to bookings
    const bookingsWithProfiles = bookings.map((booking: any) => ({
      ...booking,
      profile: profiles?.find((p) => p.id === booking.user_id),
      guest_transactions: transactionsByBooking[booking.id] || [],
    }))

    return NextResponse.json(bookingsWithProfiles)
  }

  return NextResponse.json(bookings || [])
}
