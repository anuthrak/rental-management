// Cambodia is UTC+7. Set before anything reads the clock.
process.env.TZ = "Asia/Phnom_Penh"

import assert from "node:assert/strict"
import { beforeEach, describe, it } from "node:test"

import { firstOfMonthDateOnly, firstOfNextMonthDateOnly, todayDateOnly } from "@/lib/date"
import { isDraftSaved, useInvoiceStore } from "@/store/use-invoice-store"

const store = () => useInvoiceStore.getState()
const rateOf = (unit: string) => store().draft.lineItems.find((i) => i.unit === unit)?.rate
const history = () => store().savedInvoices.map((i) => [i.invoiceNumber, i.guestName])

beforeEach(() => {
  useInvoiceStore.setState(useInvoiceStore.getInitialState(), true)
})

describe("saving", () => {
  it("keeps both invoices when the next tenant is typed over a saved one", () => {
    store().updateDraft({ guestName: "Tenant A", roomNumber: "101" })
    store().saveInvoice()
    store().updateDraft({ guestName: "Tenant B", roomNumber: "102" })
    const second = store().saveInvoice()

    assert.deepEqual(history(), [
      ["#0002", "Tenant B"],
      ["#0001", "Tenant A"],
    ])
    // The screen has to show the number that was saved.
    assert.equal(store().draft.invoiceNumber, "#0002")
    assert.equal(store().draft.id, second.id)
  })

  it("keeps last month's invoice when the same tenant is billed for a new month", () => {
    store().updateDraft({ guestName: "Tenant A", roomNumber: "101", dateIn: "2026-11-01" })
    store().saveInvoice()
    store().updateDraft({ dateIn: "2026-12-01" })
    store().saveInvoice()
    assert.equal(store().savedInvoices.length, 2)
  })

  it("updates the same invoice when only the charges change", () => {
    store().updateDraft({ guestName: "Tenant A", roomNumber: "101" })
    store().saveInvoice()
    store().updateLineItem(store().draft.lineItems[0].id, { rate: 150 })
    store().saveInvoice()
    assert.deepEqual(history(), [["#0001", "Tenant A"]])
    assert.equal(store().savedInvoices[0].lineItems[0].rate, 150)
  })

  it("respects a number typed by hand", () => {
    store().updateDraft({ guestName: "Tenant A" })
    store().saveInvoice()
    store().updateDraft({ guestName: "Tenant B", invoiceNumber: "#0500" })
    assert.equal(store().saveInvoice().invoiceNumber, "#0500")
  })

  it("knows whether the draft has unsaved changes", () => {
    store().updateDraft({ guestName: "Tenant A" })
    assert.equal(isDraftSaved(store().draft, store().savedInvoices), false)
    store().saveInvoice()
    assert.equal(isDraftSaved(store().draft, store().savedInvoices), true)
    store().updateDraft({ notes: "changed" })
    assert.equal(isDraftSaved(store().draft, store().savedInvoices), false)
  })
})

describe("starting a new invoice", () => {
  it("keeps the account's saved rates and notes", () => {
    store().applyAccountRates(0.7, 0.3)
    store().applyAccountNoteTemplate("My rules")
    store().resetDraft()
    assert.equal(store().draft.waterRateUsd, 0.7)
    assert.equal(store().draft.electricRateUsd, 0.3)
    assert.equal(store().draft.notes, "My rules")
    assert.equal(rateOf("m³"), 0.7)
    assert.equal(rateOf("kW"), 0.3)
  })

  it("uses riel amounts when the currency is riel", () => {
    store().applyAccountRates(0.7, 0.3)
    store().updateDraft({ currency: "KHR" })
    assert.equal(rateOf("$"), 40000)
    store().resetDraft()
    assert.equal(store().draft.currency, "KHR")
    assert.equal(rateOf("m³"), 2800)
    assert.equal(rateOf("kW"), 1200)
    assert.equal(rateOf("$"), 40000)
  })
})

describe("dates in Cambodia", () => {
  // 1 December 2026, 06:30 in Phnom Penh, which is still 30 November in UTC.
  const early = new Date("2026-11-30T23:30:00Z")

  it("starts on the 1st of this month, even early in the morning", (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: early })
    assert.equal(todayDateOnly(), "2026-12-01")
    assert.equal(firstOfMonthDateOnly(), "2026-12-01")
    assert.equal(firstOfNextMonthDateOnly(), "2027-01-01")
    store().resetDraft()
    assert.equal(store().draft.dateIn, "2026-12-01")
    assert.equal(store().draft.dateOut, "2026-12-01")
  })
})
