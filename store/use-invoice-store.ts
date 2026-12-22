"use client"

import { create } from "zustand"
import { persist } from "zustand/middleware"

import type { Currency, Invoice, Language, LineItem, Unit } from "@/lib/types"
import {
  BACKUP_BATCH_SIZE,
  EMPTY_BACKUP,
  mergeInvoiceChanges,
  type BackupCursor,
  type BackupState,
  type InvoiceChange,
} from "@/lib/invoice-backup"
import type { MeterValues } from "@/lib/meter"
import { invoiceSchema, meterUsage } from "@/lib/types"
import { firstOfMonthDateOnly, todayDateOnly } from "@/lib/date"
import { formatInvoiceNumber, nextInvoiceNumber } from "@/lib/invoice-number"
import { DEFAULT_INVOICE_CATEGORIES, defaultCategoryLineItem } from "@/lib/categories"
import { DEFAULT_INVOICE_NOTES } from "@/lib/invoice-notes"
import {
  ELECTRIC_RATE_USD,
  SECURITY_FEE_AMOUNT,
  SECURITY_FEE_ID,
  WATER_RATE_USD,
  usdToKhr,
} from "@/lib/calc"

// Utility rates are authored in USD; when the invoice currency is KHR,
// water/electric line items must carry their rate in KHR too so they sum
// correctly alongside manually-entered (already-in-currency) line items.
function scaledRate(rateUsd: number, currency: Currency): number {
  return currency === "KHR" ? usdToKhr(rateUsd) : rateUsd
}

function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID()
  }
  return Math.random().toString(36).slice(2) + Date.now().toString(36)
}

export type Draft = Omit<Invoice, "createdAt">

// What a fresh draft starts with. The signed-in account's saved values
// replace the stock ones once the invoice page has loaded them.
interface DraftDefaults {
  waterRateUsd: number
  electricRateUsd: number
  // null = nothing saved, so use the stock notes for the draft's language.
  notes: string | null
}

const STOCK_DEFAULTS: DraftDefaults = {
  waterRateUsd: WATER_RATE_USD,
  electricRateUsd: ELECTRIC_RATE_USD,
  notes: null,
}

// Whether two versions of an invoice bill the same person for the same room
// and month. When they don't, saving one must never replace the other.
function isSameBill(a: Draft, b: Draft): boolean {
  return (
    a.guestName.trim() === b.guestName.trim() &&
    a.roomNumber.trim() === b.roomNumber.trim() &&
    a.dateIn.slice(0, 7) === b.dateIn.slice(0, 7)
  )
}

export function newLineItem(partial?: Partial<LineItem>): LineItem {
  return {
    id: uid(),
    label: "",
    quantity: 1,
    unit: "unit",
    rate: 0,
    ...partial,
  }
}

// Every new draft starts pre-loaded with the full default category set
// (Room Rate, Deposit, Water, Electricity, Waste, Sanitation, WiFi, Security
// Fee) so the user doesn't have to click quick-add for any of them — they
// can still delete a row they don't need, and quick-add remains there to
// re-add it or add extras. Sourced from the canonical category list
// (lib/categories.ts) so labels/units/rates stay in sync with the quick-add
// presets in LineItemTable and the room-drawer's generate-invoice flow.
function defaultLineItems(
  language: Language,
  currency: Currency,
  defaults: DraftDefaults,
): LineItem[] {
  return DEFAULT_INVOICE_CATEGORIES.map((category) => {
    const item = newLineItem(defaultCategoryLineItem(category, language))
    if (item.unit === "m³") return { ...item, rate: scaledRate(defaults.waterRateUsd, currency) }
    if (item.unit === "kW") return { ...item, rate: scaledRate(defaults.electricRateUsd, currency) }
    if (item.id === SECURITY_FEE_ID) return { ...item, rate: scaledRate(item.rate, currency) }
    return item
  })
}

function makeDraft(
  invoiceNumber = formatInvoiceNumber(1),
  language: Language = "en",
  currency: Currency = "USD",
  defaults: DraftDefaults = STOCK_DEFAULTS,
): Draft {
  return {
    id: uid(),
    invoiceNumber,
    companyName: "Riverside Apartments",
    companyAddress: "42 Riverside Rd, Nairobi",
    roomNumber: "",
    guestName: "",
    nationalId: "",
    dateIn: firstOfMonthDateOnly(),
    dateOut: todayDateOnly(),
    currency,
    language,
    lineItems: defaultLineItems(language, currency, defaults),
    notes: defaults.notes ?? DEFAULT_INVOICE_NOTES[language],
    waterRateUsd: defaults.waterRateUsd,
    electricRateUsd: defaults.electricRateUsd,
  }
}

