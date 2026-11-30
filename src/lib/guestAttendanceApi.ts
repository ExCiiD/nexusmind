/**
 * Lot 12 (contract docs/contracts/tryouts-guests-everywhere.md § 8.5): the guest attendance calls. They ship only once
 * the two attendance migrations are applied, so every screen feature-detects them and hides its guest part until then.
 */
export interface GuestAttendanceApi {
  /** Replaces an event's guests (any event; for a Scrim / Officiel, after calendarSaveMatchEvent). */
  calendarSetEventGuests?: (eventId: string, guestIds: string[]) => Promise<number>
  /** A guest's presence at a team session; null clears it. Read back under `guest:<id>` in the attendance record. */
  teamSessionSetGuestAttendance?: (sessionId: string, guestId: string, present: boolean | null) => Promise<unknown>
}

export const guestAttendanceApi = (): GuestAttendanceApi => (typeof window === 'undefined' ? {} : (window.api as unknown as GuestAttendanceApi))
export const canSetEventGuests = (): boolean => typeof guestAttendanceApi().calendarSetEventGuests === 'function'
export const canSetSessionGuests = (): boolean => typeof guestAttendanceApi().teamSessionSetGuestAttendance === 'function'
