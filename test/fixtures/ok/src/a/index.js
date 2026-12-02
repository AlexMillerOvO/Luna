export function createA(ctx) {
  ctx.events.emit('ping', {});
  ctx.events.on('ping', () => {});
  return { update() {} };
}
