import { prisma } from "@/lib/prisma"
import { USD_TO_KHR_RATE, invoiceTotals } from "@/lib/calc"
import {
  invoiceChangeSchema,
  type BackupCursor,
  type BackupPage,
  type InvoiceChange,
} from "@/lib/invoice-backup"
import { invoiceReadingId } from "@/lib/meter"
import { invoiceSchema, type Invoice } from "@/lib/types"

const PAGE_SIZE = 200

// Stores what it can and returns the ids it stored, so that one unreadable
// invoice doesn't keep the rest from being backed up.
export async function storeInvoiceChanges(userId: string, input: unknown[]): Promise<string[]> {
  const changes = input.flatMap((item) => {
    const parsed = invoiceChangeSchema.safeParse(item)
    return parsed.success ? [parsed.data as InvoiceChange] : []
  })
  if (changes.length === 0) return []

  const existing = await prisma.savedInvoice.findMany({
    where: { userId, id: { in: changes.map((c) => c.id) } },
    select: { id: true, changedAt: true },
  })
  const storedChange = new Map(existing.map((row) => [row.id, row.changedAt.getTime()]))
  // An equal time is a retry, which has to run again: the first attempt may
  // have stopped before the room was updated.
  const newer = changes.filter((c) => Date.parse(c.changedAt) >= (storedChange.get(c.id) ?? 0))

  const storedAt = new Date()
  await prisma.$transaction([
    prisma.savedInvoice.createMany({
      data: newer.flatMap(({ id, changedAt, invoice }) =>
        invoice && !storedChange.has(id)
          ? [{ userId, id, data: JSON.stringify(invoice), changedAt: new Date(changedAt), storedAt }]
          : [],
      ),
    }),
    ...newer
      .filter(({ id }) => storedChange.has(id))
      .map(({ id, changedAt, invoice }) =>
        prisma.savedInvoice.update({
          where: { userId_id: { userId, id } },
          data: {
            // A deleted invoice keeps its contents, in case it was a mistake.
            ...(invoice && { data: JSON.stringify(invoice) }),
            changedAt: new Date(changedAt),
            deletedAt: invoice ? null : new Date(changedAt),
            storedAt,
          },
        }),
      ),
  ])

  for (const { invoice } of newer) {
    if (invoice?.source) await updateRoomFromInvoice(userId, invoice)
  }
  return changes.map((c) => c.id)
}

// An invoice made from a room is first recorded with the rent alone. Once it
// is saved, bring that record up to the final total and keep the meter values
// typed on it, so next month's invoice starts from them.
async function updateRoomFromInvoice(userId: string, input: Invoice): Promise<void> {
  const parsed = invoiceSchema.safeParse(input)
  if (!parsed.success || !parsed.data.source) return
  const invoice = parsed.data
  const { invoiceRecordId, roomId } = parsed.data.source

  const { total } = invoiceTotals(invoice)
  const amountDue =
    invoice.currency === "KHR" ? Math.round((total / USD_TO_KHR_RATE) * 100) / 100 : total
  if (amountDue > 0) {
    await prisma.invoice.updateMany({
      // Never change what someone has already paid.
      where: { id: invoiceRecordId, roomId, userId, status: "UNPAID" },
      data: { amountDue },
    })
  }

  const metered = invoice.lineItems.filter((i) => i.recentMeter !== undefined)
  // No usage billed means nobody typed this month's meter values.
  if (metered.every((i) => i.quantity === 0)) return
  const water = metered.find((i) => i.unit === "m³")?.recentMeter
  const electric = metered.find((i) => i.unit === "kW")?.recentMeter

  const room = await prisma.room.findFirst({
    where: { id: roomId, userId },
    select: { meterReadings: { orderBy: { readingDate: "desc" }, take: 1 } },
  })
  if (!room) return
  const [latest] = room.meterReadings
  const latestWater = latest?.waterMeterValue.toNumber() ?? 0
  const latestElectric = latest?.electricMeterValue.toNumber() ?? 0
  const waterMeterValue = water ?? latestWater
  const electricMeterValue = electric ?? latestElectric

  const id = invoiceReadingId(userId, invoice.id)
  const { count } = await prisma.meterReading.updateMany({
    where: { id, roomId },
    data: { waterMeterValue, electricMeterValue },
  })
  if (count > 0) return

  // Meters only go up, so this is an old invoice being saved again.
  if (waterMeterValue < latestWater || electricMeterValue < latestElectric) return
  await prisma.meterReading.create({
    data: {
      id,
      roomId,
      waterMeterValue,
      electricMeterValue,
      // Always the newest, even if the device's clock is behind.
      readingDate: new Date(
        Math.max(Date.parse(invoice.createdAt), (latest?.readingDate.getTime() ?? 0) + 1),
      ),
      notes: invoice.invoiceNumber,
    },
  })
}

export async function readInvoiceChanges(
  userId: string,
  cursor: BackupCursor | null,
): Promise<BackupPage> {
  const since = cursor && new Date(cursor.storedAt)
  const rows = await prisma.savedInvoice.findMany({
    where: {
      userId,
      ...(since && {
        OR: [{ storedAt: { gt: since } }, { storedAt: since, id: { gt: cursor.id } }],
      }),
    },
    orderBy: [{ storedAt: "asc" }, { id: "asc" }],
    take: PAGE_SIZE,
  })
  const last = rows.at(-1)
  return {
    changes: rows.map((row) => ({
      id: row.id,
      changedAt: row.changedAt.toISOString(),
      invoice: row.deletedAt ? null : (JSON.parse(row.data) as Invoice),
    })),
    cursor: last ? { storedAt: last.storedAt.toISOString(), id: last.id } : cursor,
    hasMore: rows.length === PAGE_SIZE,
  }
}
