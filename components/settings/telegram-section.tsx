"use client"

import { useTransition } from "react"
import { Send } from "lucide-react"
import { toast } from "sonner"

import { connectTelegram, disconnectTelegram } from "@/app/actions/telegram"
import { useI18n } from "@/components/i18n-provider"
import { Button } from "@/components/ui/button"

export function TelegramSection({ isConnected }: { isConnected: boolean }) {
  const { t, language } = useI18n()
  const [isPending, startTransition] = useTransition()

  function handleConnect() {
    startTransition(async () => {
      const result = await connectTelegram(language)
      // Not window.open: phones block pop-ups that open after a wait.
      if (result.ok) window.location.href = result.url
      else toast.error(t("telegramConnectError"))
    })
  }

  function handleDisconnect() {
    startTransition(async () => {
      await disconnectTelegram()
      toast.success(t("telegramDisconnectedToast"))
    })
  }

  return (
    <section className="flex flex-col gap-4">
      <h2 className="font-heading text-base font-medium">{t("telegramSectionTitle")}</h2>
      <div className="flex flex-col gap-3 rounded-lg border border-border p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          {isConnected ? t("telegramConnectedDesc") : t("telegramConnectDesc")}
        </p>
        {isConnected ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={isPending}
            onClick={handleDisconnect}
          >
            {t("telegramDisconnectAction")}
          </Button>
        ) : (
          <Button type="button" className="min-h-11" disabled={isPending} onClick={handleConnect}>
            <Send data-icon="inline-start" />
            {t("telegramConnectAction")}
          </Button>
        )}
      </div>
    </section>
  )
}
