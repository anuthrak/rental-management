import { z } from "zod"

import type { Invoice } from "@/lib/types"

export const BACKUP_BATCH_SIZE = 50
const MAX_INVOICE_LENGTH = 100_000

// One saved or deleted invoice (null = deleted). When two devices changed the
// same one, the later changedAt wins.
export type InvoiceChange = {
  id: string
  changedAt: string
  invoice: Invoice | null
}

// Where the last download stopped, so the next one only fetches what's new.
export type BackupCursor = { storedAt: string; id: string }

export type BackupPage = {
  changes: InvoiceChange[]
  cursor: BackupCursor | null
  hasMore: boolean
}

export type BackupState = {
  accountId: string | null
  // Saved or deleted here but not backed up yet: invoice id to changedAt.
  pending: Record<string, string>
  cursor: BackupCursor | null
}

export const EMPTY_BACKUP: BackupState = { accountId: null, pending: {}, cursor: null }

const dateTime = z.string().refine((value) => !Number.isNaN(Date.parse(value)))

export const backupCursorSchema = z.object({ storedAt: dateTime, id: z.string() })

// Deliberately looser than invoiceSchema. Invoices saved by older versions of
// the app lack newer fields, and those need backing up too.
export const invoiceChangeSchema = z
  .object({
    id: z.string().min(1).max(100),
    changedAt: dateTime,
    invoice: z
      .looseObject({ id: z.string(), createdAt: dateTime, lineItems: z.array(z.looseObject({})) })
      .nullable(),
  })
  .refine(({ id, invoice }) => !invoice || invoice.id === id)
  .refine(({ invoice }) => JSON.stringify(invoice).length <= MAX_INVOICE_LENGTH)

// Adds downloaded changes to the invoices on this device. A change made here
// that is still waiting to upload wins unless the downloaded one is later.
export function mergeInvoiceChanges(
  saved: Invoice[],
  pending: Record<string, string>,
  changes: InvoiceChange[],
): { saved: Invoice[]; pending: Record<string, string>; added: Invoice[] } {
  const byId = new Map(saved.map((invoice) => [invoice.id, invoice]))
  const nextPending = { ...pending }
  const added: Invoice[] = []

  for (const { id, changedAt, invoice } of changes) {
    const local = nextPending[id] ?? byId.get(id)?.createdAt
    if (local && Date.parse(local) > Date.parse(changedAt)) continue
    delete nextPending[id]
    if (!invoice) {
      byId.delete(id)
      continue
    }
    if (!byId.has(id)) added.push(invoice)
    byId.set(id, invoice)
  }

  const merged = [...byId.values()]
  if (added.length > 0) merged.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
  return { saved: merged, pending: nextPending, added }
}
