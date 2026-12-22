import assert from "node:assert/strict"
import { beforeEach, describe, it } from "node:test"

import { actionErrorText } from "@/lib/action-errors"
import { dictionaries } from "@/lib/i18n"
import { invoiceReadingId, readingsToBill } from "@/lib/meter"
import { toInternationalPhone } from "@/lib/share"
import { useInvoiceStore } from "@/store/use-invoice-store"

const reading = (day: string, water: number, electric: number, id = "logged") => ({
  id,
  readingDate: new Date(`${day}T03:00:00Z`),
  waterMeterValue: water,
  electricMeterValue: electric,
})
const day = (value: string) => new Date(`${value}T03:00:00Z`)

describe("readingsToBill", () => {
  const december = reading("2026-12-01", 10, 1000)
  const january = reading("2027-01-01", 15, 1090)

  it("bills up to a reading logged before the invoice was made", () => {
    assert.deepEqual(readingsToBill([january, december], null, day("2027-01-01")), {
      previous: { water: 10, electric: 1000 },
      recent: { water: 15, electric: 1090 },
    })
  })

  it("accepts a reading taken the day before the new month", () => {
    const lastDay = reading("2026-12-31", 15, 1090)
    const result = readingsToBill([lastDay, december], null, day("2027-01-01"))
    assert.deepEqual(result.previous, { water: 10, electric: 1000 })
  })

  it("starts from the last reading when none was taken for this bill", () => {
    assert.deepEqual(readingsToBill([december], null, day("2027-01-01")), {
      previous: { water: 10, electric: 1000 },
      recent: { water: 10, electric: 1000 },
    })
  })

  it("ignores a corrected reading from the same week", () => {
    const typo = reading("2026-12-30", 51, 1090)
    const result = readingsToBill([january, typo, december], null, day("2027-01-01"))
    assert.deepEqual(result.previous, { water: 10, electric: 1000 })
  })

  it("doesn't bill a new tenant for the one before", () => {
    const moveIn = reading("2026-12-20", 13, 1060)
    const result = readingsToBill([january, moveIn, december], new Date("2026-12-20"), day("2027-01-01"))
    assert.deepEqual(result.previous, { water: 13, electric: 1060 })
  })

  it("doesn't bill the same usage twice", () => {
    const billed = reading("2026-12-22", 13, 1060, invoiceReadingId("user", "invoice"))
    assert.deepEqual(readingsToBill([billed, december], null, day("2027-01-01")).previous, {
      water: 13,
      electric: 1060,
    })
    const next = readingsToBill([january, billed, december], null, day("2027-01-01"))
    assert.deepEqual(next.previous, { water: 13, electric: 1060 })
    assert.deepEqual(next.recent, { water: 15, electric: 1090 })
  })

  it("copes with a room that has no readings", () => {
    assert.deepEqual(readingsToBill([], null).recent, { water: 0, electric: 0 })
  })
})

describe("invoice from a room", () => {
  const store = () => useInvoiceStore.getState()
  const start = () =>
    store().startRoomInvoice({
      source: { invoiceRecordId: "record", roomId: "room" },
      roomNumber: "101",
      guestName: "Tenant A",
      rentUsd: 150,
      previousMeter: { water: 10, electric: 1000 },
      recentMeter: { water: 15, electric: 1090 },
    })
  const line = (index: number) => store().draft.lineItems[index]

  beforeEach(() => useInvoiceStore.setState(useInvoiceStore.getInitialState(), true))

  it("fills in the rent, usage and the account's rates", () => {
    store().applyAccountRates(0.7, 0.3)
    start()
    assert.equal(store().draft.guestName, "Tenant A")
    assert.equal(line(0).rate, 150)
    assert.deepEqual([line(2).quantity, line(2).rate], [5, 0.7])
    assert.deepEqual([line(3).quantity, line(3).rate], [90, 0.3])
  })

  it("converts the rent and rates when invoices are in riel", () => {
    store().updateDraft({ currency: "KHR" })
    start()
    assert.equal(line(0).rate, 600000)
    assert.equal(line(2).rate, 2000)
    assert.equal(line(3).rate, 1000)
  })
})

describe("text for tenants and errors", () => {
  it("turns local phone numbers into international ones", () => {
    assert.equal(toInternationalPhone("012 345 678"), "85512345678")
    assert.equal(toInternationalPhone("+855 12 345 678"), "85512345678")
    assert.equal(toInternationalPhone("00855 12 345 678"), "85512345678")
    assert.equal(toInternationalPhone(""), "")
  })

  it("translates server errors", () => {
    const km = (key: keyof typeof dictionaries.km) => dictionaries.km[key]
    assert.equal(actionErrorText("Room number already exists", km), dictionaries.km.roomExistsError)
    assert.equal(actionErrorText("Not found", km), dictionaries.km.actionFailedError)
  })

  it("has every text in both languages", () => {
    assert.deepEqual(Object.keys(dictionaries.km).sort(), Object.keys(dictionaries.en).sort())
  })
})
