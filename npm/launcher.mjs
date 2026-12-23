#!/usr/bin/env node
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

export const VERSION = "__NODE_PIRATE_VERSION__"
const REPO = process.env.NODE_PIRATE_REPO || "nearbycoder/node-pirate"
const MAX_ARCHIVE_BYTES = 32 * 1024 * 1024
const MAX_SUMS_BYTES = 64 * 1024

export function detectTarget(platform = process.platform, arch = process.arch) {
  if (platform === "linux" && arch === "x64") return "linux-x86_64"
  if (platform === "linux" && arch === "arm64") return "linux-arm64"
  if (platform === "darwin" && arch === "arm64") return "macos-arm64"
  return null
}

export function cacheBinaryPath(version = VERSION, env = process.env, home = homedir()) {
  const base = env.XDG_CACHE_HOME && env.XDG_CACHE_HOME.trim()
    ? env.XDG_CACHE_HOME.trim()
    : join(home, ".cache")
  return join(base, "node-pirate", `v${version}`, "node-pirate")
}

export function releaseBaseUrl(version = VERSION, repo = REPO) {
  return `https://github.com/${repo}/releases/download/v${version}`
}

export function parseChecksumEntry(checksumsText, archiveName) {
  let matched = null
  for (const rawLine of checksumsText.split(/\r?\n/u)) {
    const line = rawLine.trim()
    if (!line) continue
    const match = /^([0-9a-fA-F]{64})\s+\*?(\S+)$/u.exec(line)
    if (!match) continue
    const digest = match[1].toLowerCase()
    const file = match[2]
    if (file === archiveName) {
      if (matched !== null && matched !== digest) {
        throw new Error(`Conflicting SHA256SUMS.txt entries for ${archiveName}.`)
      }
      matched = digest
    }
  }
  if (!matched) {
    throw new Error(`Checksum entry for ${archiveName} not found in SHA256SUMS.txt.`)
  }
  return matched
}

export function verifySha256(bytes, expectedHex) {
  const actual = createHash("sha256").update(bytes).digest("hex").toLowerCase()
  if (actual !== expectedHex.toLowerCase()) {
    throw new Error(`SHA-256 mismatch (expected ${expectedHex}, got ${actual}).`)
  }
  return actual
}

async function fetchBoundedBytes(url, maxBytes) {
  const response = await fetch(url, {
    redirect: "follow",
    headers: { "user-agent": `node-pirate-launcher/${VERSION}` },
  })
  if (!response.ok) {
    const err = new Error(`HTTP ${response.status} fetching ${url}`)
    err.status = response.status
    throw err
  }
  if (!response.url.startsWith("https://")) {
    throw new Error(`Refused non-HTTPS download URL: ${response.url}`)
  }
  const declared = response.headers.get("content-length")
  if (declared && /^\d+$/u.test(declared.trim()) && Number(declared.trim()) > maxBytes) {
    throw new Error(`Download exceeds ${maxBytes}-byte safety limit.`)
  }
  const buf = new Uint8Array(await response.arrayBuffer())
  if (buf.byteLength > maxBytes) {
    throw new Error(`Download exceeds ${maxBytes}-byte safety limit.`)
  }
  return buf
}

async function ensureBinary() {
  if (process.env.NODE_PIRATE_BIN) {
    return process.env.NODE_PIRATE_BIN
  }

  const target = detectTarget()
  if (!target) {
    throw new Error(
      `Unsupported platform ${process.platform}/${process.arch}. Prebuilt Blood binaries support linux-x64, linux-arm64, and darwin-arm64. You can also build from source with Blood: https://blood-lang.org/`,
    )
  }

  const dest = cacheBinaryPath(VERSION)
  if (existsSync(dest)) {
    const st = lstatSync(dest)
    if (st.isFile() && !st.isSymbolicLink()) return dest
  }

  const archiveName = `node-pirate-${target}.tar.gz`
  const baseUrl = releaseBaseUrl(VERSION)
  process.stderr.write(`node-pirate: downloading native Blood binary (${target}, v${VERSION})...\n`)

  let sumsBytes
  let archiveBytes
  try {
    sumsBytes = await fetchBoundedBytes(`${baseUrl}/SHA256SUMS.txt`, MAX_SUMS_BYTES)
    archiveBytes = await fetchBoundedBytes(`${baseUrl}/${archiveName}`, MAX_ARCHIVE_BYTES)
  } catch (error) {
    if (error && error.status === 404) {
      throw new Error(
        `No prebuilt ${target} binary is attached to release v${VERSION} yet. Build from source with Blood (https://blood-lang.org/): git clone https://github.com/${REPO}.git && cd node-pirate && blood build node_pirate.main -o dist/node-pirate --release`,
      )
    }
    throw error
  }

  const expectedDigest = parseChecksumEntry(Buffer.from(sumsBytes).toString("utf8"), archiveName)
  verifySha256(archiveBytes, expectedDigest)

  const cacheDir = dirname(dest)
  mkdirSync(cacheDir, { recursive: true, mode: 0o700 })
  const stageDir = mkdtempSync(join(cacheDir, ".stage-"))
  try {
    const archivePath = join(stageDir, archiveName)
    writeFileSync(archivePath, archiveBytes, { mode: 0o600 })

    // Inspect archive entries fail-closed before extracting
    const listRes = spawnSync("tar", ["-tzf", archivePath], { encoding: "utf8" })
    if (listRes.status !== 0) {
      throw new Error(`Failed to inspect archive: ${(listRes.stderr || "").trim()}`)
    }
    const entries = listRes.stdout.split(/\r?\n/u).map((e) => e.trim()).filter(Boolean)
    if (!entries.every((entry) => entry === "node-pirate" || entry === "./node-pirate")) {
      throw new Error(`Unexpected archive members: ${entries.join(", ")}`)
    }

    const extractRes = spawnSync("tar", ["-xzf", archivePath, "-C", stageDir], { encoding: "utf8" })
    if (extractRes.status !== 0) {
      throw new Error(`Failed to extract archive: ${(extractRes.stderr || "").trim()}`)
    }

    const extracted = join(stageDir, "node-pirate")
    const st = lstatSync(extracted)
    if (!st.isFile() || st.isSymbolicLink()) {
      throw new Error("Extracted node-pirate entry is not a regular file.")
    }
    chmodSync(extracted, 0o755)
    renameSync(extracted, dest)
  } finally {
    rmSync(stageDir, { recursive: true, force: true })
  }

  return dest
}

export async function runLauncher(argv = process.argv.slice(2)) {
  const binPath = await ensureBinary()
  const result = spawnSync(binPath, argv, { stdio: "inherit" })
  if (result.error) {
    throw result.error
  }
  if (result.signal) {
    process.kill(process.pid, result.signal)
    return
  }
  process.exit(result.status ?? 1)
}

function isDirectExecution() {
  if (!process.argv[1]) return false
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
  } catch {
    return resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))
  }
}

// __NODE_PIRATE_ENTRYPOINT__
if (isDirectExecution()) {
  runLauncher().catch((error) => {
    const msg = error instanceof Error ? error.message : String(error)
    process.stderr.write(`node-pirate: ${msg}\n`)
    process.exit(1)
  })
}
