import fs from 'node:fs';
import path from 'node:path';

export function nativeTeam() {
  // 原生：本进程跑在 DSH 里，且安装目录里确实带了 dsh-agent-team
  const inst = process.env.DSH_INSTALL_DIR || '';
  // DSH_INSTALL_DIR 指向 asar 内部的虚拟路径，取它前面那段真实文件
  const m = inst.match(/^(.*?\.asar)/);
  const cands = [m && m[1], inst && path.join(inst, 'app.asar')].filter(Boolean);
  if (process.env.DSH_INSTALL_DIR || process.env.DSH_HOME) {
    for (const cand of cands) {
      try {
        if (!fs.existsSync(cand)) continue;
        const fd = fs.openSync(cand, 'r');
        const b = Buffer.alloc(8 * 1024 * 1024);
        const n = fs.readSync(fd, b, 0, b.length, 0);
        fs.closeSync(fd);
        if (b.subarray(0, n).includes('dsh-agent-team')) return true;
      } catch { /* 读不到就当没有 */ }
    }
  }
  return false;
}
