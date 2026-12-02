# 回报包示例（对应 D5-007）

> 这是分支交回来的东西。注意第 2 段——贴了命令原文和数字，C0 不需要重测就能判断。

```
【任务 ID】D5-007
【状态】done

【1. 改动清单】
src/weapon/ammo.js      新增 on('ammo:pickup') 监听，按当前武器加备弹（+14 行）
src/weapon/index.js     暴露 addReserve(n)，备弹变化时 emit('hud:dirty', { field: 'reserve' })（+6 行）
src/player/pickup.js    拾取成功后再 emit 一次 'ammo:pickup' 的时机移到判定之后（-2/+2 行）
docs/TUNING.md          §5 弹药补给量补上"霰弹 +8 / 链式 +100"

【2. 实测数据】
$ npm run build && npm run verify -- --ammotest
{
  "pass": true,
  "failures": [],
  "stats": { "ammotest": { "reserveBefore": 48, "reserveAfter": 56 } }
}
exit 0

手动路径复验（真实点击 + 走到弹药箱）：
  备弹 48 → 56，HUD 数字同帧变化，音效触发 1 次
  再走一次同一个箱子（已拾取）：备弹不变，符合预期

【3. 契约变更】
无。ammo:pickup 的载荷 { amount } 未变；新增的 hud:dirty 是 hud 内部刷新信号，
不跨模块，不需要进契约表。

【4. 未解决 / 需 C0 决策】
- 目前备弹没有上限，链式机枪理论上可以超过 300。要不要设上限、超了怎么处理
  （丢弃 / 折算成别的资源），需要 C0 拍板。
- 弹药箱拾取后消失，但没有做"刷新计时"。如果后续要做资源再生，需要 C0 定规则。

【5. 截图】
docs/shots/ammo-pickup.png
```

## C0 收到之后做三件事

1. **对 ID**：`D5-007` 对应派活包 `D5-007` ✓。
2. **复核判据**：自己跑一次 `--ammotest`，确认 `reserveAfter > reserveBefore` ✓（不看文字只信数字）。
3. **查越界**：`git status` 里只有 `src/weapon/`、`src/player/pickup.js`、`docs/TUNING.md`，没有碰 `src/core/` 和别人目录 ✓。

三条都过，才进集成；任一不过，退回并写明哪条。

## 这段回报为什么合格

- 状态是 `done` 而不是"基本完成"——判据全过才敢这么写。
- 第 2 段有命令原文、退出码、前后对比，还补了"重复拾取"的负向验证。
- 第 3 段明确区分了"跨模块契约"和"模块内部信号"，没有把内部信号污染进契约表。
- 第 4 段主动交出了两个它不该自己拍板的点（备弹上限、刷新规则），而不是自行决定。
