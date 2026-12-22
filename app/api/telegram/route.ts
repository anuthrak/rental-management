import { isFromTelegram } from "@/lib/telegram/api"
import { handleUpdate, updateSchema } from "@/lib/telegram/bot"

// Telegram sends every message and button press here.
export async function POST(request: Request) {
  if (!isFromTelegram(request.headers.get("x-telegram-bot-api-secret-token"))) {
    return new Response("Unauthorized", { status: 401 })
  }
  const update = updateSchema.safeParse(await request.json().catch(() => null))
  if (update.success) {
    try {
      await handleUpdate(update.data)
    } catch (err) {
      console.error("[telegram] update failed:", err)
    }
  }
  // Always 200: Telegram resends anything else, and holds back newer messages
  // while it does.
  return new Response("ok")
}
