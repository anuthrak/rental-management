import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { presetFor } from "@/lib/payment-preset"

const env = {
  PAYMENT_QR_EMAIL: " Owner@Example.com ",
  PAYMENT_QR_TEXT: "code",
  PAYMENT_QR_ACCOUNT_KHR: "111 222 333",
}

describe("presetFor", () => {
  it("gives the code to its own account only", () => {
    assert.deepEqual(presetFor("owner@example.com", env), {
      paymentQr: "code",
      paymentAccountKhr: "111 222 333",
      paymentAccountUsd: null,
    })
    assert.equal(presetFor("someone@example.com", env), null)
  })

  it("gives nothing when no account is named", () => {
    assert.equal(presetFor("owner@example.com", { PAYMENT_QR_TEXT: "code" }), null)
    assert.equal(presetFor("", { PAYMENT_QR_EMAIL: " ", PAYMENT_QR_TEXT: "code" }), null)
  })
})
