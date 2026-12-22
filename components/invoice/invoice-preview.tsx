"use client"

import { useLayoutEffect, useMemo, useRef, useState } from "react"

import type { PaymentDetails } from "@/lib/db/payment-details"
import type { Currency } from "@/lib/types"
import { computeTotals, USD_TO_KHR_RATE, usdToKhr, withAmounts } from "@/lib/calc"
import { formatCurrency, formatKHR, formatNumber } from "@/lib/currency"
import { formatDateDMY } from "@/lib/date"
import { splitNotes } from "@/lib/invoice-notes"
import { cn } from "@/lib/utils"
import { useI18n } from "@/components/i18n-provider"
import { PaymentQrCode } from "@/components/payment-qr-code"
import { useInvoiceStore } from "@/store/use-invoice-store"

// The receipt is always laid out at this width and only scaled to fit the
// page, so the shared picture is the same from a phone and from a computer.
const RECEIPT_WIDTH = 360

// The largest font size, up to `max`, that keeps the text within `width`. A
// digit in the heading font is about 0.6 of the font size wide.
function fitText(text: string, width: number, max: number): number {
  return Math.min(max, Math.floor(width / (text.length * 0.6)))
}

// The colors are fixed rather than the theme's, so a receipt made in dark mode
// looks the same and its QR code keeps the light background scanners need.
export function InvoicePreview({
  previewRef,
  payment,
}: {
  previewRef: React.RefObject<HTMLDivElement | null>
  payment: PaymentDetails | null
}) {
  const { t, locale } = useI18n()
  const draft = useInvoiceStore((s) => s.draft)
  const items = useMemo(() => withAmounts(draft.lineItems), [draft.lineItems])
  const { subtotal, total } = useMemo(
    () => computeTotals(draft.lineItems),
    [draft.lineItems],
  )
  const notes = useMemo(() => splitNotes(draft.notes), [draft.notes])

  const frameRef = useRef<HTMLDivElement | null>(null)
  const [frame, setFrame] = useState({ scale: 1, height: 0 })
  useLayoutEffect(() => {
    const outer = frameRef.current
    const receipt = previewRef.current
    if (!outer || !receipt) return
    const fit = () => {
      const scale = outer.clientWidth / RECEIPT_WIDTH
      setFrame({ scale, height: receipt.offsetHeight * scale })
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(outer)
    observer.observe(receipt)
    return () => observer.disconnect()
  }, [previewRef])

  // Riel has no cents.
  const money = (amount: number, currency: Currency = draft.currency) =>
    currency === "KHR" ? formatKHR(amount) : formatCurrency(amount, currency, locale)

  const totalText = money(total)
  const sameYear = draft.dateIn.slice(0, 4) === draft.dateOut.slice(0, 4)
  const start = formatDateDMY(draft.dateIn)
  const period = `${sameYear ? start.slice(0, 5) : start} – ${formatDateDMY(draft.dateOut)}`

  return (
    <div
      ref={frameRef}
      className="mx-auto w-full max-w-xl overflow-hidden rounded-xl ring-1 ring-foreground/10"
      style={{ height: frame.height || undefined }}
    >
      <div style={{ width: RECEIPT_WIDTH, transform: `scale(${frame.scale})`, transformOrigin: "0 0" }}>
        <div ref={previewRef} className="bg-[#f3f5ef] text-[#1f2622]" style={{ width: RECEIPT_WIDTH }}>
          {/* Header band, with the total card overlapping its lower edge */}
          <div className="flex items-center justify-between gap-3 bg-[#00764f] px-4 pt-[11px] pb-[60px] text-white">
            <div className="flex min-w-0 items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo/stamp-white.png"
                alt=""
                aria-hidden
                className="size-12 shrink-0 object-contain"
              />
              <div className="min-w-0">
                <h2 className="font-heading text-[14px] leading-normal font-semibold break-words">
                  {draft.companyName || t("companyName")}
                </h2>
                {draft.companyAddress && (
                  <p className="text-[10px] leading-[1.4] break-words text-[#cfe6db]">
                    {draft.companyAddress}
                  </p>
                )}
              </div>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-[10px] leading-normal text-[#cfe6db]">{t("invoiceWord")}</p>
              <p className="font-heading text-[16px] leading-tight font-semibold tabular-nums">
                {draft.invoiceNumber || "#0000"}
              </p>
            </div>
          </div>

          {/* What to pay, and where */}
          <div className="mx-3 -mt-[52px] flex items-center gap-2 rounded-[18px] bg-white px-2.5 py-2 shadow-[0_6px_18px_#00352422]">
            <div className={cn("min-w-0 flex-1 pl-1", !payment && "py-2 text-center")}>
              <p className="text-[12px] leading-normal text-[#66736c]">{t("total")}</p>
              <p
                className="font-heading leading-[1.15] font-bold whitespace-nowrap text-[#00764f] tabular-nums"
                style={{ fontSize: payment ? fitText(totalText, 151, 30) : 36 }}
              >
                {totalText}
              </p>
              {draft.currency === "USD" && (
                <p className="text-[11.5px] leading-normal text-[#66736c] tabular-nums">
                  {t("khrEquivalent")} {formatKHR(usdToKhr(total))}
                </p>
              )}
              {payment && (
                <div className="mt-[5px]">
                  <p className="text-[11px] leading-normal font-semibold break-words">{payment.name}</p>
                  {(["KHR", "USD"] as const).map((currency) => {
                    const account = currency === "KHR" ? payment.accountKhr : payment.accountUsd
                    return (
                      account && (
                        <p key={currency} className="text-[12px] leading-normal tabular-nums">
                          <span className="text-[10px] text-[#66736c]">{currency}</span>{" "}
                          <span className="font-bold">{account}</span>
                        </p>
                      )
                    )
                  })}
                </div>
              )}
            </div>
            {payment && (
              <div className="shrink-0 text-center">
                <div className="p-[9px]">
                  <PaymentQrCode payload={payment.qr} className="block size-[135px]" />
                </div>
                <p className="text-[10.5px] leading-[1.4] font-semibold">{t("scanToPay")}</p>
              </div>
            )}
          </div>

          {/* Who it is for */}
          <div className="flex justify-between gap-3 px-[18px] pt-2 pb-[5px] text-[12.5px] leading-normal font-semibold">
            <div className="min-w-0">
              <p className="text-[9.5px] font-normal text-[#66736c]">{t("billedTo")}</p>
              <p className="break-words">{draft.guestName || "—"}</p>
              {draft.nationalId && (
                <p className="text-[9.5px] font-normal text-[#66736c]">
                  {t("idLabel")}: {draft.nationalId}
                </p>
              )}
            </div>
            <div className="max-w-[90px] shrink-0">
              <p className="text-[9.5px] font-normal text-[#66736c]">{t("roomLabel")}</p>
              <p className="break-words">{draft.roomNumber || "—"}</p>
            </div>
            <div className="shrink-0">
              <p className="text-[9.5px] font-normal text-[#66736c]">{t("periodLabel")}</p>
              <p className="whitespace-nowrap tabular-nums">{period}</p>
            </div>
          </div>

          {/* Charges */}
          <div className="mx-3 rounded-2xl bg-white px-3.5 py-0.5">
            {items.length === 0 && (
              <p className="py-4 text-center text-[12px] text-[#66736c]">{t("noLineItems")}</p>
            )}
            {items.map((item) => {
              const isUtilityItem = item.unit === "m³" || item.unit === "kW"
              const hasMeterData = item.previousMeter !== undefined && item.recentMeter !== undefined
              // The Unit enum stores electricity as "kW" everywhere else in
              // the app, but the requested formula wording is "kWh".
              const formulaUnit = item.unit === "kW" ? "kWh" : item.unit
              return (
                <div
                  key={item.id}
                  className="flex items-baseline justify-between gap-3 border-b border-[#e9ede6] py-[1.5px] text-[12px] leading-[1.75]"
                >
                  <span className="min-w-0 break-words">
                    {item.label || "—"}
                    {isUtilityItem && hasMeterData && (
                      <span className="text-[9.5px] text-[#66736c] tabular-nums">
                        {" "}
                        {formatNumber(item.previousMeter!, locale)} →{" "}
                        {formatNumber(item.recentMeter!, locale)} ·{" "}
                        {formatNumber(item.quantity, locale)} {formulaUnit} × {money(item.rate)}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-right font-semibold tabular-nums">{money(item.amount)}</span>
                </div>
              )
            })}
            <div className="flex justify-between gap-3 py-0.5 text-[11.5px] leading-[1.75] text-[#66736c]">
              <span>{t("subtotal")}</span>
              <span className="shrink-0 text-right tabular-nums">{money(subtotal)}</span>
            </div>
          </div>

          <div className="px-[18px] pt-[7px] pb-2.5">
            {/* Rates (left) and the owner's stamp (right) */}
            <div className="mb-0.5 flex items-center gap-3">
              <div className="min-w-0 flex-1 text-[10px] leading-[1.7] text-[#66736c] tabular-nums">
                <p>
                  {t("electricCostNote")}: 1 kWh = {money(draft.electricRateUsd, "USD")} (
                  {formatKHR(usdToKhr(draft.electricRateUsd))})
                </p>
                <p>
                  {t("waterCostNote")}: 1 m³ = {money(draft.waterRateUsd, "USD")} (
                  {formatKHR(usdToKhr(draft.waterRateUsd))})
                </p>
                <p>1 USD = {formatKHR(USD_TO_KHR_RATE)}</p>
              </div>
              <div className="shrink-0 text-center">
                <p className="font-heading text-[11px] leading-normal font-semibold">{t("ownerLabel")}</p>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/logo/stamp-transparent.png"
                  alt=""
                  aria-hidden
                  className="mx-auto size-[42px] object-contain"
                />
              </div>
            </div>

            {notes.length > 0 && (
              <div className="text-[9.5px] leading-normal">
                <p className="font-semibold">{t("notesLabel")}</p>
                {notes.map((note, i) =>
                  note.bullet ? (
                    <p key={i} className="relative pl-[15px] break-words">
                      <span className="absolute left-1">•</span>
                      {note.text}
                    </p>
                  ) : (
                    <p key={i} className="mt-[5px] break-words">
                      {note.text}
                    </p>
                  ),
                )}
              </div>
            )}
            <p className="mt-1.5 text-[10.5px] leading-normal font-semibold text-[#00764f]">
              {t("thankYou")}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
