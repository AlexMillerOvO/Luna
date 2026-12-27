// task board 与 artifact bus 共用的单机文件锁。活进程持有的锁不会因操作耗时而被回收。
import fs from 'node:fs';
import path from 'node:path';

function abandoned(file) {
  try {
    const st = fs.lstatSync(file);
    if (!st.isFile() || Date.now() - st.mtimeMs < 10000) return false;
    const text = fs.readFileSync(file, 'utf8');
    let pid;
    try { pid = JSON.parse(text)?.pid; } catch { /* 创建锁后进程中断，内容不完整 */ }
    if (Number.isInteger(pid) && pid > 0) {
      try { process.kill(pid, 0); return false; }
      catch (e) { if (e.code !== 'ESRCH') return false; }
    }
    const current = fs.lstatSync(file);
    return current.ino === st.ino && current.mtimeMs === st.mtimeMs;
  } catch { /* 写者刚释放 */ }
  return false;
}

export function withFileLock(file, fn) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const start = Date.now();
  let fd;
  while (fd === undefined) {
    try { fd = fs.openSync(file, 'wx', 0o600); }
    catch (e) {
      if (e.code !== 'EEXIST') throw e;
      if (abandoned(file)) {
        try { fs.unlinkSync(file); } catch (err) { if (err.code !== 'ENOENT') throw err; }
        continue;
      }
      if (Date.now() - start > 3000) throw new Error('获取锁超时（另一个进程正在写）');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }
  try {
    fs.writeSync(fd, JSON.stringify({ pid: process.pid, at: Date.now() }));
    return fn();
  } finally {
    try { fs.closeSync(fd); } finally { fs.unlinkSync(file); }
  }
}
