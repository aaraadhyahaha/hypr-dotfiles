// Small checks on numbers and saved values, shared by the models. Pure: node --test runs it as is.

/** `v` kept in lo…hi; `lo` wins when the range is empty */
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
export const clamp01 = (v: number) => clamp(v, 0, 1)

/** a saved number kept in lo…hi, or `or` when it isn't one */
export const num = (v: unknown, lo: number, hi: number, or: number) =>
  typeof v === "number" && Number.isFinite(v) ? clamp(v, lo, hi) : or
/** a saved switch, or `or` when it isn't one */
export const bool = (v: unknown, or: boolean) => (typeof v === "boolean" ? v : or)
