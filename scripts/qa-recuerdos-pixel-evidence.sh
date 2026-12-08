#!/usr/bin/env bash
# Triage only: check the rendered destination in a synthetic Android screenshot.
set -euo pipefail
[[ $# -eq 1 && -f "$1" ]] || { echo "Usage: bash $0 <synthetic Android PNG>" >&2; exit 2; }
command -v tesseract >/dev/null || { echo "Tesseract (eng) is required." >&2; exit 2; }
signature="$(od -An -tx1 -N8 -- "$1" | tr -d '[:space:]')"
[[ "$signature" = 89504e470d0a1a0a ]] || { echo "Not a PNG screenshot." >&2; exit 2; }
# The hero wraps at phone width. Compare normalized text, not line breaks.
recognized="$(tesseract "$1" stdout --psm 11 -l eng | LC_ALL=C tr '\n' ' ' | LC_ALL=C tr '[:upper:]' '[:lower:]' | LC_ALL=C tr -s ' ')"
if [[ "$recognized" == *"nuestros recuerdos"* &&
      "$recognized" == *"todo lo que nos hace nosotros"* &&
      "$recognized" != *"nuestro universo"* ]]; then
  echo "PASS: Recuerdos heading and hero are visible in pixels."
else
  echo "NOT CONFIRMED: required Recuerdos pixels were not recognized; inspect screenshot." >&2
  exit 1
fi
