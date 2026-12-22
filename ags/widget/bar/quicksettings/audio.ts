import AstalWp from "gi://AstalWp?version=0.1"

// audio device naming shared by the Control Center panel and the Settings page

export const full = (n: AstalWp.Node) => n.description || n.name || "Unknown"

// ALSA names every port "<card name> <port> (Stereo)": drop the words all of them share
// and the channel suffix, leaving "Speaker", "HDMI / DisplayPort 1 Output", "Digital Microphone"
export function shortNames(nodes: AstalWp.Node[]) {
  const words = nodes.map((n) => full(n).split(" "))
  let k = 0
  if (words.length > 1)
    while (words.every((w) => k < w.length - 1 && w[k] === words[0][k])) k++
  return new Map(
    nodes.map((n, i) => [n, words[i].slice(k).join(" ").replace(/ \((Stereo|Mono)\)$/, "")]),
  )
}

// HDMI / DisplayPort sinks are screens; anything with a headset icon or name is headphones
export function outputIcon(e: AstalWp.Endpoint) {
  const s = `${e.icon} ${e.description} ${e.name}`.toLowerCase()
  if (/hdmi|displayport/.test(s)) return "tv"
  if (/head(set|phone)|bluez/.test(s)) return "headphones"
  return "speaker"
}

export const byName = (l: AstalWp.Endpoint[] | null) => [...(l ?? [])].sort((a, b) => full(a).localeCompare(full(b)))
