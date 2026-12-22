export type MeterValues = { water: number; electric: number }

type Reading = {
  id: string
  readingDate: Date
  waterMeterValue: number
  electricMeterValue: number
}

// Readings saved from an invoice are recognised by their id. There is one per
// invoice, so correcting the invoice corrects its reading.
const INVOICE_READING_PREFIX = "invoice:"

export function invoiceReadingId(userId: string, invoiceId: string): string {
  return `${INVOICE_READING_PREFIX}${userId}:${invoiceId}`
}

// Readings taken this close together belong to the same bill: the number
// written down on the 31st and the invoice made on the 1st, for example.
const SAME_BILL_DAYS = 14
const DAY_MS = 24 * 60 * 60 * 1000

function values(reading: Reading | undefined): MeterValues {
  return { water: reading?.waterMeterValue ?? 0, electric: reading?.electricMeterValue ?? 0 }
}

// Picks the two readings an invoice should bill between.
//
// If the newest reading was taken recently, it is this bill's reading, and the
// previous one is whatever was recorded before that. Otherwise nobody has read
// the meters for this bill yet: both start at the newest reading and the new
// numbers are typed on the invoice.
//
// Usage never reaches back past the reading the lease started with, so a new
// tenant isn't billed for the one before. Nor does it reach past the last
// reading an invoice was saved with, so nothing is billed twice.
export function readingsToBill(
  readings: Reading[],
  leaseStart: Date | null,
  now: Date = new Date(),
): { previous: MeterValues; recent: MeterValues } {
  let usable = [...readings].sort((a, b) => b.readingDate.getTime() - a.readingDate.getTime())
  if (leaseStart) {
    const endOfStartDay = leaseStart.getTime() + DAY_MS
    const baseline = usable.findIndex((r) => r.readingDate.getTime() < endOfStartDay)
    if (baseline >= 0) usable = usable.slice(0, baseline + 1)
  }

  const billed = usable.findIndex((r) => r.id.startsWith(INVOICE_READING_PREFIX))
  if (billed >= 0) usable = usable.slice(0, billed + 1)

  const [latest] = usable
  const window = SAME_BILL_DAYS * DAY_MS
  if (!latest || now.getTime() - latest.readingDate.getTime() > window) {
    return { previous: values(latest), recent: values(latest) }
  }
  const earlier =
    usable.find((r) => latest.readingDate.getTime() - r.readingDate.getTime() > window) ??
    usable[usable.length - 1]
  return { previous: values(earlier), recent: values(latest) }
}
