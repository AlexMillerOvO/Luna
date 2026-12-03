// hud：示例模块——收一条事件，发一条事件
let sent = false;

export function createHud(ctx) {
  ctx.events.on('game:start', () => {});
  return {
    update() {
      if (sent) return;
      sent = true;
      ctx.events.emit('hud:toast', { text: 'ready' });
    },
  };
}
