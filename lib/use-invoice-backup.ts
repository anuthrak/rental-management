"use client"

import { useEffect, useState } from "react"

import type { BackupPage } from "@/lib/invoice-backup"
import { useInvoiceStore } from "@/store/use-invoice-store"

export type BackupStatus = "signed-out" | "syncing" | "done" | "failed"

const RETRY_MS = 60_000
// The server can finish storing an invoice slightly out of order, so each
// sync looks back a little. Receiving one twice is harmless.
const OVERLAP_MS = 60_000

async function syncOnce(accountId: string): Promise<void> {
  const store = useInvoiceStore.getState
  const start = store().backup.cursor
  let cursor = start && {
    storedAt: new Date(Date.parse(start.storedAt) - OVERLAP_MS).toISOString(),
    id: "",
  }

  for (;;) {
    const changes = store().changesToBackUp()
    const response = await fetch("/api/invoice-backup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accountId, changes, cursor }),
    })
    if (!response.ok) throw new Error(`Backup returned ${response.status}`)
    const page = (await response.json()) as BackupPage & { stored: string[] }
    // The page may have switched to another account in the meantime.
    if (store().backup.accountId !== accountId) return

    const stored = changes.filter((c) => page.stored.includes(c.id))
    store().finishBackup(stored, page.changes, page.cursor)
    cursor = page.cursor
    if (changes.length > 0 && stored.length === 0) throw new Error("Backup stored nothing")
    if (!page.hasMore && store().changesToBackUp().length === 0) return
  }
}

// Keeps the saved invoices on this device and in the account the same. The
// device's copy stays the one the app uses, so everything still works offline.
export function useInvoiceBackup(accountId: string | null): BackupStatus {
  const hasHydrated = useInvoiceStore((s) => s.hasHydrated)
  const [status, setStatus] = useState<BackupStatus>(accountId ? "syncing" : "signed-out")

  useEffect(() => {
    if (!hasHydrated || !accountId) return
    useInvoiceStore.getState().openBackup(accountId)

    let running = false
    let stopped = false
    let retry: ReturnType<typeof setTimeout> | undefined

    async function sync() {
      if (running || stopped) return
      running = true
      clearTimeout(retry)
      setStatus("syncing")
      let ok = true
      try {
        await syncOnce(accountId!)
      } catch {
        ok = false
      }
      running = false
      if (stopped) return
      setStatus(ok ? "done" : "failed")
      if (!ok) retry = setTimeout(sync, RETRY_MS)
      // Something was saved just as the last request finished.
      else if (Object.keys(useInvoiceStore.getState().backup.pending).length > 0) void sync()
    }

    const onVisible = () => {
      if (document.visibilityState === "visible") void sync()
    }
    const unsubscribe = useInvoiceStore.subscribe((state, previous) => {
      const { pending } = state.backup
      if (pending !== previous.backup.pending && Object.keys(pending).length > 0) void sync()
    })
    window.addEventListener("online", sync)
    document.addEventListener("visibilitychange", onVisible)
    void sync()

    return () => {
      stopped = true
      clearTimeout(retry)
      unsubscribe()
      window.removeEventListener("online", sync)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [hasHydrated, accountId])

  return status
}
