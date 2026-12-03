// core：示例模块，只做一件事——开局发一条事件
export function createCore(ctx) {
  ctx.events.emit('game:start', { wave: 1 });
  return { update() {} };
}
