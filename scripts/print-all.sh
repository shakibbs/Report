#!/usr/bin/env bash
# Prints every company × report to PDF with headless Chromium and checks page limits (spec §5).
# Usage: scripts/print-all.sh [output-dir]   (default: ./out)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:-$ROOT/out}"
CHROME="${CHROME:-chromium}"
mkdir -p "$OUT"

declare -A MAX=( [snapshot]=1 [caseAssessment]=12 [signalCard]=2 [peMemo]=5 )
COMPANIES="sunpeak-solar meridian-recovery harborline-insurance brightnest-home tallyfold-software cobblestone-market"
fail=0

for company in $COMPANIES; do
  for report in snapshot caseAssessment signalCard peMemo; do
    pdf="$OUT/$company-$report.pdf"
    "$CHROME" --headless --disable-gpu --no-pdf-header-footer --virtual-time-budget=5000 \
      --print-to-pdf="$pdf" "file://$ROOT/index.html?company=$company&report=$report" >/dev/null 2>&1
    if [ ! -s "$pdf" ]; then
      printf "FAIL  %-22s %-15s (no PDF produced)\n" "$company" "$report"
      fail=1
      continue
    fi
    pages=$(pdfinfo "$pdf" | awk '/^Pages:/ {print $2}')
    if [ "$pages" -le "${MAX[$report]}" ]; then
      printf "OK    %-22s %-15s %2s page(s) (max %s)\n" "$company" "$report" "$pages" "${MAX[$report]}"
    else
      printf "OVER  %-22s %-15s %2s page(s) (max %s)\n" "$company" "$report" "$pages" "${MAX[$report]}"
      fail=1
    fi
  done
done

echo "PDFs written to $OUT"
exit $fail
