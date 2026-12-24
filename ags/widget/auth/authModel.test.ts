import { test } from "node:test"
import assert from "node:assert/strict"
import { askerOf, pickUid, pkexecCommand, plain, programOf, wording } from "./authModel.ts"

test("polkit's sentence becomes a question", () => {
  assert.equal(wording("Authentication is required to mount KINGSTON (/dev/sdb1)").title, "Mount KINGSTON (/dev/sdb1)?")
  assert.equal(wording("Authentication is required to restart 'bluetooth.service'.").title, "Restart 'bluetooth.service'?")
})

test("other wording is kept, under a title of our own", () => {
  assert.deepEqual(wording("System policy prevents control of network connections"), {
    title: "Allow this change?", message: "System policy prevents control of network connections.", code: false,
  })
  assert.equal(wording("").message, "")
})

test("a command is named, and shown whole", () => {
  const command = "/usr/bin/env DISPLAY=:0 /home/me/restore.sh --target /mnt"
  assert.deepEqual(wording(`Authentication is needed to run \`${command}' as the super user`), {
    title: "Run restore.sh as administrator?", message: command, code: true,
  })
  assert.equal(wording("Authentication is needed to run `/usr/bin/id' as user Bob (bob)").title, "Run id as Bob (bob)?")
})

test("a shortened command comes whole from pkexec's command line", () => {
  const short = "Authentication is needed to run `/usr/bin/rm -r /a...z' as the super user"
  assert.equal(wording(short, "pkexec --user root --keep-cwd /usr/bin/rm -r /a /m /z").message, "/usr/bin/rm -r /a /m /z")
  assert.equal(wording(short, "").message, "/usr/bin/rm -r /a...z")
  assert.equal(wording(short, "innocent thing").message, "/usr/bin/rm -r /a...z")
  assert.equal(pkexecCommand("/usr/bin/pkexec ls -l"), "ls -l")
})

test("env alone is env", () => {
  assert.equal(programOf("/usr/bin/env"), "env")
  assert.equal(programOf("env -i A=1 sh -c x"), "sh")
})

test("control and direction characters can't fake the text", () => {
  assert.equal(plain("a\nb\u202ec\u0007"), "a bc")
  assert.equal(wording("Authentication is needed to run `/bin/x\n\nharmless' as the super user").message, "/bin/x harmless")
})

test("one's own password when it is accepted", () => {
  assert.equal(pickUid([0, 1000], 1000), 1000)
  assert.equal(pickUid([0], 1000), 0)
  assert.equal(pickUid([], 1000), null)
})

test("the asker is the nearest window, never one behind the shell", () => {
  const windows = [{ pid: 20, c: "kitty" }, { pid: 5, c: "settings" }]
  assert.equal(askerOf([40, 30, 20, 5], windows, 5)?.c, "kitty")
  assert.equal(askerOf([40, 5, 1], windows, 5), null)
})
