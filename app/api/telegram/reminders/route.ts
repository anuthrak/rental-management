import { isBotAvailable } from "@/lib/telegram/api"
import { sendReminders } from "@/lib/telegram/bot"

export const dynamic = "force-dynamic"

// Called every morning by the schedule in vercel.json.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 })
  }
  // Schedules also run on preview builds, which must not message anyone.
  if (!isBotAvailable()) return Response.json({ sent: 0 })
  return Response.json({ sent: await sendReminders() })
}
