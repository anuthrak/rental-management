import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { DEFAULT_INVOICE_NOTES, splitNotes } from "@/lib/invoice-notes"
import { khqrChecksum, parseKhqr } from "@/lib/khqr"

const field = (tag: string, value: string) => `${tag}${String(value.length).padStart(2, "0")}${value}`

function makeCode(changes: Record<string, string | null> = {}): string {
  const fields: Record<string, string | null> = {
    "00": "01",
    "01": "11",
    "29": field("00", "example@bank"),
    "52": "5999",
    "53": "116",
    "54": null,
    "58": "KH",
    "59": "TEST OWNER",
    "60": "Phnom Penh",
    ...changes,
  }
  const body = Object.keys(fields)
    .sort()
    .filter((tag) => fields[tag] !== null)
    .map((tag) => field(tag, fields[tag]!))
    .join("")
  return `${body}6304${khqrChecksum(`${body}6304`)}`
}

describe("payment QR codes", () => {
  it("uses the standard checksum", () => {
    assert.equal(khqrChecksum("123456789"), "29B1")
  })

  it("accepts an account's own code and reads who it pays", () => {
    const code = makeCode()
    assert.deepEqual(parseKhqr(`${code}\n`), { ok: true, payload: code, name: "TEST OWNER" })
  })

  it("refuses a code with a changed character", () => {
    const code = makeCode().replace("example@bank", "exbmple@bank")
    assert.deepEqual(parseKhqr(code), { ok: false, reason: "not-khqr" })
  })

  it("refuses other QR codes", () => {
    for (const text of ["", "https://example.com", "12345678", makeCode({ "58": "TH" }), makeCode({ "59": null })]) {
      assert.deepEqual(parseKhqr(text), { ok: false, reason: "not-khqr" })
    }
  })

  it("refuses a code made for one payment", () => {
    const oneTime: Record<string, string>[] = [{ "01": "12" }, { "54": "10.00" }]
    for (const changes of oneTime) {
      assert.deepEqual(parseKhqr(makeCode(changes)), { ok: false, reason: "one-time" })
    }
  })
})

describe("receipt notes", () => {
  it("separates the rules from the closing line", () => {
    const lines = splitNotes(DEFAULT_INVOICE_NOTES.km)
    assert.deepEqual(lines.map((l) => l.bullet), [true, true, true, true, true, true, false])
    assert.ok(lines.every((l) => !l.text.startsWith("-")))
  })

  it("keeps plain text and skips empty lines", () => {
    assert.deepEqual(splitNotes("Pay by the 5th\n\n- No smoking\n"), [
      { bullet: false, text: "Pay by the 5th" },
      { bullet: true, text: "No smoking" },
    ])
    assert.deepEqual(splitNotes(""), [])
  })
})
