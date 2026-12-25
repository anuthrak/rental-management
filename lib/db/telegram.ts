import { createHash, randomBytes } from "node:crypto"

import { prisma } from "@/lib/prisma"
import { computeTotals } from "@/lib/calc"
import { cambodiaDate, type Bill } from "@/lib/telegram/billing"
import type { Invoice, Language } from "@/lib/types"

const LINK_CODE_MINUTES = 15

const withName = { user: { select: { name: true } } } as const

function hash(code: string): string {
  return createHash("sha256").update(code).digest("hex")
}

// null when the bot's tables aren't there yet, as on a preview build.
export async function getTelegramStatus(userId: string): Promise<{ isConnected: boolean } | null> {
  try {
    const link = await prisma.telegramLink.findUnique({ where: { userId } })
    return { isConnected: Boolean(link?.chatId) }
  } catch {
    return null
  }
}

// The code goes into the link that opens Telegram. Whoever presses Start with
// it gets this account's receipts, so it works once and only for a short time.
export async function createLinkCode(userId: string, language: Language): Promise<string> {
  const code = randomBytes(24).toString("base64url")
  const fields = {
    language,
    linkCodeHash: hash(code),
    linkCodeExpiresAt: new Date(Date.now() + LINK_CODE_MINUTES * 60 * 1000),
  }
  await prisma.telegramLink.upsert({
    where: { userId },
    create: { userId, ...fields },
    update: fields,
  })
  return code
}

export async function redeemLinkCode(code: string, chatId: string) {
  return prisma.$transaction(async (tx) => {
    const link = await tx.telegramLink.findFirst({
      where: { linkCodeHash: hash(code), linkCodeExpiresAt: { gt: new Date() } },
    })
    if (!link) return null
    // One chat shows one account, so connecting again moves it.
    await tx.telegramLink.updateMany({ where: { chatId }, data: { chatId: null } })
    return tx.telegramLink.update({
      where: { userId: link.userId },
      data: {
        chatId,
        linkCodeHash: null,
        linkCodeExpiresAt: null,
        remindedMonth: remindedMonthFor(link.reminderDay),
      },
      include: withName,
    })
  })
}

export async function getLinkByChat(chatId: string) {
  return prisma.telegramLink.findUnique({ where: { chatId }, include: withName })
}

export async function removeTelegramLink(userId: string): Promise<void> {
  await prisma.telegramLink.deleteMany({ where: { userId } })
}

// A day that has already come counts as done, so choosing it doesn't set off a
// late reminder the next morning.
function remindedMonthFor(day: number): string | null {
  const today = cambodiaDate()
  return Number(today.slice(8)) >= day ? today.slice(0, 7) : null
}

export async function setReminderDay(userId: string, day: number): Promise<void> {
  await prisma.telegramLink.update({
    where: { userId },
    data: { reminderDay: day, remindedMonth: remindedMonthFor(day) },
  })
}

export async function getBills(userId: string, month: string): Promise<Bill[]> {
  const rows = await prisma.savedInvoice.findMany({
    // dateIn is inside the stored JSON; its month is the month being billed.
    where: { userId, deletedAt: null, data: { contains: `"dateIn":"${month}-` } },
  })
  const receipts = rows.map((row) => ({ row, invoice: JSON.parse(row.data) as Invoice }))
  // Receipts made from a room can also be marked paid in the app's tracker.
  const recordIds = receipts.flatMap(({ invoice }) => invoice.source?.invoiceRecordId ?? [])
  const paidRecords = new Set(
    recordIds.length === 0
      ? []
      : (
          await prisma.invoice.findMany({
            where: { userId, id: { in: recordIds }, status: "PAID" },
            select: { id: true },
          })
        ).map((record) => record.id),
  )
  return receipts.map(({ row, invoice }) => ({
    id: row.id,
    guestName: invoice.guestName ?? "",
    roomNumber: invoice.roomNumber ?? "",
    total: computeTotals(invoice.lineItems).total,
    currency: invoice.currency,
    isPaid: Boolean(row.paidAt) || paidRecords.has(invoice.source?.invoiceRecordId ?? ""),
  }))
}

export async function setBillPaid(userId: string, id: string, isPaid: boolean): Promise<void> {
  const row = await prisma.savedInvoice.findUnique({ where: { userId_id: { userId, id } } })
  if (!row) return
  const { source } = JSON.parse(row.data) as Invoice
  await prisma.$transaction([
    prisma.savedInvoice.update({
      where: { userId_id: { userId, id } },
      data: { paidAt: isPaid ? new Date() : null },
    }),
    prisma.invoice.updateMany({
      where: { id: source?.invoiceRecordId ?? "", userId },
      data: { status: isPaid ? "PAID" : "UNPAID" },
    }),
  ])
}

export async function getConnectedLinks() {
  return prisma.telegramLink.findMany({
    where: { chatId: { not: null }, reminderDay: { gt: 0 } },
    include: withName,
  })
}

// Returns false if another run has already taken this month's reminder.
export async function claimReminder(userId: string, month: string): Promise<boolean> {
  const { count } = await prisma.telegramLink.updateMany({
    where: { userId, OR: [{ remindedMonth: null }, { remindedMonth: { not: month } }] },
    data: { remindedMonth: month },
  })
  return count > 0
}

export async function releaseReminder(userId: string): Promise<void> {
  await prisma.telegramLink.updateMany({ where: { userId }, data: { remindedMonth: null } })
}
