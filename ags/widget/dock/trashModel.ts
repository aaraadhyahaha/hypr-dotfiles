const NAMED = 3

/** the files that stayed behind, for a notification */
export function failureText(names: string[]): string {
  const rest = names.length - NAMED
  return names.slice(0, NAMED).join("\n") + (rest > 0 ? `\nand ${rest} more` : "")
}

export const itemsText = (n: number) => (n === 0 ? "Empty" : n === 1 ? "1 item" : `${n} items`)

/** the question before emptying: it says how much goes, and that it doesn't come back */
export const emptyQuestion = (n: number) => `Delete ${n === 1 ? "1 item" : `${n} items`} permanently?`
