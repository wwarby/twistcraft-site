#!/usr/bin/env bash
# Twistcraft site disk hygiene: list (dry run) or delete this site's regenerable output.
#
#   scripts/clean.sh                 dry run: list everything with sizes, delete nothing
#   scripts/clean.sh --apply         delete what the dry run lists under "Will delete"
#   scripts/clean.sh --apply --deep  also delete installed gems (vendor/, .bundle/)
#
# Only fixed, git-ignored paths inside this checkout that hold no tracked file are deleted.
set -euo pipefail

APPLY=0; DEEP=0
for arg in "$@"; do
  case "$arg" in
    --apply) APPLY=1 ;;
    --deep) DEEP=1 ;;
    -h|--help) sed -n '2,8p' "$0"; exit 0 ;;
    *) echo "Unknown option: $arg" >&2; exit 2 ;;
  esac
done
die() { echo "clean.sh: $*" >&2; exit 1; }

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
[ "$(git -C "$ROOT" rev-parse --show-toplevel 2>/dev/null)" = "$ROOT" ] || die "$ROOT is not a git checkout"
git -C "$ROOT" remote -v | awk '{print $2}' | grep -Eq 'github\.com[:/]wwarby/twistcraft-site(\.git)?$' \
  || die "$ROOT is not a wwarby/twistcraft-site checkout"

free_kb() { { df -k /System/Volumes/Data 2>/dev/null || df -k "$ROOT"; } | awk 'NR==2 {print $4}'; }
human() { awk -v k="${1:-0}" 'BEGIN { if (k >= 1048576) printf "%.1f GB", k/1048576; else if (k >= 1024) printf "%.0f MB", k/1024; else printf "%d KB", k }'; }
size_kb() { du -sk "$1" 2>/dev/null | awk '{print $1}'; }

DEL=(); KEEP=(); CALL=()
consider() {   # relative path, reason, deep-only (0/1)
  local r="$1" why="$2" deep="$3" p="$ROOT/$1"
  [ -e "$p" ] || return 0
  if [ -n "$(git -C "$ROOT" ls-files -- "$r" | head -n 1)" ] || ! git -C "$ROOT" check-ignore -q -- "$r"; then
    CALL+=("$r: not ignored or holds tracked files, left alone"); return 0
  fi
  if [ "$deep" = 1 ] && [ $DEEP = 0 ]; then KEEP+=("$(printf '%10s  %s  (%s, deleted with --deep)' "$(human "$(size_kb "$p")")" "$r" "$why")")
  else DEL+=("$r|$why"); fi
}
consider _site "Jekyll output" 0
consider .jekyll-cache "Jekyll cache" 0
consider .sass-cache "Sass cache" 0
consider .jekyll-metadata "Jekyll metadata" 0
if [ -d "$ROOT/scratch" ]; then
  for s in "$ROOT"/scratch/* "$ROOT"/scratch/.[!.]*; do
    [ -e "$s" ] || continue
    case "$(basename "$s")" in keep) KEEP+=("scratch/keep (never deleted)") ;; *) consider "scratch/$(basename "$s")" "scratch leftovers" 0 ;; esac
  done
fi
consider vendor "installed gems" 1
consider .bundle "Bundler settings" 1

FREE_BEFORE="$(free_kb)"
echo "Twistcraft site disk hygiene: $( [ $APPLY = 1 ] && echo APPLY || echo "DRY RUN (nothing is deleted)")"
echo "Free space: $(human "$FREE_BEFORE")"
echo
echo "== Running for this site"
BUSY="$(ps -axo pid=,args= 2>/dev/null | grep -E 'jekyll|bundle' | grep -F "$ROOT" | grep -v grep || true)"
if [ -n "$BUSY" ]; then echo "$BUSY"; [ $APPLY = 1 ] && die "a Jekyll process for this site is running; stop it first"; else echo "  none"; fi
echo
echo "== Will delete"
TOTAL=0
if [ ${#DEL[@]} -eq 0 ]; then echo "  nothing"; fi
for d in ${DEL[@]+"${DEL[@]}"}; do
  r="${d%%|*}"; kb="$(size_kb "$ROOT/$r")"; TOTAL=$((TOTAL + kb))
  printf '  %10s  %s  (%s)\n' "$(human "$kb")" "$r" "${d#*|}"
done
echo "  total: $(human "$TOTAL")"
echo
echo "== Needs your call"
if [ ${#CALL[@]} -eq 0 ]; then echo "  nothing"; else printf '  %s\n' "${CALL[@]}"; fi
echo
echo "== Keeping"
if [ ${#KEEP[@]} -eq 0 ]; then echo "  nothing"; else printf '  %s\n' "${KEEP[@]}"; fi
echo
[ $APPLY = 1 ] || { echo "Dry run only. Rerun with --apply to delete the items above."; exit 0; }
for d in ${DEL[@]+"${DEL[@]}"}; do
  r="${d%%|*}"
  case "$r" in ""|/*|*..*) die "refusing to delete '$r'" ;; esac
  rm -rf -- "${ROOT:?}/$r"
done
echo "Freed $(human "$TOTAL"). Free space now: $(human "$(free_kb)")."
