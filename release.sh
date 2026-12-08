#!/usr/bin/env bash
set -euo pipefail

if ! command -v seed >/dev/null 2>&1; then
  echo "seed not found. Source Dev/shell/seedworks.zsh from your SeedWorks workspace and reload your shell." >&2
  exit 1
fi

exec seed release pomelo "$@"
