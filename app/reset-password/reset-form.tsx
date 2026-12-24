"use client"

import { useActionState } from "react"

import { resetPasswordAction } from "@/app/reset-password/actions"
import { useI18n } from "@/components/i18n-provider"
import { LanguageToggle } from "@/components/language-toggle"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export function ResetForm() {
  const { t } = useI18n()
  const [state, formAction, isPending] = useActionState(resetPasswordAction, undefined)

  return (
    <main className="relative mx-auto flex h-full w-full max-w-md flex-col justify-center overflow-y-auto px-4 py-20">
      <div className="absolute top-4 right-4">
        <LanguageToggle />
      </div>
      <Card>
        <CardHeader className="border-b">
          <CardTitle className="font-heading">{t("resetPageTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={formAction} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="code">{t("resetCodeLabel")}</Label>
              <Input
                id="code"
                name="code"
                required
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="password">{t("resetNewPasswordLabel")}</Label>
              <Input
                id="password"
                name="password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
              />
            </div>
            {state?.error && (
              <p className="text-sm text-destructive" role="alert">
                {t(state.error)}
              </p>
            )}
            {state?.similarEmails && state.similarEmails.length > 0 && (
              <div className="text-sm text-muted-foreground">
                <p>{t("resetSimilarEmails")}</p>
                <ul className="mt-1 break-all text-foreground">
                  {state.similarEmails.map((email) => (
                    <li key={email}>{email}</li>
                  ))}
                </ul>
              </div>
            )}
            <Button type="submit" disabled={isPending} className="min-h-11 w-full">
              {t("resetSaveButton")}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  )
}
