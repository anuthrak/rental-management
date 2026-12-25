import { z } from "zod"

import {
  claimReminder,
  getBills,
  getConnectedLinks,
  getLinkByChat,
  redeemLinkCode,
  releaseReminder,
  setBillPaid,
  setReminderDay,
} from "@/lib/db/telegram"
import { callTelegram, type BotMessage } from "@/lib/telegram/api"
import { billsToMake, cambodiaDate, isReminderDue, shiftMonth } from "@/lib/telegram/billing"
import {
  greeting,
  menuKeyFor,
  reminderDayMessage,
  toMakeMessage,
  translator,
  unpaidMessage,
  welcomeMessage,
} from "@/lib/telegram/messages"
import type { Language } from "@/lib/types"

const chat = z.object({ id: z.number(), type: z.string() })
const from = z.object({ language_code: z.string().optional() })

export const updateSchema = z.object({
  message: z.object({ chat, from: from.optional(), text: z.string().optional() }).optional(),
  callback_query: z
    .object({
      id: z.string(),
      data: z.string().optional(),
      message: z.object({ chat, message_id: z.number() }).optional(),
    })
    .optional(),
})

export type Update = z.infer<typeof updateSchema>

function send(chatId: string, message: BotMessage) {
  return callTelegram("sendMessage", { chat_id: chatId, ...message })
}

async function toMake(userId: string, language: Language, month: string): Promise<BotMessage> {
  const [lastMonth, thisMonth] = await Promise.all([
    getBills(userId, shiftMonth(month, -1)),
    getBills(userId, month),
  ])
  return toMakeMessage(language, month, billsToMake(lastMonth, thisMonth), lastMonth.length > 0)
}

export async function handleUpdate(update: Update): Promise<void> {
  if (update.message) await handleMessage(update.message)
  if (update.callback_query) await handleButton(update.callback_query)
}

async function handleMessage(message: NonNullable<Update["message"]>): Promise<void> {
  // In a group, everyone would see the tenants' names and amounts.
  if (message.chat.type !== "private") return
  const chatId = String(message.chat.id)
  const text = message.text?.trim() ?? ""

  const code = /^\/start (\S+)$/.exec(text)?.[1]
  const link = (code && (await redeemLinkCode(code, chatId))) || (await getLinkByChat(chatId))
  if (!link) {
    const language = message.from?.language_code?.startsWith("km") ? "km" : "en"
    await send(chatId, { text: translator(language)(code ? "botCodeExpired" : "botNotConnected") })
    return
  }

  const language = link.language as Language
  const month = cambodiaDate().slice(0, 7)
  switch (menuKeyFor(text)) {
    case "botMenuUnpaid":
      await send(chatId, unpaidMessage(language, month, await getBills(link.userId, month)))
      break
    case "botMenuToMake":
      await send(chatId, await toMake(link.userId, language, month))
      break
    case "botMenuReminder":
      await send(chatId, reminderDayMessage(language, link.reminderDay))
      break
    default:
      await send(chatId, welcomeMessage(language, link.user.name))
  }
}

async function handleButton(query: NonNullable<Update["callback_query"]>): Promise<void> {
  const chatId = query.message && String(query.message.chat.id)
  const link = chatId ? await getLinkByChat(chatId) : null
  if (query.message && link) {
    const message = await pressButton(link, query.data ?? "")
    if (message) {
      await callTelegram("editMessageText", {
        chat_id: chatId,
        message_id: query.message.message_id,
        ...message,
      }).catch((err: Error) => {
        // Tapping the same button twice leaves nothing to change.
        if (!err.message.includes("not modified")) throw err
      })
    }
  }
  // Until this is sent, the button keeps showing a spinner.
  await callTelegram("answerCallbackQuery", { callback_query_id: query.id })
}

async function pressButton(
  link: { userId: string; language: string },
  data: string,
): Promise<BotMessage | null> {
  const language = link.language as Language

  const day = /^day:(\d{1,2})$/.exec(data)?.[1]
  if (day !== undefined && Number(day) <= 28) {
    await setReminderDay(link.userId, Number(day))
    return reminderDayMessage(language, Number(day))
  }

  const [, action, month, id] = /^(paid|undo|month):(\d{4}-\d{2})(?::(.+))?$/.exec(data) ?? []
  if (!month) return null
  if (id && action !== "month") await setBillPaid(link.userId, id, action === "paid")
  return unpaidMessage(language, month, await getBills(link.userId, month), id)
}

// Runs every morning and sends to the accounts whose day it is.
export async function sendReminders(now: Date = new Date()): Promise<number> {
  const today = cambodiaDate(now)
  const month = today.slice(0, 7)
  let sent = 0
  for (const link of await getConnectedLinks()) {
    if (!link.chatId || !isReminderDue(link, today)) continue
    if (!(await claimReminder(link.userId, month))) continue
    try {
      const language = link.language as Language
      const message = await toMake(link.userId, language, month)
      await send(link.chatId, {
        text: `${greeting(language, link.user.name)}\n${translator(language)("botReminderText")}\n\n${message.text}`,
      })
      sent++
    } catch (err) {
      // One blocked chat must not stop the rest. Tomorrow's run tries again.
      console.error("[telegram] reminder failed:", err)
      await releaseReminder(link.userId)
    }
  }
  return sent
}
