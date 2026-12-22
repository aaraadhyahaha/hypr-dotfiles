// The way into the Settings app for everything Settings itself imports (the bar, the Control Center):
// importing Settings.tsx from there would be a circle.
let opener: (id?: string) => void = () => {}

export const setOpener = (fn: (id?: string) => void) => (opener = fn)

/** opens Settings on a page ("wifi", "sound", …: pages.ts), or where it was left */
export const openSettings = (id?: string) => opener(id)
