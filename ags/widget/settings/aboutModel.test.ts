import { test } from "node:test"
import assert from "node:assert/strict"
import { cpuName, gpuNames, memTotal, modelName, osName, storage } from "./aboutModel.ts"

test("the system's name, quoted or not", () => {
  assert.equal(osName('NAME="Arch Linux"\nPRETTY_NAME="Arch Linux"\nID=arch'), "Arch Linux")
  assert.equal(osName("PRETTY_NAME=Void"), "Void")
  assert.equal(osName(""), "")
})

test("a processor without its marks and clock", () => {
  assert.equal(cpuName("model name\t: 11th Gen Intel(R) Core(TM) i5-1135G7 @ 2.40GHz\n"), "Intel Core i5-1135G7")
  assert.equal(cpuName("model name\t: AMD Ryzen 7 5800X 8-Core Processor\n"), "AMD Ryzen 7 5800X")
  assert.equal(cpuName("model name\t: AMD Ryzen 7 7840U w/ Radeon 780M Graphics\n"), "AMD Ryzen 7 7840U")
  assert.equal(cpuName(""), "")
})

test("graphics cards only", () => {
  const out = [
    '00:00.0 "Host bridge" "Intel Corporation" "11th Gen Core Processor" -r01',
    '00:02.0 "VGA compatible controller" "Intel Corporation" "TigerLake-LP GT2 [Iris Xe Graphics]" -r01',
    '01:00.0 "3D controller" "Advanced Micro Devices, Inc. [AMD/ATI]" "Navi 23 [Radeon RX 6600]"',
  ].join("\n")
  assert.equal(gpuNames(out), "Intel Iris Xe Graphics, AMD Radeon RX 6600")
  assert.equal(gpuNames(""), "")
})

test("model, memory and storage", () => {
  assert.equal(modelName("Dell Inc.", "Vostro 3500"), "Dell Vostro 3500")
  assert.equal(modelName("HP", "HP Spectre"), "HP Spectre")
  assert.equal(modelName("", ""), "")
  assert.equal(memTotal("MemTotal:       16128000 kB"), "15.4 GB")
  assert.equal(memTotal(""), "")
  assert.equal(storage(300e9, 200e9), "200 GB free of 500 GB")
  assert.equal(storage(0, 0), "")
})
