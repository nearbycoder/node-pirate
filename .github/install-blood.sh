#!/bin/sh
set -eu

version=$(sed -n 's/^[[:space:]]*toolchain:[[:space:]]*"\([0-9][0-9.]*\)"[[:space:]]*$/\1/p' package.blood)
if [ -z "$version" ]; then
  echo 'Missing Blood toolchain version in package.blood' >&2
  exit 1
fi

# Keep the project's own install.sh intact.
installer=$(mktemp)
trap 'rm -f "$installer"' EXIT
curl -fsSL --retry 3 "https://raw.githubusercontent.com/anomalyco/blood/v$version/tools/install/install.sh" -o "$installer"
sh "$installer" --version "$version"
