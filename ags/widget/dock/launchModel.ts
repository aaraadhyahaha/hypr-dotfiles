import type { Action, Click } from "./clickModel.ts"

/**
 * A plain click on an app that is still starting must not start it a second time (a double-click
 * on a not-running app). Middle and Shift-click ask for another window on purpose, so they pass.
 */
export function guardLaunch(action: Action, click: Click, starting: boolean): Action {
  if (action.type !== "launch" || !starting) return action
  return click.button === "middle" || click.shift ? action : { type: "none" }
}
