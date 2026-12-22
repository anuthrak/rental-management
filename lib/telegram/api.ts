import { createHmac, timingSafeEqual } from "node:crypto"

type InlineButton = { text: string; callback_data: string }

export type BotMessage = {
  text: string
  reply_markup?:
    | { inline_keyboard: InlineButton[][] }
    | { keyboard: { text: string }[][]; resize_keyboard: true; is_persistent: true }
}

// Only the live site talks to Telegram. A bot has a single webhook, so a
// preview build that registered itself would cut the live one off.
export function isBotAvailable(): boolean {
  return Boolean(
    process.env.TELEGRAM_BOT_TOKEN &&
      process.env.VERCEL_ENV === "production" &&
      process.env.VERCEL_PROJECT_PRODUCTION_URL,
  )
}

export async function callTelegram<T>(method: string, body: object = {}): Promise<T> {
  const response = await fetch(
    `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    },
  )
  const result = (await response.json()) as { ok: boolean; result: T; description?: string }
  if (!result.ok) throw new Error(`Telegram ${method}: ${result.description}`)
  return result.result
}

// Telegram sends this back with every update, which proves the update is real.
// Derived from the bot token so there is no extra secret to set up.
function webhookSecret(): string {
  return createHmac("sha256", process.env.TELEGRAM_BOT_TOKEN ?? "")
    .update("telegram-webhook")
    .digest("hex")
}

export function isFromTelegram(header: string | null): boolean {
  if (!process.env.TELEGRAM_BOT_TOKEN || !header) return false
  const expected = Buffer.from(webhookSecret())
  const received = Buffer.from(header)
  return expected.length === received.length && timingSafeEqual(expected, received)
}

// Points the bot at this site and returns its username. Safe to repeat, so it
// runs on every connect rather than being a setup step someone can forget.
export async function prepareBot(): Promise<string> {
  await callTelegram("setWebhook", {
    url: `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}/api/telegram`,
    secret_token: webhookSecret(),
    allowed_updates: ["message", "callback_query"],
  })
  const { username } = await callTelegram<{ username: string }>("getMe")
  return username
}
