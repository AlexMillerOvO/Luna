// migrations.mjs —— contracts.json 的版本迁移链（零依赖）
//
// 规则：
//   - 每个迁移函数只负责 "vN → vN+1"，且必须幂等（重复跑结果不变）
//   - 版本号只能递增；改了块结构就要加一个迁移，不能原地改 v1 的含义
//   - 未知版本（低于链、高于工具）一律报错，不猜

import { SCHEMA_VERSION } from './blocks.mjs';

// 例：2: (m) => ({ ...m, version: 2, 新字段 })   —— 目前只有 v1，没有迁移
export const MIGRATIONS = {};

export function migrate(model, target = SCHEMA_VERSION) {
  let m = model;
  const steps = [];
  while ((m.version ?? 0) < target) {
    const from = m.version ?? 0;
    const fn = MIGRATIONS[from];
    if (!fn) throw new Error(`缺少 v${from} → v${from + 1} 的迁移，无法升级到 v${target}`);
    m = fn(m);
    if (m.version !== from + 1) throw new Error(`v${from} 的迁移没有把 version 设为 ${from + 1}`);
    steps.push(`v${from} → v${m.version}`);
  }
  return { model: m, steps };
}

export { SCHEMA_VERSION };
