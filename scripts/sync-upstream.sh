#!/usr/bin/env bash
# Merge the latest BentoPDF into ClassPDF on a new branch.
# Conflicts that are only the brand name are resolved for you. Anything left
# needs a person: keep ClassPDF's marketing pages, theme and merge-retry fix,
# and take upstream's tool code. docs/ and translations/ stay as upstream ships them.
set -euo pipefail
cd "$(dirname "$0")/.."

git remote get-url upstream >/dev/null 2>&1 ||
  git remote add upstream https://github.com/alam00000/bentopdf.git
git fetch --quiet --no-tags upstream main

if git merge-base --is-ancestor upstream/main HEAD; then
  echo "Already up to date with BentoPDF."
  exit 0
fi

git log --oneline --no-merges HEAD..upstream/main
git switch -c "sync/bentopdf-$(date +%Y-%m-%d)"
if git -c merge.conflictStyle=zdiff3 merge --no-commit --no-ff upstream/main; then
  echo "No conflicts."
fi
python3 scripts/resolve-brand-conflicts.py
echo "Next: resolve anything listed, then npm install, npm run build, npx vitest run, commit, open a PR."
