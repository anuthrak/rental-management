import { useMemo } from "react"
import { create } from "qrcode"

// Drawn from the code's text rather than from the uploaded picture. It stays
// sharp at any size and has no logo over it, so it still scans after a chat
// app has compressed the receipt.
export function PaymentQrCode({ payload, className }: { payload: string; className?: string }) {
  const { size, path } = useMemo(() => {
    const { modules } = create(payload, { errorCorrectionLevel: "L" })
    let path = ""
    for (let y = 0; y < modules.size; y++) {
      for (let x = 0; x < modules.size; x++) {
        if (modules.get(y, x)) path += `M${x} ${y}h1v1h-1z`
      }
    }
    return { size: modules.size, path }
  }, [payload])

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className={className}
      aria-hidden
    >
      <path d={path} fill="#000000" />
    </svg>
  )
}
