import { prisma } from "@/lib/prisma"
import { parseKhqr } from "@/lib/khqr"
import { presetFor } from "@/lib/payment-preset"

export type PaymentDetails = {
  qr: string
  // Read from the code itself, so it always names who the money goes to.
  name: string
  accountKhr: string | null
  accountUsd: string | null
}

// Null for a guest, or when the account has no payment code.
export async function getPaymentDetails(userId: string | null): Promise<PaymentDetails | null> {
  if (!userId) return null
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, paymentQr: true, paymentAccountKhr: true, paymentAccountUsd: true },
  })
  if (!user) return null
  // Null means never set. Empty means removed in Settings, which also turns
  // the preset off.
  const saved = user.paymentQr === null ? presetFor(user.email, process.env) : user
  const code = saved?.paymentQr ? parseKhqr(saved.paymentQr) : null
  if (!saved || !code?.ok) return null
  return {
    qr: code.payload,
    name: code.name,
    accountKhr: saved.paymentAccountKhr,
    accountUsd: saved.paymentAccountUsd,
  }
}
