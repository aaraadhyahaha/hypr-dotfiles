// Pure parts of the Settings app: what a search finds. Pages and rows are declared in pages.ts.

export type Words = { label: string; hint?: string; choices?: { text: string }[] }
export type PageOf<R extends Words> = { id: string; title: string; icon: string; groups: R[][] }

/** rows matching every word of `q`, by page, in page order; null when there is nothing to search for */
export function search<R extends Words>(pages: PageOf<R>[], q: string): { page: PageOf<R>; rows: R[] }[] | null {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return null
  return pages
    .map((page) => ({
      page,
      rows: page.groups.flat().filter((r) => {
        const text = [page.title, r.label, r.hint ?? "", ...(r.choices ?? []).map((c) => c.text)].join(" ").toLowerCase()
        return words.every((w) => text.includes(w))
      }),
    }))
    .filter((hit) => hit.rows.length > 0)
}
