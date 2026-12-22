import assert from "node:assert/strict"
import { beforeEach, describe, it } from "node:test"

import { invoiceChangeSchema, type InvoiceChange } from "@/lib/invoice-backup"
import type { Invoice } from "@/lib/types"
import { useInvoiceStore } from "@/store/use-invoice-store"

const store = () => useInvoiceStore.getState()
const names = () => store().savedInvoices.map((i) => i.guestName).sort()
const pendingIds = () => Object.keys(store().backup.pending)

function save(guestName: string): Invoice {
  store().resetDraft()
  store().updateDraft({ guestName })
  return store().saveInvoice()
}

function uploadAll() {
  store().finishBackup(store().changesToBackUp(), [], null)
}

function fromOtherDevice(invoice: Invoice, patch: Partial<Invoice>): InvoiceChange {
  const changed = { ...invoice, ...patch }
  return { id: changed.id, changedAt: changed.createdAt, invoice: changed }
}

const LATER = "2099-01-01T00:00:00.000Z"

beforeEach(() => useInvoiceStore.setState(useInvoiceStore.getInitialState(), true))

describe("uploading", () => {
  it("queues the invoices that were saved before backups existed", () => {
    const old = save("Tenant A")
    assert.deepEqual(pendingIds(), [])
    store().openBackup("mom")
    assert.deepEqual(pendingIds(), [old.id])
  })

  it("queues each save and delete until it is stored", () => {
    store().openBackup("mom")
    const invoice = save("Tenant A")
    uploadAll()
    assert.deepEqual(pendingIds(), [])
    store().deleteInvoice(invoice.id)
    assert.equal(store().changesToBackUp()[0].invoice, null)
  })

  it("keeps a change made while an earlier one was uploading", () => {
    store().openBackup("mom")
    const invoice = save("Tenant A")
    const uploading = store().changesToBackUp()
    useInvoiceStore.setState((s) => ({
      backup: { ...s.backup, pending: { [invoice.id]: LATER } },
    }))
    store().finishBackup(uploading, [], null)
    assert.deepEqual(pendingIds(), [invoice.id])
  })

  it("accepts invoices from older versions of the app", () => {
    const { waterRateUsd: _w, electricRateUsd: _e, notes: _n, ...old } = save("Tenant A")
    assert.ok(invoiceChangeSchema.safeParse(fromOtherDevice(old as Invoice, {})).success)
    assert.ok(!invoiceChangeSchema.safeParse({ ...fromOtherDevice(old as Invoice, {}), id: "x" }).success)
  })
})

describe("downloading", () => {
  it("adds, updates and removes invoices changed on another device", () => {
    store().openBackup("mom")
    const kept = save("Tenant A")
    const removed = save("Tenant B")
    uploadAll()
    store().finishBackup(
      [],
      [
        fromOtherDevice(kept, { guestName: "Tenant A2", createdAt: LATER }),
        fromOtherDevice(kept, { id: "new", guestName: "Tenant C", createdAt: LATER }),
        { id: removed.id, changedAt: LATER, invoice: null },
      ],
      null,
    )
    assert.deepEqual(names(), ["Tenant A2", "Tenant C"])
  })

  it("doesn't undo a later change made here", () => {
    store().openBackup("mom")
    const invoice = save("Tenant A")
    const older = "2020-01-01T00:00:00.000Z"
    store().finishBackup([], [{ id: invoice.id, changedAt: older, invoice: null }], null)
    assert.deepEqual(names(), ["Tenant A"])
    assert.deepEqual(pendingIds(), [invoice.id])
  })

  it("moves a new device's first invoice number past the restored ones", () => {
    const earlier = save("Tenant A")
    useInvoiceStore.setState(useInvoiceStore.getInitialState(), true)
    store().openBackup("mom")
    store().finishBackup([], [fromOtherDevice(earlier, {})], null)
    assert.equal(store().draft.invoiceNumber, "#0002")
  })
})

describe("two accounts on one device", () => {
  it("keeps each account's invoices apart and brings them back", () => {
    store().openBackup("mom")
    save("Mom's tenant")
    store().openBackup("other")
    assert.deepEqual(names(), [])
    assert.equal(store().draft.guestName, "")
    save("Other tenant")
    store().openBackup("mom")
    assert.deepEqual(names(), ["Mom's tenant"])
    assert.equal(pendingIds().length, 1)
  })

  it("shows invoices from before backups to whoever signs in", () => {
    save("Mom's tenant")
    store().openBackup("tester")
    save("Test tenant")
    store().openBackup("mom")
    assert.deepEqual(names(), ["Mom's tenant"])
    assert.equal(pendingIds().length, 1)
  })
})

describe("invoices made from a room", () => {
  it("stay linked to the room until another bill is typed over them", () => {
    store().startRoomInvoice({
      source: { invoiceRecordId: "record", roomId: "room" },
      roomNumber: "101",
      guestName: "Tenant A",
      rentUsd: 150,
      previousMeter: { water: 1, electric: 1 },
      recentMeter: { water: 1, electric: 1 },
    })
    assert.equal(store().saveInvoice().source?.invoiceRecordId, "record")
    store().updateDraft({ guestName: "Tenant B" })
    assert.equal(store().saveInvoice().source, undefined)
  })
})
