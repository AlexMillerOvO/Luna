import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { safePath } from './core/paths.mjs';
import { cardText } from './wiki/cards.mjs';
import { artifactHash } from './evidence.mjs';

const standard=fileURLToPath(new URL('../',import.meta.url));
function check(ok,message) { if (!ok) throw new Error(message); }

// 每次加载一个项目时，每个文件最多解析一次。本地设计优先，找不到文件才查内置章节。
export function slice(root, ref, cache=new Map()) {
  const match = /^(design\/[^#\r\n\\]+)#([\w-]+)$/.exec(ref);
  check(match, `切片应为 design/文档#锚点，收到 ${ref}`);
  const [, source, id] = match;
  const rel = source.endsWith('.md') ? source : source + '.md';
  if (!cache.has(rel)) {
    let file = safePath(root, rel);
    if (!fs.existsSync(file) && /^design\/(?:\d\d_[\w-]+|reference\/[\w-]+\/[\w-]+)\.md$/.test(rel)) file = safePath(standard, rel);
    check(fs.existsSync(file) && fs.statSync(file).isFile(), `找不到普通切片文件 ${ref}`);
    const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
    const markers = [...text.matchAll(/^[ \t]*<!--[ \t]*slice:[ \t]*([\w-]+)[ \t]*-->[ \t]*$/gm)];
    const sections = new Map();
    markers.forEach((marker, i) => {
      const key = marker[1];
      check(!sections.has(key), `切片锚点重复 ${rel}#${key}`);
      sections.set(key, text.slice(marker.index + marker[0].length, markers[i + 1]?.index).trim());
    });
    cache.set(rel, { sections, builtin: file === path.join(standard, rel) });
  }
  const { sections, builtin } = cache.get(rel);
  const body = sections.get(id);
  check(body, `找不到切片或切片为空 ${ref}`);
  const citation={source:builtin?'builtin':'project',path:rel,anchor:id,digest:artifactHash(body)};
  return { body, citation, card: builtin ? cardText(body) : undefined };
}

