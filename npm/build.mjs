import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"))
const packageBlood = readFileSync(join(root, "package.blood"), "utf8")
const versionBlood = readFileSync(join(root, "src/version.blood"), "utf8")

const bloodPkgVersion = /version:\s*"([^"]+)"/u.exec(packageBlood)?.[1]
const bloodSrcVersion = /pub const VERSION:\s*str\s*=\s*"([^"]+)"/u.exec(versionBlood)?.[1]

if (bloodPkgVersion !== pkg.version || bloodSrcVersion !== pkg.version) {
  console.error(
    `Version mismatch: package.json=${pkg.version}, package.blood=${bloodPkgVersion}, src/version.blood=${bloodSrcVersion}`,
  )
  process.exit(1)
}

const template = readFileSync(join(root, "npm/launcher.mjs"), "utf8")
const built = template
  .replace("__NODE_PIRATE_VERSION__", pkg.version)
  .replace("if (isDirectExecution()) {", "if (true) {")
const outPath = join(root, "dist/node-pirate.js")
mkdirSync(dirname(outPath), { recursive: true })
writeFileSync(outPath, built, { mode: 0o755 })
chmodSync(outPath, 0o755)
console.log(`Built ${outPath} (v${pkg.version})`)
