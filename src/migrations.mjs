// migrations.mjs —— contracts.json 的版本迁移链（零依赖）
//
// 规则：
//   - 每个迁移函数只负责 "vN → vN+1"，且必须幂等（重复跑结果不变）
//   - 版本号只能递增；改了块结构就要加一个迁移，不能原地改 v1 的含义
//   - 未知版本（低于链、高于工具）一律报错，不猜

import { SCHEMA_VERSION, EMOJI_TO_ENUM, rowRaw } from './blocks.mjs';

// 例：2: (m) => ({ ...m, version: 2, 新字段 })   —— 目前只有 v1，没有迁移
export const MIGRATIONS = {
  // v1 → v2：status 从 emoji 改为枚举；raw 仍渲染 emoji，md 不变
  1: (m) => {
    const out = JSON.parse(JSON.stringify(m));
    for (const b of out.blocks || []) {
      if (b.type !== 'table' || b.kind !== 'events') continue;
      for (const r of b.rows || []) {
        const e = EMOJI_TO_ENUM[r.cells[3]];
        if (e) r.cells[3] = e;
        r.raw = rowRaw(r.cells);
      }
    }
    out.version = 2;
    return out;
  },
};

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

// 仅升级接口定义。各角色需要明确确认新版本，不能自动把旧消费者标为兼容。
export function migrateInterface(model, name, schema) {
  const next = JSON.parse(JSON.stringify(model));
  const spec = next.blocks?.find(b => b.type === 'interface' && b.name === name);
  if (!spec) throw new Error('找不到接口 ' + name);
  spec.version += 1;
  spec.schema = schema;
  return next;
}
