import { execAsync } from "ags/process"
import { POWER, type PowerOp } from "./powerModel.ts"

export { POWER, type PowerOp }

// at once, no second press: the power page asks first (PowerPanel.tsx)
export const runPower = (op: PowerOp) => execAsync(POWER[op].cmd).catch(console.error)
