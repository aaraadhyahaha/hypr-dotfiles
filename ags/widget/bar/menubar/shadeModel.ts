// How dark the shade behind the menu bar must be. Pure (no GTK) so it can be unit tested.
// The ink is always white. The shade gives it WCAG's 3:1 for bold and large marks; the soft shadow under
// each letter and icon (_menubar.scss) does the rest, so the shade itself can stay almost unseen.

export type Rgb = [number, number, number]

const CONTRAST = 3
const STEPS = 50 // alpha moves in 2% steps, as in the prototype

const linear = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
export const luminance = ([r, g, b]: Rgb) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)

/** White's contrast on `c` under black at `alpha`. */
export const whiteContrast = (c: Rgb, alpha: number) =>
  1.05 / (luminance([c[0] * (1 - alpha), c[1] * (1 - alpha), c[2] * (1 - alpha)]) + 0.05)

/** The thinnest alpha that reads on every colour. */
export function shadeAlpha(colours: Rgb[]): number {
  let n = 0
  while (n < STEPS && colours.some((c) => whiteContrast(c, n / STEPS) < CONTRAST)) n++
  return n / STEPS
}

/** Readable on anything, for when the wallpaper isn't known. */
export const SAFE_ALPHA = shadeAlpha([[255, 255, 255]])

export const GLW_HEADER = 12

/** A `.glw` file's header: "GLW1", u32le width, u32le height; RGBA8 rows follow. null: not such a file. */
export function parseGlwHeader(b: Uint8Array): { width: number; height: number } | null {
  if (b.length < GLW_HEADER || String.fromCharCode(b[0], b[1], b[2], b[3]) !== "GLW1") return null
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const width = view.getUint32(4, true), height = view.getUint32(8, true)
  return width && height ? { width, height } : null
}

/** The mean colour of `cols` equal columns over `rows` RGBA8 rows. Throws if `px` is too short. */
export function columnMeans(px: Uint8Array, width: number, rows: number, cols = 24): Rgb[] {
  if (px.length < width * rows * 4) throw new Error(`wallpaper file too short: ${px.length} bytes`)
  const n = Math.min(cols, width)
  return Array.from({ length: n }, (_, i) => {
    const from = Math.floor((i * width) / n), to = Math.floor(((i + 1) * width) / n)
    let r = 0, g = 0, b = 0
    for (let y = 0; y < rows; y++)
      for (let p = (y * width + from) * 4, end = (y * width + to) * 4; p < end; p += 4) {
        r += px[p]
        g += px[p + 1]
        b += px[p + 2]
      }
    const count = (to - from) * rows
    return [r / count, g / count, b / count]
  })
}

export type LumGrid = { cols: number; rows: number; cells: number[] } // mean luminance, row by row

/** Mean luminance of the cells a rect touches; `w`, `h`: the monitor in the rect's px. null rect: the whole wallpaper. */
export function gridLuminance(g: LumGrid, r: { x: number; y: number; w: number; h: number } | null, w: number, h: number): number {
  const clamp = (v: number, n: number) => Math.max(0, Math.min(n - 1, v))
  const all = !r || r.w <= 0 || r.h <= 0
  const x0 = all ? 0 : clamp(Math.floor((r.x / w) * g.cols), g.cols)
  const x1 = all ? g.cols - 1 : clamp(Math.ceil(((r.x + r.w) / w) * g.cols) - 1, g.cols)
  const y0 = all ? 0 : clamp(Math.floor((r.y / h) * g.rows), g.rows)
  const y1 = all ? g.rows - 1 : clamp(Math.ceil(((r.y + r.h) / h) * g.rows) - 1, g.rows)
  let sum = 0, n = 0
  for (let y = y0; y <= Math.max(y0, y1); y++)
    for (let x = x0; x <= Math.max(x0, x1); x++, n++) sum += g.cells[y * g.cols + x]
  return sum / n
}
