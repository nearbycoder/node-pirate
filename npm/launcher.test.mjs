import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import {
  cacheBinaryPath,
  detectTarget,
  parseChecksumEntry,
  releaseBaseUrl,
  verifySha256,
} from "./launcher.mjs"

const root = dirname(dirname(fileURLToPath(import.meta.url)))

test("detectTarget maps supported Blood native platforms", () => {
  assert.equal(detectTarget("linux", "x64"), "linux-x86_64")
  assert.equal(detectTarget("linux", "arm64"), "linux-arm64")
  assert.equal(detectTarget("darwin", "arm64"), "macos-arm64")
  assert.equal(detectTarget("win32", "x64"), null)
  assert.equal(detectTarget("darwin", "x64"), null)
})

test("cacheBinaryPath respects XDG_CACHE_HOME and version", () => {
  assert.equal(
    cacheBinaryPath("2.0.1", { XDG_CACHE_HOME: "/tmp/xdg" }, "/home/tester"),
    "/tmp/xdg/node-pirate/v2.0.1/node-pirate",
  )
  assert.equal(
    cacheBinaryPath("2.0.1", {}, "/home/tester"),
    "/home/tester/.cache/node-pirate/v2.0.1/node-pirate",
  )
  assert.equal(
    releaseBaseUrl("2.0.1", "nearbycoder/node-pirate"),
    "https://github.com/nearbycoder/node-pirate/releases/download/v2.0.1",
  )
})

test("parseChecksumEntry and verifySha256 fail closed on mismatches", () => {
  const payload = Buffer.from("blood-binary-bytes")
  const digest = createHash("sha256").update(payload).digest("hex")
  const sums = `${digest}  node-pirate-linux-x86_64.tar.gz\n${"a".repeat(64)} *node-pirate-macos-arm64.tar.gz\n`

  assert.equal(parseChecksumEntry(sums, "node-pirate-linux-x86_64.tar.gz"), digest)
  assert.equal(parseChecksumEntry(sums, "node-pirate-macos-arm64.tar.gz"), "a".repeat(64))
  assert.equal(verifySha256(payload, digest), digest)

  assert.throws(() => parseChecksumEntry(sums, "missing.tar.gz"), /not found/i)
  assert.throws(
    () => parseChecksumEntry(`${digest}  a.tar.gz\n${"b".repeat(64)}  a.tar.gz\n`, "a.tar.gz"),
    /Conflicting/i,
  )
  assert.throws(() => verifySha256(Buffer.from("tampered"), digest), /mismatch/i)
})

test("built launcher forwards args and exit status to native Blood binary when present", () => {
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"))
  const nativeBin = join(root, "dist/node-pirate")
  const builtLauncher = join(root, "dist/node-pirate.js")
  if (!existsSync(nativeBin) || !existsSync(builtLauncher)) return

  const ver = spawnSync(process.execPath, [builtLauncher, "--version"], {
    encoding: "utf8",
    env: { ...process.env, NODE_PIRATE_BIN: nativeBin },
  })
  assert.equal(ver.status, 0)
  assert.equal(ver.stdout.trim(), pkg.version)

  const cats = spawnSync(process.execPath, [builtLauncher, "categories", "--json"], {
    encoding: "utf8",
    env: { ...process.env, NODE_PIRATE_BIN: nativeBin },
  })
  assert.equal(cats.status, 0)
  assert.equal(JSON.parse(cats.stdout).length, 8)

  // Regression test: npm global/npx installs invoke the bin through a symlink
  const linkDir = mkdtempSync(join(tmpdir(), "np-symlink-"))
  try {
    const symlinkPath = join(linkDir, "node-pirate")
    symlinkSync(builtLauncher, symlinkPath)
    const viaLink = spawnSync(symlinkPath, ["--version"], {
      encoding: "utf8",
      env: { ...process.env, NODE_PIRATE_BIN: nativeBin },
    })
    assert.equal(viaLink.status, 0)
    assert.equal(viaLink.stdout.trim(), pkg.version)
  } finally {
    rmSync(linkDir, { recursive: true, force: true })
  }
})
