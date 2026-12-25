import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { dictionaries } from "@/lib/i18n"
import { billsToMake, cambodiaDate, isReminderDue, shiftMonth, type Bill } from "@/lib/telegram/billing"
import { greeting, menuKeyFor, unpaidMessage } from "@/lib/telegram/messages"

function bill(roomNumber: string, patch: Partial<Bill> = {}): Bill {
  return {
    id: `id-${roomNumber}`,
    guestName: `Tenant ${roomNumber}`,
    roomNumber,
    total: 100,
    currency: "USD",
    isPaid: false,
    ...patch,
  }
}

function buttons(message: ReturnType<typeof unpaidMessage>) {
  const markup = message.reply_markup
  assert.ok(markup && "inline_keyboard" in markup)
  return markup.inline_keyboard.flat()
}

describe("dates", () => {
  it("uses Cambodia's date, not the server's", () => {
    assert.equal(cambodiaDate(new Date("2026-12-31T18:00:00Z")), "2027-01-01")
  })

  it("moves across a year", () => {
    assert.equal(shiftMonth("2027-01", -1), "2026-12")
    assert.equal(shiftMonth("2026-12", 1), "2027-01")
  })
})

describe("greeting", () => {
  it("uses the owner's name when there is one", () => {
    assert.equal(greeting("en", " Sokha "), "Hello Sokha!")
    assert.equal(greeting("km", "សុខា"), "សួស្តី សុខា!")
    assert.equal(greeting("en", null), "Hello!")
  })
})

describe("reminders", () => {
  const link = { reminderDay: 5, remindedMonth: "2026-11" }

  it("are due on the day, or up to two days late", () => {
    const due = ["04", "05", "07", "08"].map((day) => isReminderDue(link, `2026-12-${day}`))
    assert.deepEqual(due, [false, true, true, false])
  })

  it("go out once a month, and never when turned off", () => {
    assert.equal(isReminderDue({ ...link, remindedMonth: "2026-12" }, "2026-12-05"), false)
    assert.equal(isReminderDue({ ...link, reminderDay: 0 }, "2026-12-01"), false)
  })
})

describe("receipts to make", () => {
  it("lists last month's rooms that have none yet, in room order", () => {
    const waiting = billsToMake([bill("10"), bill("2"), bill("1")], [bill("1")])
    assert.deepEqual(waiting.map((b) => b.roomNumber), ["2", "10"])
  })

  it("goes by name when there is no room number", () => {
    const dara = bill("", { guestName: "Dara" })
    assert.equal(billsToMake([dara], [bill("", { guestName: " dara " })]).length, 0)
  })
})

describe("who hasn't paid", () => {
  it("offers a button for each unpaid receipt and totals each currency", () => {
    const message = unpaidMessage("en", "2026-12", [
      bill("1"),
      bill("2", { isPaid: true }),
      bill("3", { total: 400000, currency: "KHR" }),
    ])
    assert.match(message.text, /2 · \$100\.00 \+ .*400[.,]000\D*$/m)
    const paid = buttons(message).filter((b) => b.callback_data.startsWith("paid:"))
    assert.deepEqual(paid.map((b) => b.callback_data), ["paid:2026-12:id-1", "paid:2026-12:id-3"])
  })

  it("offers to undo the one just marked", () => {
    const message = unpaidMessage("en", "2026-12", [bill("1", { isPaid: true })], "id-1")
    assert.equal(buttons(message)[0].callback_data, "undo:2026-12:id-1")
  })

  it("stays within Telegram's limits for a full building", () => {
    const bills = Array.from({ length: 150 }, (_, i) => bill(String(i), { id: crypto.randomUUID() }))
    const all = buttons(unpaidMessage("km", "2026-12", bills))
    assert.ok(all.length <= 100)
    assert.ok(all.every((b) => Buffer.byteLength(b.callback_data) <= 64))
  })
})

it("recognises the menu in both languages", () => {
  assert.equal(menuKeyFor(dictionaries.km.botMenuUnpaid), "botMenuUnpaid")
  assert.equal(menuKeyFor(dictionaries.en.botMenuToMake), "botMenuToMake")
  assert.equal(menuKeyFor("hello"), null)
})
