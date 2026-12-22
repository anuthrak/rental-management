"use server"

import { revalidatePath } from "next/cache"

import { getSession } from "@/lib/auth/session"
import { createLinkCode, removeTelegramLink } from "@/lib/db/telegram"
import { isBotAvailable, prepareBot } from "@/lib/telegram/api"
import { LANGUAGES, type Language } from "@/lib/types"

type ConnectResult = { ok: true; url: string } | { ok: false }

export async function connectTelegram(language: Language): Promise<ConnectResult> {
  const session = await getSession()
  if (!session || !isBotAvailable() || !LANGUAGES.includes(language)) return { ok: false }
  try {
    const username = await prepareBot()
    const code = await createLinkCode(session.userId, language)
    return { ok: true, url: `https://t.me/${username}?start=${code}` }
  } catch (err) {
    console.error("[telegram] connect failed:", err)
    return { ok: false }
  }
}

export async function disconnectTelegram(): Promise<void> {
  const session = await getSession()
  if (!session) return
  await removeTelegramLink(session.userId)
  revalidatePath("/settings")
}
