"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { prisma } from "@/lib/prisma"
import { getSession } from "@/lib/auth/session"
import { parseKhqr } from "@/lib/khqr"

const accountNumber = z
  .string()
  .trim()
  .max(30)
  .regex(/^[\d\s-]*$/)
  .transform((value) => value || null)

const inputSchema = z.object({
  qr: z.string().max(1000),
  accountKhr: accountNumber,
  accountUsd: accountNumber,
})

export async function savePaymentQr(input: {
  qr: string
  accountKhr: string
  accountUsd: string
}): Promise<{ ok: boolean }> {
  const session = await getSession()
  const parsed = inputSchema.safeParse(input)
  if (!session || !parsed.success) return { ok: false }
  const code = parseKhqr(parsed.data.qr)
  if (!code.ok) return { ok: false }

  await prisma.user.update({
    where: { id: session.userId },
    data: {
      paymentQr: code.payload,
      paymentAccountKhr: parsed.data.accountKhr,
      paymentAccountUsd: parsed.data.accountUsd,
    },
    select: { id: true },
  })
  revalidatePath("/invoice")
  revalidatePath("/settings")
  return { ok: true }
}

export async function removePaymentQr(): Promise<{ ok: boolean }> {
  const session = await getSession()
  if (!session) return { ok: false }
  await prisma.user.update({
    where: { id: session.userId },
    // Empty rather than null, so a preset code doesn't come back.
    data: { paymentQr: "", paymentAccountKhr: null, paymentAccountUsd: null },
    select: { id: true },
  })
  revalidatePath("/invoice")
  revalidatePath("/settings")
  return { ok: true }
}
