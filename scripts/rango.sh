#!/bin/sh
# rango from one line, even on a computer without Node.js.
#   curl -fsSL https://cdn.jsdelivr.net/npm/rango-app/scripts/rango.sh | sh                          the app
#   curl -fsSL https://cdn.jsdelivr.net/npm/rango-app@<version>/scripts/rango.sh | sh -s -- hm1.…   join a team
# Node.js missing or too old: the official build from nodejs.org, checked against
# its published SHA-256, goes in ~/.local/share/rango/node (no sudo, nothing
# else touched). Then `npx rango-app@latest app` (or `join`, which asks before
# sharing): it checks the rest (git, Claude Code, GitHub CLI) and installs what is missing.
set -eu

case "${1:-}" in
  "") set -- app ;;
  hm1.*) set -- join "$1" ;;
  *) echo "rango: il manque l'invitation (la ligne hm1.… envoyée par l'hôte)." >&2; exit 2 ;;
esac

say() { echo "rango: $*"; }
major() { "$1" -p 'process.versions.node.split(".").map(Number)' 2>/dev/null | tr -d '[] \n'; }
# Node 22.18 or later (what rango needs).
recent() { v=$(major "$1") || return 1; set -- $(echo "$v" | tr ',' ' '); [ "${1:-0}" -gt 22 ] || { [ "${1:-0}" -eq 22 ] && [ "${2:-0}" -ge 18 ]; }; }

dir="${HM_NODE_DIR:-${XDG_DATA_HOME:-$HOME/.local/share}/rango/node}"
if [ -x "$dir/bin/node" ] && recent "$dir/bin/node"; then
  PATH="$dir/bin:$PATH"
elif command -v node >/dev/null 2>&1 && recent node && command -v npx >/dev/null 2>&1; then
  :
else
  case "$(uname -s)" in Darwin) os=darwin ;; Linux) os=linux ;; *) say "système non pris en charge : $(uname -s). Installe Node.js (https://nodejs.org), puis : npx rango-app@latest $*" >&2; exit 1 ;; esac
  case "$(uname -m)" in x86_64 | amd64) arch=x64 ;; arm64 | aarch64) arch=arm64 ;; *) say "processeur non pris en charge : $(uname -m). Installe Node.js (https://nodejs.org), puis relance cette ligne." >&2; exit 1 ;; esac
  base="${HM_NODE_DIST:-https://nodejs.org/dist/latest-v24.x}"
  sums=$(curl -fsSL "$base/SHASUMS256.txt") || { say "impossible de joindre nodejs.org pour installer Node.js." >&2; exit 1; }
  line=$(printf '%s\n' "$sums" | grep " node-v[0-9.]*-$os-$arch\.tar\.gz\$" | head -n 1)
  [ -n "$line" ] || { say "pas de Node.js officiel pour $os-$arch." >&2; exit 1; }
  sum=${line%% *}; file=${line##* }
  say "Node.js n'est pas installé : je l'installe pour toi, rien que dans ton dossier ($file)…"
  tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
  curl -fsSL "$base/$file" -o "$tmp/$file"
  if command -v sha256sum >/dev/null 2>&1; then got=$(sha256sum "$tmp/$file" | cut -d' ' -f1); else got=$(shasum -a 256 "$tmp/$file" | cut -d' ' -f1); fi
  [ "$got" = "$sum" ] || { say "le téléchargement de Node.js ne correspond pas à son empreinte officielle : abandon." >&2; exit 1; }
  rm -rf "$dir"; mkdir -p "$dir"
  tar -xzf "$tmp/$file" -C "$dir" --strip-components=1
  rm -rf "$tmp"; trap - EXIT # exec below would skip the trap
  PATH="$dir/bin:$PATH"
  case "$dir" in "$HOME"/*) shown="~/${dir#"$HOME"/}" ;; *) shown=$dir ;; esac
  say "✓ Node.js $(node -v) dans $shown"
fi
export PATH

# Piped into sh, stdin is this script: give rango its terminal back for its questions.
if (exec </dev/tty) 2>/dev/null; then exec npx --yes rango-app@latest "$@" </dev/tty; fi
exec npx --yes rango-app@latest "$@"
