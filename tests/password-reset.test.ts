import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { getReset, isResetCode } from "@/lib/auth/password-reset"

describe("password reset", () => {
  it("is off without an email and a long enough code", () => {
    assert.equal(getReset({}), null)
    assert.equal(getReset({ PASSWORD_RESET_EMAIL: "a@example.com" }), null)
    assert.equal(getReset({ PASSWORD_RESET_CODE: "a-long-enough-code" }), null)
    assert.equal(
      getReset({ PASSWORD_RESET_EMAIL: "a@example.com", PASSWORD_RESET_CODE: "short" }),
      null,
    )
  })

  it("reads the email and code", () => {
    assert.deepEqual(
      getReset({ PASSWORD_RESET_EMAIL: " A@Example.com ", PASSWORD_RESET_CODE: "a-long-enough-code\n" }),
      { email: "a@example.com", code: "a-long-enough-code" },
    )
  })

  it("accepts only the exact code", () => {
    assert.equal(isResetCode(" a-long-enough-code ", "a-long-enough-code"), true)
    assert.equal(isResetCode("a-long-enough-cod", "a-long-enough-code"), false)
    assert.equal(isResetCode("", "a-long-enough-code"), false)
  })
})
