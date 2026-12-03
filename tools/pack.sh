#!/bin/sh
# 打包测试包：产出 luna-cli-<版本>.tar.gz（含包根 AGENTS.md，DSH 一进目录就能读）
# 用法：tools/pack.sh [输出目录]
set -e
ROOT=$(cd "$(dirname "$0")/.." && pwd)
VER=$(node -p "require('$ROOT/package.json').version")
OUT=${1:-$HOME/Downloads}
NAME="luna-cli-$VER"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

mkdir -p "$WORK/$NAME/agents-luna"
git -C "$ROOT" archive --format=tar HEAD | tar -x -C "$WORK/$NAME/agents-luna"
cp "$ROOT/templates/package-AGENTS.md" "$WORK/$NAME/AGENTS.md"
sed "s/{{VERSION}}/$VER/g" "$ROOT/templates/package-README.md" > "$WORK/$NAME/使用说明.md"

tar -czf "$OUT/$NAME.tar.gz" -C "$WORK" "$NAME"
echo "✓ $OUT/$NAME.tar.gz"
echo "  $(tar -tzf "$OUT/$NAME.tar.gz" | wc -l | tr -d ' ') 项"
