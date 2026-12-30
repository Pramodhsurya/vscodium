#!/usr/bin/env bash
# Installs the latest VSCodium with Projects on a Mac:
#   curl -fsSL https://raw.githubusercontent.com/Pramodhsurya/vscodium/master/install.sh | bash

set -euo pipefail

main() {
  local base="${VSCODIUM_DOWNLOAD_URL:-https://github.com/Pramodhsurya/vscodium/releases/latest/download}"
  local apps="${VSCODIUM_INSTALL_DIR:-/Applications}"
  local arch file expected actual old

  [[ "$( uname -s )" == "Darwin" ]] || fail "This script is for Macs. On Windows, use install.ps1."

  arch="$( uname -m )"
  # a terminal running under Rosetta reports x86_64 on Apple silicon
  [[ "$( sysctl -in hw.optional.arm64 )" == "1" ]] && arch="arm64"
  [[ "${arch}" == "x86_64" ]] && arch="x64"

  if pgrep -f "^${apps}/VSCodium.app/Contents/MacOS/VSCodium" > /dev/null; then
    fail "VSCodium is open. Quit it, then run this again."
  fi

  [[ -w "${apps}" ]] || fail "You can't write to ${apps}. Set VSCODIUM_INSTALL_DIR to a folder you own, such as ~/Applications."

  file="VSCodium-mac-${arch}.zip"
  # not local: the trap runs after main has returned
  work="$( mktemp -d )"
  trap 'rm -rf "${work}"' EXIT

  echo "Downloading ${file}..."
  curl -fL --progress-bar -o "${work}/${file}" "${base}/${file}" || fail "The download failed."
  expected="$( curl -fsSL "${base}/${file}.sha256" | awk '{print $1}' )" || fail "The checksum could not be downloaded."
  actual="$( shasum -a 256 "${work}/${file}" | awk '{print $1}' )"
  [[ -n "${expected}" && "${expected}" == "${actual}" ]] || fail "The download is damaged: its checksum does not match."

  ditto -xk "${work}/${file}" "${work}/app"
  codesign --verify --deep --strict "${work}/app/VSCodium.app" || fail "The app's signature is broken."

  if [[ -e "${apps}/VSCodium.app" ]]; then
    old="${HOME}/.Trash/VSCodium $( date +%Y-%m-%d-%H%M%S ).app"
    mkdir -p "${HOME}/.Trash"
    mv "${apps}/VSCodium.app" "${old}"
    echo "Moved the previous VSCodium to the Trash."
  fi

  mv "${work}/app/VSCodium.app" "${apps}/VSCodium.app"
  echo "Installed ${apps}/VSCodium.app"
}

fail() {
  echo "Error: ${1}" >&2
  exit 1
}

# called last, so that a download cut short runs nothing
main
