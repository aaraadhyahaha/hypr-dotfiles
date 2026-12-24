// Pure: what the About page reads from the system's files, made readable.

/** the name in /etc/os-release */
export const osName = (release: string) => release.match(/^PRETTY_NAME="?([^"\n]*)"?$/m)?.[1] ?? ""

/** "11th Gen Intel(R) Core(TM) i5-1135G7 @ 2.40GHz" → "Intel Core i5-1135G7" */
export const cpuName = (cpuinfo: string) =>
  (cpuinfo.match(/^model name\s*:\s*(.+)$/m)?.[1] ?? "")
    .replace(/\((?:R|TM)\)/gi, "")
    .replace(/^\d+th Gen /, "")
    .replace(/ (?:\d+-Core Processor|CPU|w\/ .*|with .*)(?= |$)/g, "")
    .replace(/ @ .*/, "")
    .replace(/\s+/g, " ")
    .trim()

/** what Linux can use, a little under what is installed */
export const memTotal = (meminfo: string) => {
  const kb = Number(meminfo.match(/^MemTotal:\s+(\d+)/m)?.[1] ?? 0)
  return kb ? `${(kb / 1048576).toFixed(1)} GB` : ""
}

/** the graphics cards in `lspci -mm`: the name in brackets when there is one, after its maker's */
export const gpuNames = (lspci: string) =>
  lspci
    .split("\n")
    .map((line) => [...line.matchAll(/"([^"]*)"/g)].map((m) => m[1]))
    .filter(([kind]) => /VGA|3D|Display/.test(kind ?? ""))
    .map(([, maker = "", name = ""]) => {
      const brand = maker.match(/\[([^\]]+)\]/)?.[1].split("/")[0] ?? maker.split(" ")[0]
      return `${brand} ${name.match(/\[([^\]]+)\]/)?.[1] ?? name}`
    })
    .join(", ")

/** maker and model, without the maker twice */
export function modelName(vendor: string, product: string) {
  const maker = vendor.replace(/,? (?:Inc|Corp|Corporation|Ltd|Co)\.?$/i, "").trim()
  return product.toLowerCase().startsWith(maker.toLowerCase()) ? product : `${maker} ${product}`.trim()
}

export const storage = (used: number, free: number) => {
  const gb = (n: number) => Math.round(n / 1e9)
  return used + free ? `${gb(free)} GB free of ${gb(used + free)} GB` : ""
}
