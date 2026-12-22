"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { CloudCheck, CloudOff, CloudUpload, FileText, Search, Trash2 } from "lucide-react"
import { toast } from "sonner"

import { invoiceTotals } from "@/lib/calc"
import type { Invoice } from "@/lib/types"
import type { BackupStatus } from "@/lib/use-invoice-backup"
import { formatCurrency } from "@/lib/currency"
import { useI18n } from "@/components/i18n-provider"
import { useInvoiceStore } from "@/store/use-invoice-store"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"

const BACKUP_STATUS = {
  "signed-out": { icon: CloudOff, text: "backupSignedOut" },
  syncing: { icon: CloudUpload, text: "backupSyncing" },
  done: { icon: CloudCheck, text: "backupDone" },
  failed: { icon: CloudOff, text: "backupFailed" },
} as const

function BackupStatusLine({ status }: { status: BackupStatus }) {
  const { t } = useI18n()
  const { icon: Icon, text } = BACKUP_STATUS[status]
  return (
    <p role="status" className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <Icon className="size-4 shrink-0" />
      <span>
        {t(text)}{" "}
        {status === "signed-out" && (
          <Link href="/login" className="font-medium underline underline-offset-4">
            {t("backupSignInAction")}
          </Link>
        )}
      </span>
    </p>
  )
}

export function InvoiceHistory({
  backupStatus,
  onLoad,
}: {
  backupStatus: BackupStatus
  onLoad?: () => void
}) {
  const { t, locale } = useI18n()
  const savedInvoices = useInvoiceStore((s) => s.savedInvoices)
  const loadInvoice = useInvoiceStore((s) => s.loadInvoice)
  const deleteInvoice = useInvoiceStore((s) => s.deleteInvoice)
  const [query, setQuery] = useState("")
  const [deleteOpen, setDeleteOpen] = useState(false)
  // Stays set while the dialog closes, so its text doesn't blank out.
  const [toDelete, setToDelete] = useState<Invoice | null>(null)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return savedInvoices
    return savedInvoices.filter((inv) =>
      [inv.invoiceNumber, inv.guestName, inv.roomNumber]
        .join(" ")
        .toLowerCase()
        .includes(q),
    )
  }, [savedInvoices, query])

  if (savedInvoices.length === 0) {
    return (
      <div className="flex flex-col gap-3">
        <BackupStatusLine status={backupStatus} />
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FileText />
            </EmptyMedia>
            <EmptyTitle>{t("noHistory")}</EmptyTitle>
            <EmptyDescription>{t("noHistoryDesc")}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button className="min-h-11 w-full" onClick={onLoad}>
              {t("generateInvoiceAction")}
            </Button>
          </EmptyContent>
        </Empty>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <BackupStatusLine status={backupStatus} />
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("searchHistory")}
          className="pl-8"
          aria-label={t("searchHistory")}
        />
      </div>

      <div className="flex flex-col gap-2">
        {filtered.map((inv) => {
          const { total } = invoiceTotals(inv)
          return (
            <div
              key={inv.id}
              className="flex flex-col gap-3 rounded-lg border border-border p-4 transition-transform active:scale-[0.99] sm:flex-row sm:items-center"
            >
              <div className="flex min-w-0 flex-1 flex-col">
                <div className="flex items-center gap-2">
                  <Badge variant="secondary" className="tabular-nums">
                    {inv.invoiceNumber}
                  </Badge>
                  <span className="truncate font-medium">
                    {inv.guestName || "—"}
                  </span>
                </div>
                <span className="truncate text-xs text-muted-foreground">
                  {inv.roomNumber ? `${t("roomLabel")} ${inv.roomNumber} · ` : ""}
                  {formatCurrency(total, inv.currency, locale)}
                </span>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-11 flex-1 sm:flex-none"
                  onClick={() => {
                    loadInvoice(inv.id)
                    onLoad?.()
                    toast.success(`${inv.invoiceNumber} ${t("loadInvoice").toLowerCase()}`)
                  }}
                >
                  {t("loadInvoice")}
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="min-h-11 min-w-11"
                  aria-label={`${t("deleteInvoiceAction")} ${inv.invoiceNumber}`}
                  onClick={() => {
                    setToDelete(inv)
                    setDeleteOpen(true)
                  }}
                >
                  <Trash2 className="text-destructive" />
                </Button>
              </div>
            </div>
          )
        })}
        {filtered.length === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {t("noHistory")}
          </p>
        )}
      </div>

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteInvoiceTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {toDelete &&
                [toDelete.invoiceNumber, toDelete.guestName, toDelete.roomNumber && `${t("roomLabel")} ${toDelete.roomNumber}`]
                  .filter(Boolean)
                  .join(" · ")}
              <br />
              {t("deleteInvoiceDesc")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (toDelete) deleteInvoice(toDelete.id)
                setDeleteOpen(false)
              }}
            >
              {t("deleteInvoiceAction")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
