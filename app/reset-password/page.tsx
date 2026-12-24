import { notFound } from "next/navigation"

import { getReset } from "@/lib/auth/password-reset"
import { ResetForm } from "@/app/reset-password/reset-form"

export const dynamic = "force-dynamic"

// Exists only while a reset code is set up.
export default function ResetPasswordPage() {
  if (!getReset(process.env)) notFound()
  return <ResetForm />
}
