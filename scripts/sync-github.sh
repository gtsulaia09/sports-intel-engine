#!/usr/bin/env bash
# Mirrors the Cursor-hosted repo ("origin") to GitHub ("github").
# Run from your local clone after the agent has pushed new work.
set -euo pipefail

GITHUB_URL="https://github.com/gtsulaia09/sports-intel-engine.git"

if ! git remote get-url github >/dev/null 2>&1; then
  git remote add github "$GITHUB_URL"
fi

git pull --ff-only origin main
git push github main
echo "GitHub is up to date: ${GITHUB_URL%.git}"
