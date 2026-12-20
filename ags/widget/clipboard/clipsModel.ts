// What `cliphist list` says about each entry. Pure (no GTK) so it can be unit tested.

// text longer than this is cut in the list; its real length isn't known
export const CUT = 2000

export type Clip = {
  id: string
  line: string // the raw list line, which is what `cliphist delete` takes
  name: string
  about: string // "Text · 72 characters", "Image · PNG · 1920 × 1080"
  find: string // what a search looks in, lower case
  kind: "text" | "link" | "image" | "binary"
}

// cliphist previews binary entries as "[[ binary data 120 KiB png 1670x183 ]]"
const BINARY = /^\[\[ binary data (.*?)\s*\]\]$/
const IMAGE = /^(.+?) (png|jpe?g|bmp|webp|gif) (\d+)x(\d+)$/i
const LINK = /^https?:\/\/\S+$/i

function parseLine(line: string): Clip {
  const tab = line.indexOf("\t")
  const id = line.slice(0, tab)
  const text = line.slice(tab + 1).replace(/\s+/g, " ").trim()
  const make = (kind: Clip["kind"], name: string, about: string, find = `${name} ${about}`): Clip =>
    ({ id, line, name, about, kind, find: find.toLowerCase() })

  const bin = text.match(BINARY)
  const img = bin?.[1].match(IMAGE)
  if (img) return make("image", "Image", `Image · ${img[2].toUpperCase()} · ${img[3]} × ${img[4]} · ${img[1]}`, `image ${img[2]} ${img[3]}x${img[4]}`)
  if (bin) return make("binary", "Binary data", ["Data", bin[1]].filter(Boolean).join(" · "))
  if (LINK.test(text)) return make("link", text, "Link", text)
  const n = text.length
  const size = n >= CUT ? `over ${CUT.toLocaleString("en")} characters` : n === 1 ? "1 character" : `${n} characters`
  // a row shows one line of it: the rest would only cost layout time
  return make("text", text.length > 160 ? text.slice(0, 160) + "…" : text || "Blank text", `Text · ${size}`, text)
}

export const parseClips = (out: string): Clip[] => out.split("\n").filter((l) => l.includes("\t")).map(parseLine)

// every word somewhere in it; newest first, as listed
export function findClips(clips: Clip[], q: string, max: number): { hits: Clip[]; total: number } {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const hits: Clip[] = []
  let total = 0
  for (const c of clips) {
    if (!words.every((w) => c.find.includes(w))) continue
    total++
    if (hits.length < max) hits.push(c)
  }
  return { hits, total }
}