// What another account left behind when a different one signed in on this
// device. It comes back when that account does.
type StashedAccount = { backup: BackupState; savedInvoices: Invoice[]; draft: Draft }

interface RoomInvoiceInput {
  source: NonNullable<Invoice["source"]>
  roomNumber: string
  guestName: string
  rentUsd: number
  previousMeter: MeterValues
  recentMeter: MeterValues
}

// Before anyone has signed in there is nowhere to send a change; openBackup
// queues everything on the device when someone does.
function queueChange(backup: BackupState, id: string, changedAt: string): BackupState {
  if (!backup.accountId) return backup
  return { ...backup, pending: { ...backup.pending, [id]: changedAt } }
}

interface InvoiceState {
  draft: Draft
  savedInvoices: Invoice[]
  // Not persisted: re-read from the account on every visit.
  draftDefaults: DraftDefaults
  errors: Record<string, string>
  hasHydrated: boolean
  backup: BackupState
  otherAccounts: Record<string, StashedAccount>
  // Saved before backups existed, when nothing recorded whose they were.
  // Every account that signs in on this device keeps seeing them.
  unownedIds: string[]
  openBackup: (accountId: string) => void
  changesToBackUp: () => InvoiceChange[]
  finishBackup: (stored: InvoiceChange[], received: InvoiceChange[], cursor: BackupCursor | null) => void
  setHasHydrated: (v: boolean) => void
  validateDraft: () => boolean
  clearErrors: () => void
  updateDraft: (patch: Partial<Draft>) => void
  addLineItem: (partial?: Partial<LineItem>) => void
  updateLineItem: (id: string, patch: Partial<LineItem>) => void
  removeLineItem: (id: string) => void
  moveLineItem: (fromIndex: number, toIndex: number) => void
  toggleSecurityFee: (label: string) => void
  applyAccountNoteTemplate: (template: string) => void
  applyAccountRates: (waterRateUsd: number, electricRateUsd: number) => void
  resetDraft: () => void
  startRoomInvoice: (room: RoomInvoiceInput) => void
  saveInvoice: () => Invoice
  loadInvoice: (id: string) => void
  deleteInvoice: (id: string) => void
}

