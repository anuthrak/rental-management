"use client"

import { useRef, useState, useTransition } from "react"
import { ImageUp, Trash2 } from "lucide-react"
import { toast } from "sonner"

import { removePaymentQr, savePaymentQr } from "@/app/actions/payment-qr"
import type { PaymentDetails } from "@/lib/db/payment-details"
import { parseKhqr } from "@/lib/khqr"
import { readQrFromImage } from "@/lib/read-qr-image"
import { useI18n } from "@/components/i18n-provider"
import { PaymentQrCode } from "@/components/payment-qr-code"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export function PaymentQrSection({ payment }: { payment: PaymentDetails | null }) {
  const { t } = useI18n()
  const fileRef = useRef<HTMLInputElement | null>(null)
  const [isPending, startTransition] = useTransition()
  const [code, setCode] = useState(payment && { qr: payment.qr, name: payment.name })
  const [accountKhr, setAccountKhr] = useState(payment?.accountKhr ?? "")
  const [accountUsd, setAccountUsd] = useState(payment?.accountUsd ?? "")

  function handleFile(file: File) {
    startTransition(async () => {
      const text = await readQrFromImage(file).catch(() => null)
      const result = text ? parseKhqr(text) : null
      if (result?.ok) setCode({ qr: result.payload, name: result.name })
      else if (!result) toast.error(t("paymentQrNotFound"))
      else toast.error(t(result.reason === "one-time" ? "paymentQrOneTime" : "paymentQrNotKhqr"))
    })
  }

  function handleSave() {
    if (!code) return
    startTransition(async () => {
      const result = await savePaymentQr({ qr: code.qr, accountKhr, accountUsd }).catch(() => null)
      if (result?.ok) toast.success(t("paymentQrSavedToast"))
      else toast.error(t("paymentQrSaveError"))
    })
  }

  function handleRemove() {
    startTransition(async () => {
      const result = await removePaymentQr().catch(() => null)
      if (!result?.ok) {
        toast.error(t("paymentQrSaveError"))
        return
      }
      setCode(null)
      setAccountKhr("")
      setAccountUsd("")
      toast.success(t("paymentQrRemovedToast"))
    })
  }

  return (
    <section className="flex flex-col gap-4">
      <h2 className="font-heading text-base font-medium">{t("paymentQrSectionTitle")}</h2>
      <div className="flex flex-col gap-4 rounded-lg border border-border p-4">
        <p className="text-sm text-muted-foreground">{t("paymentQrDesc")}</p>
        {code && (
          <>
            <div className="flex items-center gap-4">
              <div className="shrink-0 rounded-lg bg-white p-2.5">
                <PaymentQrCode payload={code.qr} className="size-32" />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">{t("paymentQrPaysTo")}</p>
                <p className="font-medium break-words">{code.name}</p>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="settings-account-khr">{t("paymentAccountKhrField")}</Label>
                <Input
                  id="settings-account-khr"
                  inputMode="numeric"
                  maxLength={30}
                  className="h-11 w-full"
                  value={accountKhr}
                  onChange={(e) => setAccountKhr(e.target.value.replace(/[^\d\s-]/g, ""))}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="settings-account-usd">{t("paymentAccountUsdField")}</Label>
                <Input
                  id="settings-account-usd"
                  inputMode="numeric"
                  maxLength={30}
                  className="h-11 w-full"
                  value={accountUsd}
                  onChange={(e) => setAccountUsd(e.target.value.replace(/[^\d\s-]/g, ""))}
                />
              </div>
            </div>
          </>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          aria-label={t("paymentQrChooseAction")}
          onChange={(e) => {
            const file = e.target.files?.[0]
            // Lets the same picture be chosen again after an error.
            e.target.value = ""
            if (file) handleFile(file)
          }}
        />
        <div className="flex flex-wrap gap-2">
          {code && (
            <Button type="button" className="min-h-11" disabled={isPending} onClick={handleSave}>
              {t("paymentQrSaveAction")}
            </Button>
          )}
          <Button
            type="button"
            variant={code ? "outline" : "default"}
            className="min-h-11"
            disabled={isPending}
            onClick={() => fileRef.current?.click()}
          >
            <ImageUp data-icon="inline-start" />
            {t(code ? "paymentQrReplaceAction" : "paymentQrChooseAction")}
          </Button>
          {code && (
            <Button
              type="button"
              variant="ghost"
              className="min-h-11"
              disabled={isPending}
              onClick={handleRemove}
            >
              <Trash2 data-icon="inline-start" />
              {t("paymentQrRemoveAction")}
            </Button>
          )}
        </div>
      </div>
    </section>
  )
}
