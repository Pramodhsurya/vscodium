#!/usr/bin/env bash
# Copies the packages that install.sh, install.ps1 and Homebrew download to `dist`,
# under names without a version, so that their links always point to the latest release

set -e

mkdir -p dist

if [[ "${OS_NAME}" == "osx" ]]; then
  FILE="VSCodium-mac-${VSCODE_ARCH}.zip"
  cp "assets/${APP_NAME}-darwin-${VSCODE_ARCH}-${RELEASE_VERSION}.zip" "dist/${FILE}"
else
  FILE="VSCodium-windows-${VSCODE_ARCH}.exe"
  cp "assets/${APP_NAME}UserSetup-${VSCODE_ARCH}-${RELEASE_VERSION}.exe" "dist/${FILE}"
fi

cd dist
if command -v sha256sum > /dev/null; then
  sha256sum "${FILE}" | awk '{print $1}' > "${FILE}.sha256"
else
  shasum -a 256 "${FILE}" | awk '{print $1}' > "${FILE}.sha256"
fi
echo "${RELEASE_VERSION}" > version.txt
