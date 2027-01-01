// What awww says it shows (`awww query`, its cache files), for backdrop.ts. Pure: no GI imports, so node --test can run it.

export type AwwwOutput = { name: string; width: number; height: number; scale: number; image: string | null }

// `awww query`: "eDP-1: 1600x900, scale: 1.2, currently displaying: image: /path/to.jpg"
export function parseAwwwQuery(text: string): AwwwOutput[] {
  const out: AwwwOutput[] = []
  for (const line of text.split("\n")) {
    const m = /^:?\s*([^:\s]+): (\d+)x(\d+), scale: ([\d.]+), currently displaying: (.*)$/.exec(line.trim())
    if (!m) continue
    const img = /^image: (.+)$/.exec(m[5])
    out.push({ name: m[1], width: +m[2], height: +m[3], scale: +m[4], image: img ? img[1] : null })
  }
  return out
}

// awww's real_dim (common/src/ipc/types.rs Scale::mul_dim): fractional scales are in 120ths
export function physicalDim(width: number, height: number, scale: number): [number, number] {
  if (Number.isInteger(scale)) return [width * scale, height * scale]
  const f = Math.round(scale * 120)
  return [Math.floor((width * f + 60) / 120), Math.floor((height * f + 60) / 120)]
}

export type AwwwCache = { resize: string; gravity: string; filter: string; image: string }

// ~/.cache/awww/<version>/<output>: entries "namespace\0resize[:gravity]\0filter\0path", \0-joined.
// Returns the default ("") namespace's entry.
export function parseAwwwCache(data: string, namespace = ""): AwwwCache | null {
  const parts = data.split("\0")
  for (let i = 0; i + 3 < parts.length; i += 4) {
    if (parts[i] !== namespace) continue
    const [resize, gravity = "center"] = parts[i + 1].split(":")
    return { resize, gravity, filter: parts[i + 2], image: parts[i + 3] }
  }
  return null
}

/** How long until a transition that began `age` ms ago has finished drawing. */
export const settleDelay = (age: number, transition: number, margin: number) => Math.max(0, transition + margin - age)
