// One account can have its code set up in the deployment's private settings,
// so nobody has to upload it and it never appears in this public repository.
export function presetFor(email: string, env: Record<string, string | undefined>) {
  const owner = env.PAYMENT_QR_EMAIL?.trim().toLowerCase()
  if (!owner || !env.PAYMENT_QR_TEXT || email.trim().toLowerCase() !== owner) return null
  return {
    paymentQr: env.PAYMENT_QR_TEXT,
    paymentAccountKhr: env.PAYMENT_QR_ACCOUNT_KHR?.trim() || null,
    paymentAccountUsd: env.PAYMENT_QR_ACCOUNT_USD?.trim() || null,
  }
}
