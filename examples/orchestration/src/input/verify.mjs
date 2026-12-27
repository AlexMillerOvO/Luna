// 以注入的锁状态模拟浏览器 pointerlockchange。
const player = { hp: 100, state: 'playing' };
function onPointerLockChange(locked) {
  if (!locked && player.state === 'playing') player.state = 'paused';
}
onPointerLockChange(true);
onPointerLockChange(process.argv.includes('--keep-lock'));
console.log(JSON.stringify(player));
