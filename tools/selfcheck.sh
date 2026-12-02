#!/usr/bin/env bash
# 标准自检：编号 / 结构 / 引用 / 裸编号 / 索引一致性
# 用法：bash selfcheck.sh <agents-luna 目录>      退出码 0=过 1=有问题
set -uo pipefail
ROOT=${1:-.}; fail=0
bad(){ printf '✗ %s\n' "$*"; fail=1; }
ok(){  printf '✓ %s\n' "$*"; }

# 1) 标题编号 == 文件名编号
m=0
for f in "$ROOT"/orchestration/[0-9][0-9]_*.md; do
  [ -e "$f" ] || continue
  n=$(basename "$f" | cut -c1-2)
  head -1 "$f" | grep -qE "^# ${n}[ ·:：]" || { bad "编号不一致：$(basename "$f") 首行是「$(head -1 "$f")」"; m=1; }
done
[ $m -eq 0 ] && ok "编排章标题编号一致"

# 2) design 每篇必须有「验收判据」
m=0
for f in "$ROOT"/design/[0-9][0-9]_*.md; do
  [ -e "$f" ] || continue
  grep -qE '^##+ *验收判据' "$f" || { bad "缺验收判据：design/$(basename "$f")"; m=1; }
done
[ $m -eq 0 ] && ok "设计章都有验收判据"

# 3) 文档里出现的 NN_xxx.md 必须真实存在
miss=0
while IFS= read -r p; do
  [ -e "$ROOT/$p" ] || { bad "引用不存在：$p"; miss=1; }
done < <(grep -rhoE '(orchestration|design)/[0-9]{2}_[a-z-]+\.md' "$ROOT" --include='*.md' | sort -u)
while IFS= read -r hit; do
  f=${hit%%:*}; rest=${hit#*:}; tok=${rest#*:}
  d=$(dirname "$f")
  [ -e "$d/$tok" ] || { bad "同目录引用不存在：${f#"$ROOT"/} -> $tok"; miss=1; }
done < <(grep -rnoE '`[0-9]{2}_[a-z-]+\.md`' "$ROOT" --include='*.md' 2>/dev/null | tr -d '`')
[ $miss -eq 0 ] && ok "章节引用全部可达"

# 4) 裸编号：反引号包裹的两位数字（00–13），行内标 allow:bare-number 的豁免
m=0
while IFS= read -r hit; do
  f=${hit%%:*}; rest=${hit#*:}; ln=${rest%%:*}
  line=$(sed -n "${ln}p" "$f" 2>/dev/null)
  case "$line" in *"allow:bare-number"*) continue;; esac
  bad "裸编号：${f#"$ROOT"/}:$ln"
  m=1
done < <(grep -rnoE '`[0-9]{2}`' "$ROOT" --include='*.md' 2>/dev/null)
[ $m -eq 0 ] && ok "无裸编号引用"

# 5) 结构齐备：编排章有「何时读我」，设计章有「定位」与坑表
m=0
for f in "$ROOT"/orchestration/[0-9][0-9]_*.md; do
  [ -e "$f" ] || continue
  grep -q "何时读我" "$f" || { bad "编排章缺「何时读我」：$(basename "$f")"; m=1; }
done
for f in "$ROOT"/design/[0-9][0-9]_*.md; do
  [ -e "$f" ] || continue
  grep -qE '^##+ *定位' "$f" || { bad "设计章缺「定位」：$(basename "$f")"; m=1; }
  grep -qE '^##+ .*(常见坑|必须避开的问题|最常坏|失败模式)' "$f" || { bad "设计章缺坑表：$(basename "$f")"; m=1; }
done
[ $m -eq 0 ] && ok "章节结构齐备"

# 6) 索引覆盖：design/index.md 的 NN_*.md 集合 == design/ 实际文件集合
m=0
idx=$(mktemp); files=$(mktemp)
grep -oE '[0-9]{2}_[a-z-]+\.md' "$ROOT/design/index.md" 2>/dev/null | sort -u > "$idx"
ls "$ROOT"/design/[0-9][0-9]_*.md 2>/dev/null | xargs -n1 basename 2>/dev/null | sort -u > "$files"
while IFS= read -r x; do [ -n "$x" ] && { bad "索引缺：design/$x"; m=1; }; done < <(comm -13 "$idx" "$files")
while IFS= read -r x; do [ -n "$x" ] && { bad "索引多余：design/$x"; m=1; }; done < <(comm -23 "$idx" "$files")
rm -f "$idx" "$files"
[ $m -eq 0 ] && ok "索引与文件一致"

[ $fail -eq 0 ] && { echo PASS; exit 0; } || { echo FAIL; exit 1; }
