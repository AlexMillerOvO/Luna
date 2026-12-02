// {{module}}/index.js —— {{一句话职责}}
//
// 契约（见 CONTRACTS.md §4 {{module}}）：
//   create{{Module}}(ctx) → { update(dt), ...对外字段 }
//
// 三条硬约束：
//   1. 只从 ctx 取依赖，不 import 其他模块
//   2. 跨模块副作用只走 ctx.events.emit
//   3. 返回对象必须带 update(dt)

import * as THREE from 'three';
import { registerShowcase } from '../showcase/index.js';

export async function create{{Module}}(ctx) {
  const { events, rng, params, render } = ctx;

  // —— 状态：全部放在闭包里，对外只暴露 getter 或只读字段 ——
  let time = 0;

  // —— 事件接线：跨模块通信只走这里 ——
  // 卸载时记得返回 unsubscribe（由调用方保管），避免重复装配时重复监听
  const off = events.on('{{other:event}}', (payload) => {
    // ...
  });

  function update(dt) {
    time += dt;
    // 逻辑：只读 ctx，不直接调用其他模块的函数
  }

  // —— 对外接口：字段名是契约的一部分，改名字要同步 CONTRACTS.md + stubs.js ——
  const api = {
    update,
    get time() { return time; },
    dispose() { off?.(); },
  };

  return api;
}

// —— showcase：`?show={{module}}` 单跑这个模块，验收靠它 ——
// 要求：清空占位场景 → 打光 → 摆相机 → 自驱动一个演示循环
registerShowcase('{{module}}', async (ctx) => {
  const { scene, camera } = ctx.render;

  // 1. 只添加本模块的展示对象；不要清空 render 的 sky/光照等基础设施
  const api = await create{{Module}}(ctx);

  // 2. 补光：showcase 常常需要比游戏内更亮，否则截图看不清
  scene.add(new THREE.AmbientLight(0xffffff, 1.2));

  // 3. 固定机位：截图要可复现
  camera.position.set(0, 2, 6);
  camera.lookAt(0, 1, 0);

  // 4. 自驱动：渲染由主循环负责，这里只推进自己的状态
  let last = performance.now();
  const tick = (now) => {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    api.update(dt);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);

  return api;
});
