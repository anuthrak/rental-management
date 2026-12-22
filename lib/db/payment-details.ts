import { prisma } from "@/lib/prisma"
import { parseKhqr } from "@/lib/khqr"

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
    select: { paymentQr: true, paymentAccountKhr: true, paymentAccountUsd: true },
  })
  const code = user?.paymentQr ? parseKhqr(user.paymentQr) : null
  if (!user || !code?.ok) return null
  return {
    qr: code.payload,
    name: code.name,
    accountKhr: user.paymentAccountKhr,
    accountUsd: user.paymentAccountUsd,
  }
}
