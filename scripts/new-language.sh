#!/usr/bin/env bash
# Creates the page stubs for one language, e.g.  scripts/new-language.sh fr
# Then translate _data/i18n/<code>.yml (copy en.yml), add a localised App Store
# badge at assets/img/badges/app-store-<code>.svg and screenshots at
# assets/img/screens/game-<code>.{webp,jpg}, and set enabled: true in _data/languages.yml.
set -euo pipefail
cd "$(dirname "$0")/.."
code="${1:?usage: scripts/new-language.sh <code from _data/languages.yml>}"
slug=$(ruby -ryaml -e 'l = YAML.load_file("_data/languages.yml").find { |x| x["code"].to_s == ARGV[0] } or abort("unknown code"); puts l["slug"]' "$code")
[ -n "$slug" ] || { echo "English lives at the root"; exit 1; }
mkdir -p "$slug/privacy" "$slug/support"
for page in home privacy support; do
  case $page in
    home)    dir="$slug";         suffix='""';        layout=home ;;
    privacy) dir="$slug/privacy"; suffix='privacy/'; layout=page ;;
    support) dir="$slug/support"; suffix='support/'; layout=page ;;
  esac
  if [ "$page" = home ]; then
    printf -- '---\nlayout: %s\nlang: "%s"\nkey: %s\npath_suffix: %s\n---\n' "$layout" "$code" "$page" "$suffix" > "$dir/index.html"
  else
    # Privacy and support bodies are shared with English: copy the body, change the front matter.
    sed -e "s/^lang: en$/lang: \"$code\"/" "${page}/index.html" > "$dir/index.html"
  fi
done
[ -f "_data/i18n/$code.yml" ] || cp _data/i18n/en.yml "_data/i18n/$code.yml"
echo "Created $slug/. Now translate _data/i18n/$code.yml and set enabled: true for $code in _data/languages.yml."
