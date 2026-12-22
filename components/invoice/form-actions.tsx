"use client"

import { useState } from "react"
import { flushSync } from "react-dom"
import { Download, FilePlus2, FileText, Save, Share2 } from "lucide-react"
import { toast } from "sonner"

import { useI18n } from "@/components/i18n-provider"
import { isDraftSaved, useInvoiceStore } from "@/store/use-invoice-store"
import { useSimpleModeStore } from "@/store/use-simple-mode-store"
import { exportAsImage, exportAsPdf, shareInvoice } from "@/lib/export"
import { AdvancedSection } from "@/components/simple-mode/advanced-section"
import { Button } from "@/components/ui/button"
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

function fileNameFor(invoiceNumber: string): string {
  return `invoice-${invoiceNumber.replace(/[^a-z0-9]/gi, "")}`
}

export function FormActions({
  previewRef,
}: {
  previewRef: React.RefObject<HTMLDivElement | null>
}) {
  const { t } = useI18n()
  const simpleMode = useSimpleModeStore((s) => s.simpleMode)
  const validateDraft = useInvoiceStore((s) => s.validateDraft)
  const saveInvoice = useInvoiceStore((s) => s.saveInvoice)
  const resetDraft = useInvoiceStore((s) => s.resetDraft)
  const invoiceNumber = useInvoiceStore((s) => s.draft.invoiceNumber)

  const [newOpen, setNewOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  const fileName = fileNameFor(invoiceNumber)

  // Returns the saved invoice, or null when a field still needs fixing.
  function validateAndSave() {
    if (!validateDraft()) {
      toast.error(t("fixFieldsError"))
      return null
    }
    const { draft, savedInvoices } = useInvoiceStore.getState()
    const wasSavedBefore = savedInvoices.some((i) => i.id === draft.id)
    // saveInvoice can give the invoice a new number, and the preview has to
    // show it before it is turned into an image.
    const saved = flushSync(() => saveInvoice())
    const keptEarlier = wasSavedBefore && saved.id !== draft.id
    toast.success(keptEarlier ? t("savedAsNewToast") : t("savedToast"), {
      description: saved.invoiceNumber,
    })
    return saved
  }

  function startNewInvoice() {
    resetDraft()
    setNewOpen(false)
    toast.success(t("newInvoiceToast"))
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  function handleNew() {
    const { draft, savedInvoices } = useInvoiceStore.getState()
    if (isDraftSaved(draft, savedInvoices)) startNewInvoice()
    else setNewOpen(true)
  }

  async function runExport(fn: () => Promise<unknown>) {
    if (!previewRef.current) return
    setBusy(true)
    try {
      await fn()
    } catch (err) {
      console.log("[v0] export error:", err)
      toast.error(t("exportError"))
    } finally {
      setBusy(false)
    }
  }

  function handleShare() {
    const saved = validateAndSave()
    if (!saved) return
    runExport(async () => {
      const result = await shareInvoice(previewRef.current!, fileNameFor(saved.invoiceNumber))
      if (result === "downloaded") toast.info(t("shareUnsupported"))
    })
  }

  const newInvoiceButton = (
    <>
      <Button variant="outline" className="min-h-11" onClick={handleNew}>
        <FilePlus2 data-icon="inline-start" />
        {t("newInvoiceAction")}
      </Button>
      <AlertDialog open={newOpen} onOpenChange={setNewOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("newInvoiceTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("newInvoiceDesc")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={startNewInvoice}>
              {t("confirmNewInvoice")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )

  const advancedActions = (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Button onClick={validateAndSave} className="min-h-11 flex-1 sm:flex-none">
          <Save data-icon="inline-start" />
          {t("save")}
        </Button>
        {!simpleMode && newInvoiceButton}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          size="sm"
          className="min-h-11"
          disabled={busy}
          onClick={() =>
            runExport(() => exportAsImage(previewRef.current!, fileName))
          }
        >
          <Download data-icon="inline-start" />
          {t("exportImage")}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          className="min-h-11"
          disabled={busy}
          onClick={() =>
            runExport(() => exportAsPdf(previewRef.current!, fileName))
          }
        >
          <FileText data-icon="inline-start" />
          {t("exportPdf")}
        </Button>
        {!simpleMode && (
          <Button
            variant="secondary"
            size="sm"
            className="min-h-11"
            disabled={busy}
            onClick={handleShare}
          >
            <Share2 data-icon="inline-start" />
            {t("share")}
          </Button>
        )}
      </div>
    </div>
  )

  if (simpleMode) {
    return (
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3">
        <Button onClick={handleShare} disabled={busy} className="min-h-11">
          <Share2 data-icon="inline-start" />
          {t("shareInvoiceAction")}
        </Button>
        {newInvoiceButton}
        <AdvancedSection>{advancedActions}</AdvancedSection>
      </div>
    )
  }

  return <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3">{advancedActions}</div>
}
