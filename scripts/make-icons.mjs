// Generates build/icon.ico (16-256 px) and build/icon.png (512 px) for the
// installer, taskbar and window. No dependencies: it draws the Claudium mark
// directly (same shapes as src/renderer/shared/logo.svg, 256x256 viewBox) with
// 4x4 supersampling, then writes PNG (node:zlib) and ICO (PNG-compressed entries).
//
//   npm run icons
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'build')
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256]
const PNG_SIZE = 512

// ---- the mark (keep in sync with logo.svg) ---------------------------------
const C = 128
const ORB_R = 120
const RING_R = 64
const RING_HALF_WIDTH = 14
const RING_CX = 176 - Math.sqrt(RING_R ** 2 - 44 ** 2) // circle through (176,84) and (176,172)
const GAP_ANGLE = Math.atan2(44, 176 - RING_CX) // the "C" is open between -GAP and +GAP
const DOT_R = 22
const G0 = [44, 32] // gradient start/end (objectBoundingBox 0.15,0.1 -> 0.85,0.95)
const G1 = [212, 236]
const TOP = [0xee, 0x9c, 0x7c]
const BOTTOM = [0xc1, 0x5f, 0x3c]
const WHITE = [255, 255, 255]
const DOT = [0xfc, 0xee, 0xe7]

/** Colour of the mark at a point in 256-space, or null if transparent. */
function sample(x, y) {
  if ((x - C) ** 2 + (y - C) ** 2 > ORB_R ** 2) return null
  if ((x - C) ** 2 + (y - C) ** 2 <= DOT_R ** 2) return DOT
  const d = Math.hypot(x - RING_CX, y - C)
  const angle = Math.atan2(y - C, x - RING_CX)
  const onArc = Math.abs(d - RING_R) <= RING_HALF_WIDTH && Math.abs(angle) >= GAP_ANGLE
  const capA = Math.hypot(x - 176, y - 84) <= RING_HALF_WIDTH
  const capB = Math.hypot(x - 176, y - 172) <= RING_HALF_WIDTH
  if (onArc || capA || capB) return WHITE
  const dx = G1[0] - G0[0]
  const dy = G1[1] - G0[1]
  const t = Math.min(1, Math.max(0, ((x - G0[0]) * dx + (y - G0[1]) * dy) / (dx * dx + dy * dy)))
  return TOP.map((v, i) => v + (BOTTOM[i] - v) * t)
}

function render(size) {
  const ss = 4
  const px = new Uint8Array(size * size * 4)
  for (let py = 0; py < size; py++) {
    for (let pxl = 0; pxl < size; pxl++) {
      let r = 0, g = 0, b = 0, a = 0
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const col = sample(((pxl + (sx + 0.5) / ss) / size) * 256, ((py + (sy + 0.5) / ss) / size) * 256)
          if (!col) continue
          r += col[0]; g += col[1]; b += col[2]; a++
        }
      }
      const i = (py * size + pxl) * 4
      if (a) {
        px[i] = Math.round(r / a); px[i + 1] = Math.round(g / a); px[i + 2] = Math.round(b / a)
        px[i + 3] = Math.round((a / (ss * ss)) * 255)
      }
    }
  }
  return px
}

// ---- PNG / ICO encoding ---------------------------------------------------
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(buf) {
  let c = 0xffffffff
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1))
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0 // filter: none
    Buffer.from(rgba.buffer, y * size * 4, size * 4).copy(raw, y * (size * 4 + 1) + 1)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ])
}
function ico(images) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2) // icon
  header.writeUInt16LE(images.length, 4)
  const entries = []
  let offset = 6 + 16 * images.length
  for (const { size, data } of images) {
    const e = Buffer.alloc(16)
    e[0] = size >= 256 ? 0 : size
    e[1] = size >= 256 ? 0 : size
    e.writeUInt16LE(1, 4) // planes
    e.writeUInt16LE(32, 6) // bits per pixel
    e.writeUInt32LE(data.length, 8)
    e.writeUInt32LE(offset, 12)
    entries.push(e)
    offset += data.length
  }
  return Buffer.concat([header, ...entries, ...images.map((i) => i.data)])
}

mkdirSync(OUT, { recursive: true })
const images = ICO_SIZES.map((size) => ({ size, data: png(size, render(size)) }))
writeFileSync(join(OUT, 'icon.ico'), ico(images))
writeFileSync(join(OUT, 'icon.png'), png(PNG_SIZE, render(PNG_SIZE)))
console.log(`wrote build/icon.ico (${ICO_SIZES.join(', ')} px) and build/icon.png (${PNG_SIZE} px)`)
