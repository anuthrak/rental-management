// Tries more than one size, because a code that fills a large photo and a
// small code in a screenshot are each found at a different scale.
const LONGEST_SIDES = [1000, 1600, 600, 2400]

// The text of the QR code in a picture, or null when none can be read. The
// picture itself never leaves the device.
export async function readQrFromImage(file: File): Promise<string | null> {
  const { default: jsQR } = await import("jsqr")
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()

    const canvas = document.createElement("canvas")
    const context = canvas.getContext("2d", { willReadFrequently: true })
    if (!context) return null
    for (const side of LONGEST_SIDES) {
      const scale = Math.min(1, side / Math.max(image.naturalWidth, image.naturalHeight))
      canvas.width = Math.round(image.naturalWidth * scale)
      canvas.height = Math.round(image.naturalHeight * scale)
      // A transparent background would otherwise read as black.
      context.fillStyle = "#ffffff"
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height)
      const found = jsQR(data, width, height)
      if (found?.data) return found.data
    }
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}
