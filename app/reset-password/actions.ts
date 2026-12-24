"use server"

import { redirect } from "next/navigation"

import { prisma } from "@/lib/prisma"
import { hashPassword } from "@/lib/auth/password"
import { getReset, hashResetCode, isResetCode } from "@/lib/auth/password-reset"
import { clearDemoMode, createSession } from "@/lib/auth/session"
import { resetSchema } from "@/lib/auth/validation"

export type ResetActionState =
  | { error: "resetErrorCode" | "resetErrorPassword" | "resetErrorAccount" | "resetErrorUsed" }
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

  // Emails are stored as they were typed at sign-up, so capitals may differ.
  const matches = await prisma.user.findMany({
    where: { email: { contains: reset.email } },
    select: { id: true, email: true },
  })
  const users = matches.filter((user) => user.email.trim().toLowerCase() === reset.email)
  if (users.length !== 1) return { error: "resetErrorAccount" }

  const usedResetCodeHash = hashResetCode(reset.code)
  const { count } = await prisma.user.updateMany({
    where: {
      id: users[0].id,
      OR: [{ usedResetCodeHash: null }, { usedResetCodeHash: { not: usedResetCodeHash } }],
    },
    data: { passwordHash: await hashPassword(parsed.data.password), usedResetCodeHash },
  })
  if (count === 0) return { error: "resetErrorUsed" }

  await clearDemoMode()
  await createSession(users[0])
  redirect("/invoice")
}
