import { execAsync } from "ags/process"
import { endSession } from "../widget/closing/closing"
import { POWER, type PowerOp } from "./powerModel.ts"

export { POWER, type PowerOp }

// No second press here: the power page asks first (PowerPanel.tsx). What ends the session waits for the open apps
// and plays its scene
export const runPower = (op: PowerOp) =>
  op === "lock" || op === "suspend" ? execAsync(POWER[op].cmd).catch(console.error) : endSession(op)