export const useInvoiceStore = create<InvoiceState>()(
  persist(
    (set, get) => ({
      draft: makeDraft(),
      savedInvoices: [],
      draftDefaults: STOCK_DEFAULTS,
      errors: {},
      hasHydrated: false,
      backup: EMPTY_BACKUP,
      otherAccounts: {},
      unownedIds: [],
      // Points the saved invoices at the signed-in account. Whatever is on the
      // device the first time is queued for upload.
      openBackup: (accountId) =>
        set((s) => {
          if (s.backup.accountId === accountId) return s
          const queueAll = (invoices: Invoice[]): BackupState => ({
            accountId,
            pending: Object.fromEntries(invoices.map((i) => [i.id, i.createdAt])),
            cursor: null,
          })
          if (!s.backup.accountId) {
            return {
              backup: queueAll(s.savedInvoices),
              unownedIds: s.savedInvoices.map((i) => i.id),
            }
          }

          const { [accountId]: returning, ...otherAccounts } = s.otherAccounts
          otherAccounts[s.backup.accountId] = {
            backup: s.backup,
            savedInvoices: s.savedInvoices,
            draft: s.draft,
          }
          if (returning) return { ...returning, otherAccounts, errors: {} }
          const savedInvoices = s.savedInvoices.filter((i) => s.unownedIds.includes(i.id))
          return {
            otherAccounts,
            savedInvoices,
            backup: queueAll(savedInvoices),
            errors: {},
            draft: makeDraft(
              nextInvoiceNumber(savedInvoices),
              s.draft.language,
              s.draft.currency,
              s.draftDefaults,
            ),
          }
        }),
      changesToBackUp: () => {
        const { backup, savedInvoices } = get()
        return Object.entries(backup.pending)
          .slice(0, BACKUP_BATCH_SIZE)
          .map(([id, changedAt]) => ({
            id,
            changedAt,
            invoice: savedInvoices.find((i) => i.id === id) ?? null,
          }))
      },
      finishBackup: (stored, received, cursor) =>
        set((s) => {
          const waiting = { ...s.backup.pending }
          for (const { id, changedAt } of stored) {
            // Saved again during the upload: that version still has to go up.
            if (waiting[id] === changedAt) delete waiting[id]
          }
          const { saved, pending, added } = mergeInvoiceChanges(s.savedInvoices, waiting, received)
          // A new device starts at #0001 before the earlier invoices arrive.
          const numberTaken =
            !saved.some((i) => i.id === s.draft.id) &&
            added.some((i) => i.invoiceNumber === s.draft.invoiceNumber)
          return {
            savedInvoices: saved,
            backup: { ...s.backup, pending, cursor },
            ...(numberTaken && {
              draft: { ...s.draft, invoiceNumber: nextInvoiceNumber(saved) },
            }),
          }
        }),
      setHasHydrated: (v) => set({ hasHydrated: v }),
      validateDraft: () => {
        const { draft } = get()
        const result = invoiceSchema.safeParse({
          ...draft,
          createdAt: new Date().toISOString(),
        })
        if (result.success) {
          set({ errors: {} })
          return true
        }
        const errors: Record<string, string> = {}
        for (const issue of result.error.issues) {
          const key = issue.path.join(".")
          if (!errors[key]) errors[key] = issue.message
        }
        set({ errors })
        return false
      },
      clearErrors: () => set({ errors: {} }),
      updateDraft: (patch) =>
        set((s) => {
          const nextDraft = { ...s.draft, ...patch }
          if (patch.currency && patch.currency !== s.draft.currency) {
            nextDraft.lineItems = nextDraft.lineItems.map((item) => {
              if (item.unit === "m³") {
                return { ...item, rate: scaledRate(nextDraft.waterRateUsd, nextDraft.currency) }
              }
              if (item.unit === "kW") {
                return { ...item, rate: scaledRate(nextDraft.electricRateUsd, nextDraft.currency) }
              }
              if (
                item.id === SECURITY_FEE_ID &&
                item.rate === scaledRate(SECURITY_FEE_AMOUNT, s.draft.currency)
              ) {
                return { ...item, rate: scaledRate(SECURITY_FEE_AMOUNT, nextDraft.currency) }
              }
              return item
            })
          }
          return { draft: nextDraft, errors: {} }
        }),
      addLineItem: (partial) =>
        set((s) => {
          let init = partial
          if (partial?.unit === "m³" && partial.rate === undefined) {
            init = { ...partial, rate: scaledRate(s.draft.waterRateUsd, s.draft.currency) }
          } else if (partial?.unit === "kW" && partial.rate === undefined) {
            init = { ...partial, rate: scaledRate(s.draft.electricRateUsd, s.draft.currency) }
          }
          return {
            errors: {},
            draft: {
              ...s.draft,
              lineItems: [...s.draft.lineItems, newLineItem(init)],
            },
          }
        }),
      updateLineItem: (id, patch) =>
        set((s) => {
          let nextPatch = patch
          if (patch.unit === "m³" && patch.rate === undefined) {
            nextPatch = { ...patch, rate: scaledRate(s.draft.waterRateUsd, s.draft.currency) }
          } else if (patch.unit === "kW" && patch.rate === undefined) {
            nextPatch = { ...patch, rate: scaledRate(s.draft.electricRateUsd, s.draft.currency) }
          }
          if (nextPatch.previousMeter !== undefined || nextPatch.recentMeter !== undefined) {
            const current = s.draft.lineItems.find((item) => item.id === id)
            const previousMeter = nextPatch.previousMeter ?? current?.previousMeter ?? 0
            const recentMeter = nextPatch.recentMeter ?? current?.recentMeter ?? 0
            nextPatch = { ...nextPatch, quantity: meterUsage(recentMeter, previousMeter) }
          }
          return {
            errors: {},
            draft: {
              ...s.draft,
              lineItems: s.draft.lineItems.map((item) =>
                item.id === id ? { ...item, ...nextPatch } : item,
              ),
            },
          }
        }),
      removeLineItem: (id) =>
        set((s) => ({
          errors: {},
          draft: {
            ...s.draft,
            lineItems: s.draft.lineItems.filter((item) => item.id !== id),
          },
        })),
      moveLineItem: (fromIndex, toIndex) =>
        set((s) => {
          const items = [...s.draft.lineItems]
          if (
            fromIndex < 0 ||
            fromIndex >= items.length ||
            toIndex < 0 ||
            toIndex >= items.length
          ) {
            return s
          }
          const [moved] = items.splice(fromIndex, 1)
          items.splice(toIndex, 0, moved)
          return { draft: { ...s.draft, lineItems: items } }
        }),
      toggleSecurityFee: (label) =>
        set((s) => {
          const exists = s.draft.lineItems.some((item) => item.id === SECURITY_FEE_ID)
          return {
            errors: {},
            draft: {
              ...s.draft,
              lineItems: exists
                ? s.draft.lineItems.filter((item) => item.id !== SECURITY_FEE_ID)
                : [
                    ...s.draft.lineItems,
                    {
                      id: SECURITY_FEE_ID,
                      label,
                      quantity: 1,
                      unit: "$" as Unit,
                      rate: scaledRate(SECURITY_FEE_AMOUNT, s.draft.currency),
                    },
                  ],
            },
          }
        }),
      // Called once the invoice page knows the signed-in account's saved
      // note template (fetched server-side — see app/invoice/page.tsx).
      // Only applies it while the draft's notes still match one of the
      // built-in stock defaults, so it can safely run on every mount
      // without ever overwriting text the user actually typed.
      applyAccountNoteTemplate: (template) =>
        set((s) => {
          const draftDefaults = { ...s.draftDefaults, notes: template }
          const isStockDefault = Object.values(DEFAULT_INVOICE_NOTES).includes(s.draft.notes)
          if (!isStockDefault || s.draft.notes === template) return { draftDefaults }
          return { draftDefaults, draft: { ...s.draft, notes: template } }
        }),
      // Mirrors applyAccountNoteTemplate's guard exactly: only overwrites
      // while the draft's rates still match the built-in stock defaults, so
      // it can safely run on every mount without ever clobbering a rate the
      // user already edited by hand. Also rescales any already-added m³/kW
      // line item still sitting at the old stock rate, so quick-add rows
      // added before this effect ran pick up the fix too (mirrors
      // updateDraft's currency-switch rescale branch).
      applyAccountRates: (waterRateUsd, electricRateUsd) =>
        set((s) => {
          const draftDefaults = { ...s.draftDefaults, waterRateUsd, electricRateUsd }
          const isStockWater = s.draft.waterRateUsd === WATER_RATE_USD
          const isStockElectric = s.draft.electricRateUsd === ELECTRIC_RATE_USD
          if (!isStockWater && !isStockElectric) return { draftDefaults }
          const lineItems = s.draft.lineItems.map((item) => {
            if (isStockWater && item.unit === "m³" && item.rate === scaledRate(s.draft.waterRateUsd, s.draft.currency)) {
              return { ...item, rate: scaledRate(waterRateUsd, s.draft.currency) }
            }
            if (isStockElectric && item.unit === "kW" && item.rate === scaledRate(s.draft.electricRateUsd, s.draft.currency)) {
              return { ...item, rate: scaledRate(electricRateUsd, s.draft.currency) }
            }
            return item
          })
          return {
            draftDefaults,
            draft: {
              ...s.draft,
              lineItems,
              waterRateUsd: isStockWater ? waterRateUsd : s.draft.waterRateUsd,
              electricRateUsd: isStockElectric ? electricRateUsd : s.draft.electricRateUsd,
            },
          }
        }),
      resetDraft: () =>
        set((s) => ({
          errors: {},
          draft: {
            ...makeDraft(
              nextInvoiceNumber(s.savedInvoices),
              s.draft.language,
              s.draft.currency,
              s.draftDefaults,
            ),
            companyName: s.draft.companyName,
            companyAddress: s.draft.companyAddress,
          },
        })),
      // Starts a new invoice for a room on the dashboard, with the rent and
      // meter values the app already knows. Rent is agreed in USD, so it is
      // converted along with the rates when invoices are made in riel.
      startRoomInvoice: ({ source, roomNumber, guestName, rentUsd, previousMeter, recentMeter }) => {
        get().resetDraft()
        const metered = (previous: number, recent: number) => ({
          previousMeter: previous,
          recentMeter: recent,
          quantity: meterUsage(recent, previous),
          previousMeterLocked: true,
        })
        set((s) => ({
          draft: {
            ...s.draft,
            source,
            roomNumber,
            guestName,
            // A fresh draft has one line per default category, in order.
            lineItems: s.draft.lineItems.map((item, index) => {
              switch (DEFAULT_INVOICE_CATEGORIES[index]?.id) {
                case "roomRate":
                  return { ...item, rate: scaledRate(rentUsd, s.draft.currency) }
                case "water":
                  return { ...item, ...metered(previousMeter.water, recentMeter.water) }
                case "electricity":
                  return { ...item, ...metered(previousMeter.electric, recentMeter.electric) }
                default:
                  return item
              }
            }),
          },
        }))
      },
      saveInvoice: () => {
        const { savedInvoices } = get()
        let { draft } = get()
        const previous = savedInvoices.find((i) => i.id === draft.id)
        // The draft stays on screen after saving, so it is easy to type the
        // next tenant's details over it. Keep the earlier invoice and save
        // this one as new, with its own number unless one was typed in.
        if (previous && !isSameBill(previous, draft)) {
          draft = {
            ...draft,
            id: uid(),
            // The room's payment record belongs to the earlier invoice.
            source: undefined,
            invoiceNumber:
              draft.invoiceNumber === previous.invoiceNumber
                ? nextInvoiceNumber(savedInvoices)
                : draft.invoiceNumber,
          }
        }
        const saved: Invoice = { ...draft, createdAt: new Date().toISOString() }
        const existingIndex = savedInvoices.findIndex((i) => i.id === draft.id)
        const nextSaved =
          existingIndex >= 0
            ? savedInvoices.map((i, idx) => (idx === existingIndex ? saved : i))
            : [saved, ...savedInvoices]
        // Keep the draft on-screen after saving/sharing (e.g. so the user can
        // export or share right after) — the draft only clears when the user
        // explicitly starts a new invoice.
        set((s) => ({
          draft,
          savedInvoices: nextSaved,
          backup: queueChange(s.backup, saved.id, saved.createdAt),
        }))
        return saved
      },
      loadInvoice: (id) =>
        set((s) => {
          const found = s.savedInvoices.find((i) => i.id === id)
          if (!found) return s
          const { createdAt: _createdAt, ...rest } = found
          // Backfill fields added after this invoice was saved (e.g. an
          // older record predating utility rates) so inputs never mount
          // with an undefined value.
          return { draft: { ...makeDraft(undefined, found.language), ...rest } }
        }),
      deleteInvoice: (id) =>
        set((s) => ({
          savedInvoices: s.savedInvoices.filter((i) => i.id !== id),
          backup: queueChange(s.backup, id, new Date().toISOString()),
        })),
    }),
    {
      name: "rentledger-store",
      partialize: (s) => ({
        draft: s.draft,
        savedInvoices: s.savedInvoices,
        backup: s.backup,
        otherAccounts: s.otherAccounts,
        unownedIds: s.unownedIds,
      }),
      // Backfill any fields added after a user's localStorage snapshot was
      // written (e.g. utility rates) so number inputs never mount with an
      // undefined value — Base UI locks an input's controlled/uncontrolled
      // mode on first render, so an undefined value here can't self-heal.
      merge: (persisted, current) => {
        const persistedState = persisted as Partial<InvoiceState> | undefined
        return {
          ...current,
          ...persistedState,
          draft: { ...makeDraft(), ...persistedState?.draft },
        }
      },
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true)
      },
    },
  ),
)

// True when everything on screen is already in the saved history, so starting
// a new invoice loses nothing.
export function isDraftSaved(draft: Draft, savedInvoices: Invoice[]): boolean {
  const saved = savedInvoices.find((i) => i.id === draft.id)
  if (!saved) return false
  const { createdAt: _createdAt, ...rest } = saved
  const keys = Object.keys(draft) as (keyof Draft)[]
  return keys.every((key) => JSON.stringify(draft[key]) === JSON.stringify(rest[key]))
}

export const UNIT_OPTIONS: Unit[] = ["m³", "kW", "$", "unit", "month"]
