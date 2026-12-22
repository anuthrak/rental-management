// KHQR is Cambodia's shared payment QR code. Its text is a row of fields,
// each written as a two-digit tag, a two-digit length and the value, and it
// ends with a checksum of everything before it.

export type KhqrResult =
  | { ok: true; payload: string; name: string }
  | { ok: false; reason: "not-khqr" | "one-time" }

function readFields(payload: string): Map<string, string> | null {
  const fields = new Map<string, string>()
  let position = 0
  while (position < payload.length) {
    const header = /^(\d{2})(\d{2})$/.exec(payload.slice(position, position + 4))
    if (!header) return null
    const end = position + 4 + Number(header[2])
    if (end > payload.length) return null
    fields.set(header[1], payload.slice(position + 4, end))
    position = end
  }
  return fields
}

// CRC-16/CCITT-FALSE, as the KHQR standard uses.
export function khqrChecksum(text: string): string {
  let crc = 0xffff
  for (const byte of new TextEncoder().encode(text)) {
    crc ^= byte << 8
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0")
}

// Accepts only a payment code that can go on every receipt. A code made for
// one payment carries an amount or expires, so a tenant couldn't use it later.
export function parseKhqr(text: string): KhqrResult {
  const payload = text.trim()
  const fields = readFields(payload)
  const name = fields?.get("59")?.trim()
  if (
    !fields ||
    !name ||
    fields.get("00") !== "01" ||
    fields.get("58") !== "KH" ||
    fields.get("63")?.toUpperCase() !== khqrChecksum(payload.slice(0, -4))
  ) {
    return { ok: false, reason: "not-khqr" }
  }
  if (fields.get("01") === "12" || fields.has("54")) return { ok: false, reason: "one-time" }
  return { ok: true, payload, name }
}
