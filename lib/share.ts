import type { TranslationKey } from "@/lib/i18n"

export type ShareResult = "shared" | "cancelled" | "telegram" | "copied" | "unavailable"

// Digits only, with the country code. A leading 0 means the number was
// written the local Cambodian way: 012 345 678 is +855 12 345 678.
export function toInternationalPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "")
  if (phone.trim().startsWith("+")) return digits
  if (digits.startsWith("00")) return digits.slice(2)
  if (digits.startsWith("0")) return `855${digits.slice(1)}`
  return digits
}

// Tries the native Web Share sheet first (lets the user pick WhatsApp,
// Telegram, SMS, etc. themselves — the richest option on mobile). Falls
// back to the tenant's Telegram chat with the message typed in when a phone
// number is on file. Last resort: copy the summary to the clipboard.
export async function shareInvoiceSummary(params: {
  roomNumber: string
  tenantName: string
  phone: string | null
  amountLabel: string
  dueLabel: string
  t: (key: TranslationKey) => string
}): Promise<ShareResult> {
  const { t } = params
  const message = [
    params.tenantName ? `${t("reminderGreeting")} ${params.tenantName}` : t("reminderGreeting"),
    t("reminderIntro"),
    `${t("roomLabel")}: ${params.roomNumber}`,
    `${t("total")}: ${params.amountLabel} (${params.dueLabel})`,
    t("reminderThanks"),
  ].join("\n")

  if (typeof navigator !== "undefined" && navigator.share) {
    try {
      await navigator.share({ title: `${t("invoiceWord")} — ${params.roomNumber}`, text: message })
      return "shared"
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return "cancelled"
      // Any other share failure falls through to the Telegram/clipboard path below.
    }
  }

  if (params.phone) {
    const phone = toInternationalPhone(params.phone)
    if (phone) {
      window.open(`https://t.me/+${phone}?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer")
      return "telegram"
    }
  }

  if (typeof navigator !== "undefined" && navigator.clipboard) {
    await navigator.clipboard.writeText(message)
    return "copied"
  }

  return "unavailable"
}
