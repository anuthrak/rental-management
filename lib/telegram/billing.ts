import type { Currency } from "@/lib/types"

// One receipt, as the bot needs it.
export type Bill = {
  id: string
  guestName: string
  roomNumber: string
  total: number
  currency: Currency
  isPaid: boolean
}

// Cambodia is UTC+7 all year. The server runs in UTC, where the 1st of the
// month starts seven hours late.
export function cambodiaDate(now: Date = new Date()): string {
  return new Date(now.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

export function shiftMonth(month: string, by: number): string {
  const [year, index] = month.split("-").map(Number)
  return new Date(Date.UTC(year, index - 1 + by, 1)).toISOString().slice(0, 7)
}

function tenantKey(bill: Bill): string {
  return (bill.roomNumber.trim() || bill.guestName.trim()).toLowerCase()
}

// Tenants are not set up in the app, so last month's receipts stand in for the
// list of people to bill: anyone who got one then and hasn't yet this month.
export function billsToMake(lastMonth: Bill[], thisMonth: Bill[]): Bill[] {
  const done = new Set(thisMonth.map(tenantKey))
  const waiting = new Map<string, Bill>()
  for (const bill of lastMonth) {
    if (!done.has(tenantKey(bill))) waiting.set(tenantKey(bill), bill)
  }
  return [...waiting.values()].sort(byRoom)
}

export function byRoom(a: Bill, b: Bill): number {
  return a.roomNumber.localeCompare(b.roomNumber, "en", { numeric: true })
}

const LAST_CATCH_UP_DAY = 2

// Due on the chosen day, or up to two days later if a run was missed.
export function isReminderDue(
  link: { reminderDay: number; remindedMonth: string | null },
  today: string,
): boolean {
  if (link.reminderDay === 0 || link.remindedMonth === today.slice(0, 7)) return false
  const daysLate = Number(today.slice(8)) - link.reminderDay
  return daysLate >= 0 && daysLate <= LAST_CATCH_UP_DAY
}
