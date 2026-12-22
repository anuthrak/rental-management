import { NextResponse } from "next/server"
import { z } from "zod"

import { getSession, renewSession } from "@/lib/auth/session"
import { readInvoiceChanges, storeInvoiceChanges } from "@/lib/db/invoice-backup"
import { BACKUP_BATCH_SIZE, backupCursorSchema } from "@/lib/invoice-backup"

const requestSchema = z.object({
  accountId: z.string(),
  changes: z.array(z.unknown()).max(BACKUP_BATCH_SIZE),
  cursor: backupCursorSchema.nullable(),
})

// Stores the invoices a device sends, then returns the ones it hasn't seen.
// A route rather than a Server Action, because action ids change with every
// deploy and this has to keep working in a tab that stays open for weeks.
export async function POST(request: Request) {
  const session = await getSession()
  if (!session) return NextResponse.json({ error: "Not signed in" }, { status: 401 })

  const parsed = requestSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 })
  const { accountId, changes, cursor } = parsed.data
  // Another account signed in since this page was opened.
  if (accountId !== session.userId) {
    return NextResponse.json({ error: "Different account" }, { status: 409 })
  }

  try {
    const stored = await storeInvoiceChanges(session.userId, changes)
    const page = await readInvoiceChanges(session.userId, cursor)
    await renewSession(session)
    return NextResponse.json({ stored, ...page })
  } catch (err) {
    console.error("[invoice-backup] failed:", err)
    return NextResponse.json({ error: "Backup failed" }, { status: 500 })
  }
}
