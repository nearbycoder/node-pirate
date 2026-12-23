#!/bin/sh
# POSIX installer for node-pirate (Blood native binary).
# Downloads a prebuilt release tarball from GitHub Releases and verifies SHA-256
# against SHA256SUMS.txt fail-closed before installing.
set -eu

REPO="${NODE_PIRATE_REPO:-nearbycoder/node-pirate}"
VERSION="${NODE_PIRATE_VERSION:-latest}"
BIN_DIR="${NODE_PIRATE_BIN_DIR:-$HOME/.local/bin}"

say() { printf '%s\n' "$*"; }
die() { printf 'node-pirate install: %s\n' "$*" >&2; exit 1; }

while [ $# -gt 0 ]; do
  case "$1" in
    --version) VERSION="$2"; shift 2 ;;
    --bin-dir) BIN_DIR="$2"; shift 2 ;;
    --repo) REPO="$2"; shift 2 ;;
    -h|--help)
      cat <<'EOF'
usage: install.sh [--version X.Y.Z|latest] [--bin-dir DIR] [--repo OWNER/REPO]
EOF
      exit 0
      ;;
    *) die "unknown option: $1" ;;
  esac
done

detect_target() {
  case "$(uname -sm)" in
    "Linux x86_64") printf '%s\n' "linux-x86_64" ;;
    "Linux aarch64") printf '%s\n' "linux-arm64" ;;
    "Darwin arm64") printf '%s\n' "macos-arm64" ;;
    *) die "unsupported platform: $(uname -sm) (supported: Linux x86_64, Linux arm64, macOS arm64)" ;;
  esac
}

sha256_of() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{print tolower($1)}'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$1" | awk '{print tolower($1)}'
  else
    die "neither sha256sum nor shasum is installed"
  fi
}

TARGET=$(detect_target)
if [ "$VERSION" = "latest" ]; then
  BASE_URL="https://github.com/${REPO}/releases/latest/download"
else
  BASE_URL="https://github.com/${REPO}/releases/download/v${VERSION#v}"
fi

ARCHIVE="node-pirate-${TARGET}.tar.gz"
TMPDIR=$(mktemp -d)
trap 'rm -rf "$TMPDIR"' EXIT

say "Downloading ${ARCHIVE} from ${REPO}..."
curl -fsSL --proto '=https' --tlsv1.2 "${BASE_URL}/${ARCHIVE}" -o "${TMPDIR}/${ARCHIVE}"
curl -fsSL --proto '=https' --tlsv1.2 "${BASE_URL}/SHA256SUMS.txt" -o "${TMPDIR}/SHA256SUMS.txt"

EXPECTED=$(awk -v f="$ARCHIVE" '$2 == f || $2 == ("*" f) {print tolower($1)}' "${TMPDIR}/SHA256SUMS.txt" | head -n 1)
[ -n "$EXPECTED" ] || die "checksum entry for ${ARCHIVE} not found in SHA256SUMS.txt"
ACTUAL=$(sha256_of "${TMPDIR}/${ARCHIVE}")
[ "$ACTUAL" = "$EXPECTED" ] || die "SHA-256 mismatch for ${ARCHIVE} (expected ${EXPECTED}, got ${ACTUAL})"

tar -xzf "${TMPDIR}/${ARCHIVE}" -C "$TMPDIR"
[ -f "${TMPDIR}/node-pirate" ] || die "archive did not contain node-pirate binary"

mkdir -p "$BIN_DIR"
install -m 755 "${TMPDIR}/node-pirate" "${BIN_DIR}/node-pirate"
say "Installed node-pirate to ${BIN_DIR}/node-pirate"
case ":${PATH:-}:" in
  *":${BIN_DIR}:"*) ;;
  *) say "Add ${BIN_DIR} to your PATH to run \`node-pirate\` from anywhere." ;;
esac
