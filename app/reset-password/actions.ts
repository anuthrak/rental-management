"use server"

import { redirect } from "next/navigation"

import { prisma } from "@/lib/prisma"
import { hashPassword } from "@/lib/auth/password"
import { getReset, hashResetCode, isResetCode } from "@/lib/auth/password-reset"
import { clearDemoMode, createSession } from "@/lib/auth/session"
import { resetSchema } from "@/lib/auth/validation"

const SIMILAR_PREFIX_LENGTH = 5
const MAX_SIMILAR = 5

export type ResetActionState =
  | {
      error: "resetErrorCode" | "resetErrorPassword" | "resetErrorAccount" | "resetErrorUsed"
      similarEmails?: string[]
    }
  | undefined

export async function resetPasswordAction(
  _prevState: ResetActionState,
  formData: FormData,
): Promise<ResetActionState> {
  const reset = getReset(process.env)
  const code = formData.get("code")
  if (!reset || typeof code !== "string" || !isResetCode(code, reset.code)) {
    return { error: "resetErrorCode" }
  }
  const parsed = resetSchema.safeParse({ password: formData.get("password") })
  if (!parsed.success) return { error: "resetErrorPassword" }

  // Emails are stored as they were typed at sign-up, so capitals may differ,
  // and two accounts can differ by capitals alone.
  const matches = await prisma.user.findMany({
    where: { email: { contains: reset.email } },
    select: {
      id: true,
      email: true,
      _count: { select: { savedInvoices: true, rooms: true } },
    },
  })
  const users = matches
    .filter((user) => user.email.trim().toLowerCase() === reset.email)
    .sort((a, b) => b._count.savedInvoices + b._count.rooms - a._count.savedInvoices - a._count.rooms)
  if (users.length === 0) {
    // Only someone with the code gets this far, so help them spot a typo.
    const similar = await prisma.user.findMany({
      where: { email: { contains: reset.email.slice(0, SIMILAR_PREFIX_LENGTH) } },
      select: { email: true },
      take: MAX_SIMILAR,
    })
    return { error: "resetErrorAccount", similarEmails: similar.map((user) => user.email) }
  }

  // They all belong to the same mailbox, so all get the new password, and the
  // one in use is opened.
  const usedResetCodeHash = hashResetCode(reset.code)
  const { count } = await prisma.user.updateMany({
    where: {
      id: { in: users.map((user) => user.id) },
      OR: [{ usedResetCodeHash: null }, { usedResetCodeHash: { not: usedResetCodeHash } }],
    },
    data: { passwordHash: await hashPassword(parsed.data.password), usedResetCodeHash },
  })
  if (count === 0) return { error: "resetErrorUsed" }

  await clearDemoMode()
  await createSession(users[0])
  redirect("/invoice")
}
