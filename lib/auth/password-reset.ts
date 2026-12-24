import { createHash, timingSafeEqual } from "node:crypto"

type Env = Record<string, string | undefined>

// The app sends no email, so a forgotten password is reset with a code that
// the owner puts in the deployment's private settings and types on the page.
const MIN_CODE_LENGTH = 16

export function getReset(env: Env): { email: string; code: string } | null {
  const email = env.PASSWORD_RESET_EMAIL?.trim().toLowerCase()
  const code = env.PASSWORD_RESET_CODE?.trim()
  return email && code && code.length >= MIN_CODE_LENGTH ? { email, code } : null
}

export function hashResetCode(code: string): string {
  return createHash("sha256").update(code).digest("hex")
}

export function isResetCode(typed: string, code: string): boolean {
  return timingSafeEqual(Buffer.from(hashResetCode(typed.trim())), Buffer.from(hashResetCode(code)))
}
