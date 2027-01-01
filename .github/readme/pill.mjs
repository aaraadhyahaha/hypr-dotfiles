// River's pill for a README picture, from the shell's own code (ags/widget/river/meanderModel.ts), as JSON for the script
// that draws it (build.py here, docs/draw/figures.py in the river repository):
//   node pill.mjs '{"a": 6.1, ...}'     the width in px of every character the words on it have
// It prints, for each state, what meanderModel's `scene` says to draw with the pill's lowest edge at 0, 0, centred.
// `loop` is a list of them, 20 ms apart, whose end meets its start: drawn in straight lines between shapes that are
// further apart, the waves would flatten and swell again on the way from each to the next.
import { Meander } from "../../ags/widget/river/meanderModel.ts"

const widths = JSON.parse(process.argv[2])
const measure = (text) => [...text].reduce((n, c) => {
  if (!(c in widths)) throw new Error(`no width for "${c}"`)
  return n + widths[c]
}, 0)
const AT = { x: 0, y: 0, align: "center" }
const PIECE = 20 // ms of voice per level

// a made-up voice that repeats: syllables as start, end (in pieces) and loudness, over 3.2 s
const SAID = [[4, 17, 0.75], [15, 27, 1], [30, 40, 0.55], [46, 62, 0.95], [60, 71, 0.7], [73, 88, 1], [96, 108, 0.6], [106, 121, 0.95], [124, 137, 0.8], [139, 152, 0.5]]
const LOOP = 160
const voice = (i, gain) => gain * Math.max(0, ...SAID.map(([a, b, l]) => {
  const t = ((i % LOOP) - a) / (b - a)
  return t > 0 && t < 1 ? l * Math.sin(Math.PI * t) ** 0.8 : 0
}))

const listen = (more) => ({ kind: "listen", time: "", backup: false, ...more })
function speaking(view, pieces, gain = 1) {
  const m = new Meander(measure, () => false)
  m.press()
  m.show(view)
  for (let i = 0; i < pieces; i++) {
    m.level(voice(i, gain))
    m.step(PIECE)
  }
  return m
}
/** then something else happens, and it is looked at `ms` later */
function after(m, change, ms) {
  change(m)
  for (let t = 0; t < ms; t += 5) m.step(5)
  return m.scene(AT)
}

// the waves drift faster under a louder voice: this loud, they are back where they were when the voice repeats
const drift = (gain) => (speaking(listen(), 2 * LOOP, gain).phase - speaking(listen(), LOOP, gain).phase) / (2 * Math.PI)
let [quiet, loud] = [0.5, 1.3]
const turns = Math.round(drift(1))
if (drift(quiet) > turns || drift(loud) < turns) throw new Error("no loudness makes it repeat")
for (let i = 0; i < 40; i++) {
  const gain = (quiet + loud) / 2
  if (drift(gain) < turns) quiet = gain
  else loud = gain
}
const m = speaking(listen(), LOOP, loud), loop = []
for (let i = 0; i < LOOP; i++) {
  loop.push(m.scene(AT))
  m.level(voice(i, loud))
  m.step(PIECE)
}

const note = (icon, text, alert) => after(speaking(listen(), 125), (m) => m.show({ kind: "note", icon, text, alert }), 1500)
console.log(JSON.stringify({
  loop,
  hands: speaking(listen({ time: "0:12" }), 150).scene(AT),
  backup: speaking(listen({ backup: true }), 230).scene(AT),
  wait: after(speaking(listen(), 125), (m) => m.show({ kind: "wait", text: "", backup: false }), 270),
  cancel: after(speaking(listen(), 125), (m) => m.leave("cancel"), 60),
  copied: note("content_paste", "You switched windows. Text copied", false),
  muted: note("mic_off", "The mic is muted", true),
}))
