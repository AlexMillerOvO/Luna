import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

// root 由调用方固定。逐级检查也能识别指向不存在目标的符号链接。
export function safePath(root, relative) {
  if (typeof relative !== 'string' || !relative || /[\0:]/.test(relative) ||
      path.win32.isAbsolute(relative) || relative.split(/[\\/]/).includes('..')) {
    throw new Error(`非法项目路径 ${relative}`);
  }
  let target = root;
  for (const part of relative.split(/[\\/]/)) {
    if (!part || part === '.') continue;
    target = path.join(target, part);
    if (fs.lstatSync(target, { throwIfNoEntry: false })?.isSymbolicLink()) {
      throw new Error(`项目路径包含符号链接 ${relative}`);
    }
  }
  if (target === root) throw new Error('不能以项目根目录作为文件');
  return target;
}

export function writeAtomic(root, relative, content) {
  const target = safePath(root, relative);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = target + '.' + randomBytes(12).toString('hex') + '.tmp';
  try {
    fs.writeFileSync(tmp, content, { flag: 'wx', mode: 0o600 });
    fs.renameSync(tmp, target);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  return target;
}
