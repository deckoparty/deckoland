#!/usr/bin/env bash
# The repository and its Actions logs/artifacts are public. Only send a one-use public certificate.
set -euo pipefail
umask 077
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
repo=deckoparty/deckoland
openssl req -x509 -newkey rsa:3072 -nodes -days 1 -subj /CN=report \
  -keyout "$work/key" -out "$work/recipient" 2>"$work/keygen.log"
recipient=$(openssl x509 -in "$work/recipient" -outform DER | openssl base64 -A)
id=$(gh api -X POST "repos/$repo/actions/workflows/ios-review.yml/dispatches" \
  -H 'X-GitHub-Api-Version: 2026-03-10' -f ref=main -f "inputs[recipient]=$recipient" --jq .workflow_run_id)
[[ "$id" =~ ^[0-9]+$ ]] || { echo 'Expected a new workflow run ID.' >&2; exit 1; }
gh run watch "$id" -R "$repo" --exit-status >&2
gh run download "$id" -R "$repo" -n ios-review -D "$work"
openssl cms -decrypt -binary -inform DER -in "$work/review.cms" -recip "$work/recipient" -inkey "$work/key"
