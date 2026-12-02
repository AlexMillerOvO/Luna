# 派活包示例（补一条断掉的补给链）

> 场景：地图上有弹药箱，走过去没有任何反馈，备弹不涨。C0 先自己诊断，定位到根因，再派活。
> 注意第 3 段——它决定了分支是"一次改对"还是"连做几轮错方向"。

```
【任务 ID】D5-007
【归属】D5 表现与流程

【目标】
走到弹药箱上，备弹 48 → 56，HUD 的备弹数字同步变化。

【现状与根因】
现象：地图上有弹药箱，走过去没有提示、没有音效，备弹不变。

位置：
  src/player/pickup.js:62   拾取判定命中后 emit('ammo:pickup', { amount: 8 })
  src/weapon/ammo.js        全文件没有 on('ammo:pickup')

根因：事件发出去了，消费方从来没接。拾取判定本身是对的，
      补给只是"发了个没人听的通知"。

证据：手动 emit 一条 ammo:pickup，备弹 48 → 48，控制台无报错；
      全项目搜索 `ammo:pickup`，只有 emit 一处，没有任何 on。

修正方向：在 weapon 侧监听该事件，把 amount 加到当前武器的备弹，
        并通知 HUD 刷新数字。

【可改】src/weapon/**、src/player/pickup.js
【可读】src/hud/、docs/TUNING.md
【禁改】src/core/、其他分支目录

【契约影响】
零契约变更。ammo:pickup 已在 CONTRACTS.md §3 登记，载荷 { amount } 不变。

【命令】npm run build && npm run verify -- --ammotest
【判据】ammotest.reserveAfter > ammotest.reserveBefore，退出码 0
【截图】docs/shots/ammo-pickup.png（HUD 备弹数字变化前后各一张）

【禁止】
- 不执行任何 git 写命令
- 不改 src/core/
- 不改白名单以外的目录
- 不新增依赖

【回报】
按 6 段格式。第 2 段必须贴 ammotest 的完整输出（前后两个数字），
并说明监听为什么放在 weapon 侧而不是 player 侧。
```

## 这个派活包为什么有效

| 段 | 作用 |
| --- | --- |
| 目标 | 写的是**可观察行为**（48→56、HUD 同步），不是"修一下补给" |
| 现状与根因 | 两处行号 + 一句因果链，分支不用重新排查 |
| 证据 | 给了复现方式（手动 emit 一次 + 全项目搜索），分支能自己验证是否修对 |
| 判据 | `reserveAfter > reserveBefore` 是可判定的关系，不是观感 |
| 禁止 | 白名单 + 黑名单都给了，防止"顺手修一下" |

## 一个反例

```
【目标】修一下拾取
【现状】拾取有问题
【验收】看着能捡就行
```

分支只能猜：是判定半径不对？是提示没显示？是音效没播？还是补给真的没加？
猜错也不报错，因为"看着能捡"没有定义。**这类派活包必须退回重写。**
