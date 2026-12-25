import { formatCurrency, formatKHR } from "@/lib/currency"
import { dictionaries, type TranslationKey } from "@/lib/i18n"
import type { BotMessage } from "@/lib/telegram/api"
import { byRoom, shiftMonth, type Bill } from "@/lib/telegram/billing"
import type { Currency, Language } from "@/lib/types"

// Telegram allows 100 buttons and 4,096 characters in a message.
const MAX_ROWS = 60
// And 64 bytes in a button's data.
const MAX_BUTTON_DATA = 64

export const MENU_KEYS = ["botMenuUnpaid", "botMenuToMake", "botMenuReminder"] as const
export type MenuKey = (typeof MENU_KEYS)[number]

export function translator(language: Language) {
  return (key: TranslationKey) => dictionaries[language][key]
}

export function menuKeyFor(text: string): MenuKey | null {
  return (
    MENU_KEYS.find((key) => text === dictionaries.en[key] || text === dictionaries.km[key]) ?? null
  )
}

function monthLabel(month: string): string {
  const [year, index] = month.split("-")
  return `${index}/${year}`
}

function billLabel(bill: Bill): string {
  return [bill.roomNumber, bill.guestName].filter((part) => part.trim()).join(" · ")
}

// Riel has no cents.
function amount(value: number, currency: Currency): string {
  return currency === "KHR" ? formatKHR(value) : formatCurrency(value, currency)
}

// Receipts can be in either currency, so each gets its own total.
function totals(bills: Bill[]): string {
  return (["USD", "KHR"] as const)
    .map((currency) => ({ currency, bills: bills.filter((b) => b.currency === currency) }))
    .filter((group) => group.bills.length > 0)
    .map((group) => amount(group.bills.reduce((sum, b) => sum + b.total, 0), group.currency))
    .join(" + ")
}

function listed<T>(items: T[], line: (item: T) => string): string[] {
  const lines = items.slice(0, MAX_ROWS).map(line)
  if (items.length > MAX_ROWS) lines.push(`+${items.length - MAX_ROWS}`)
  return lines
}

// Greets the owner by the name in their account settings.
export function greeting(language: Language, name: string | null): string {
  return `${[translator(language)("botHello"), name?.trim()].filter(Boolean).join(" ")}!`
}

export function welcomeMessage(language: Language, name: string | null): BotMessage {
  const t = translator(language)
  return {
    text: `${greeting(language, name)} ${t("botChooseButton")}`,
    reply_markup: {
      keyboard: MENU_KEYS.map((key) => [{ text: t(key) }]),
      resize_keyboard: true,
      is_persistent: true,
    },
  }
}

// Each unpaid receipt is a button that marks it paid. The one just marked
// stays on top with an undo, in case the wrong name was tapped.
export function unpaidMessage(
  language: Language,
  month: string,
  bills: Bill[],
  justPaidId?: string,
): BotMessage {
  const t = translator(language)
  const unpaid = bills.filter((b) => !b.isPaid).sort(byRoom)
  const justPaid = bills.find((b) => b.id === justPaidId && b.isPaid)

  const lines = [`${t("botUnpaidTitle")} · ${monthLabel(month)}`]
  if (bills.length === 0) lines.push(t("botNoReceipts"))
  else if (unpaid.length === 0) lines.push(t("botAllPaid"))
  else lines.push(`${unpaid.length} · ${totals(unpaid)}`, "", t("botTapWhenPaid"))
  if (unpaid.length > MAX_ROWS) lines.push(`+${unpaid.length - MAX_ROWS}`)

  const button = (text: string, data: string) =>
    Buffer.byteLength(data) <= MAX_BUTTON_DATA ? [[{ text, callback_data: data }]] : []
  return {
    text: lines.join("\n"),
    reply_markup: {
      inline_keyboard: [
        ...(justPaid
          ? button(`✅ ${billLabel(justPaid)} — ${t("botUndo")}`, `undo:${month}:${justPaid.id}`)
          : []),
        ...unpaid
          .slice(0, MAX_ROWS)
          .flatMap((b) => button(`${billLabel(b)} · ${amount(b.total, b.currency)}`, `paid:${month}:${b.id}`)),
        [
          {
            text: `‹ ${monthLabel(shiftMonth(month, -1))}`,
            callback_data: `month:${shiftMonth(month, -1)}`,
          },
          {
            text: `${monthLabel(shiftMonth(month, 1))} ›`,
            callback_data: `month:${shiftMonth(month, 1)}`,
          },
        ],
      ],
    },
  }
}

export function toMakeMessage(
  language: Language,
  month: string,
  waiting: Bill[],
  hadLastMonth: boolean,
): BotMessage {
  const t = translator(language)
  const lines = [`${t("botToMakeTitle")} · ${monthLabel(month)}`]
  if (!hadLastMonth) lines.push(t("botNoLastMonth"))
  else if (waiting.length === 0) lines.push(t("botAllMade"))
  else lines.push(t("botToMakeDesc"), "", ...listed(waiting, (b) => `• ${billLabel(b)}`))
  return { text: lines.join("\n") }
}

export function reminderDayMessage(language: Language, current: number): BotMessage {
  const t = translator(language)
  const days = Array.from({ length: 28 }, (_, i) => i + 1)
  const rows: { text: string; callback_data: string }[][] = []
  for (let i = 0; i < days.length; i += 7) {
    rows.push(
      days.slice(i, i + 7).map((day) => ({
        text: day === current ? `✅ ${day}` : String(day),
        callback_data: `day:${day}`,
      })),
    )
  }
  rows.push([
    { text: `${current === 0 ? "✅ " : ""}${t("botReminderOff")}`, callback_data: "day:0" },
  ])
  return {
    text: current === 0 ? t("botReminderAskOff") : `${t("botReminderAsk")} ${current}`,
    reply_markup: { inline_keyboard: rows },
  }
}
