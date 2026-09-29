#!/usr/bin/env bash
# Lumen Home launcher for macOS and Linux (on a Mac you can also double-click "Start Lumen.command").
# Uses a private Node.js in .runtime/ (downloaded and checksum-verified on first run) or a system Node meeting the
# toolchain's floor, then hands over to scripts/launch.mjs, which installs, builds, starts and opens the browser.
set -euo pipefail

NODE_VERSION="v24.21.0"
# vite/rolldown need `^20.19 || >=22.12`; openai needs `>=22`. A system Node has to clear both, so >=22.12.
MIN_MAJOR=22
MIN_MINOR=12
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUNTIME="$ROOT/.runtime"

say() { printf '%s\n' "$*"; }
fail() {
  printf '\n%s\n' "$*" >&2
  exit 1
}

# Pure major.minor comparison against the floor above; no I/O, so --self-test can exercise it directly.
version_meets_floor() {
  local major="$1" minor="$2"
  if [ "$major" -gt "$MIN_MAJOR" ]; then return 0; fi
  [ "$major" -eq "$MIN_MAJOR" ] && [ "$minor" -ge "$MIN_MINOR" ]
}

# Succeeds when $1 is an executable Node.js meeting the floor (major.minor, not just major).
node_ok() {
  local bin="$1" major minor
  [ -n "$bin" ] && [ -x "$bin" ] || return 1
  major="$("$bin" -p 'process.versions.node.split(".")[0]' 2>/dev/null)" || return 1
  minor="$("$bin" -p 'process.versions.node.split(".")[1]' 2>/dev/null)" || return 1
  [ -n "$major" ] && [ -n "$minor" ] || return 1
  version_meets_floor "$major" "$minor"
}

# `./start.sh --self-test` checks version_meets_floor's arithmetic in isolation (no Node exec, no network).
self_test() {
  local failed=0 case major minor expect got label rest
  for case in "20:11:1" "22:4:1" "22:12:0" "24:15:0"; do
    major="${case%%:*}"
    rest="${case#*:}"
    minor="${rest%%:*}"
    expect="${rest#*:}"
    if version_meets_floor "$major" "$minor"; then got=0; else got=1; fi
    if [ "$got" = "$expect" ]; then label=ok; else label=FAIL; failed=1; fi
    if [ "$expect" = 0 ]; then say "  $label  $major.$minor -> expected accepted"; else say "  $label  $major.$minor -> expected rejected"; fi
  done
  if [ "$failed" = 0 ]; then say "self-test passed"; else say "self-test FAILED"; fi
  return "$failed"
}

if [ "${1:-}" = "--self-test" ]; then
  self_test
  exit $?
fi

platform() {
  local os arch
  case "$(uname -s)" in
    Darwin) os=darwin ;;
    Linux) os=linux ;;
    *) fail "This launcher is for macOS and Linux. On Windows, double-click \"Start Lumen.bat\"." ;;
  esac
  case "$(uname -m)" in
    arm64 | aarch64) arch=arm64 ;;
    x86_64 | amd64) arch=x64 ;;
    *) fail "This computer's processor ($(uname -m)) is not supported." ;;
  esac
  printf '%s-%s' "$os" "$arch"
}

sha256_of() {
  if command -v shasum >/dev/null 2>&1; then shasum -a 256 "$1" | awk '{print $1}'; else sha256sum "$1" | awk '{print $1}'; fi
}

download() {
  if command -v curl >/dev/null 2>&1; then
    curl -fL --retry 3 --progress-bar -o "$2" "$1"
  else
    wget -q -O "$2" "$1"
  fi
}

install_node() {
  local plat name base tmp expected actual
  plat="$(platform)"
  name="node-$NODE_VERSION-$plat"
  base="https://nodejs.org/dist/$NODE_VERSION"
  say "Lumen Home needs Node.js. Downloading a private copy ($NODE_VERSION, $plat) into .runtime/ ..."
  mkdir -p "$RUNTIME"
  tmp="$(mktemp -d "$RUNTIME/download.XXXXXX")"
  if ! download "$base/SHASUMS256.txt" "$tmp/SHASUMS256.txt" || ! download "$base/$name.tar.gz" "$tmp/$name.tar.gz"; then
    rm -rf "$tmp"
    fail "Could not download Node.js. Check the internet connection and start Lumen again."
  fi
  expected="$(awk -v f="$name.tar.gz" '$2 == f {print $1}' "$tmp/SHASUMS256.txt")"
  actual="$(sha256_of "$tmp/$name.tar.gz")"
  if [ -z "$expected" ] || [ "$expected" != "$actual" ]; then
    rm -rf "$tmp"
    fail "The Node.js download did not pass its checksum check. Start Lumen again to retry."
  fi
  say "Checksum verified (sha256 $actual)."
  tar -xzf "$tmp/$name.tar.gz" -C "$tmp"
  rm -rf "$RUNTIME/node"
  mv "$tmp/$name" "$RUNTIME/node"
  rm -rf "$tmp"
}

NODE=""
if node_ok "$RUNTIME/node/bin/node"; then
  NODE="$RUNTIME/node/bin/node"
elif command -v node >/dev/null 2>&1 && node_ok "$(command -v node)"; then
  NODE="$(command -v node)"
else
  install_node
  NODE="$RUNTIME/node/bin/node"
  node_ok "$NODE" || fail "Node.js could not be set up. Delete the .runtime folder and start Lumen again."
fi

say "Using Node.js $("$NODE" -v) ($NODE)"
export PATH="$(dirname "$NODE"):$PATH"
exec "$NODE" "$ROOT/scripts/launch.mjs" "$@"
