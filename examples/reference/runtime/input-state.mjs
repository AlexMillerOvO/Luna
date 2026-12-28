// 键盘/鼠标输入状态的最小可运行样例。零依赖，node 直接运行。
import assert from 'node:assert/strict';

export function createInputState() {
  const down = new Set();
  const pressed = new Set();
  const released = new Set();
  let pointer = { x: 0, y: 0, down: false, pressed: false, released: false };

  return {
    keyDown(code) {
      if (down.has(code)) return false; // 自动重复不算新的一次边沿
      down.add(code);
      pressed.add(code);
      return true;
    },
    keyUp(code) {
      if (!down.has(code)) return false;
      down.delete(code);
      released.add(code);
      return true;
    },
    pointerDown(x, y) {
      pointer.x = x;
      pointer.y = y;
      if (pointer.down) return false;
      pointer.down = true;
      pointer.pressed = true;
      return true;
    },
    pointerUp(x, y) {
      pointer.x = x;
      pointer.y = y;
      if (!pointer.down) return false;
      pointer.down = false;
      pointer.released = true;
      return true;
    },
    pointerMove(x, y) {
      pointer.x = x;
      pointer.y = y;
    },
    isDown(code) { return down.has(code); },
    wasPressed(code) { return pressed.has(code); },
    wasReleased(code) { return released.has(code); },
    snapshot() {
      return Object.freeze({
        down: Object.freeze([...down]),
        pressed: Object.freeze([...pressed]),
        released: Object.freeze([...released]),
        pointer: Object.freeze({ ...pointer }),
      });
    },
    endFrame() {
      pressed.clear();
      released.clear();
      pointer.pressed = false;
      pointer.released = false;
    },
    clear() {
      down.clear();
      pressed.clear();
      released.clear();
      pointer = { x: 0, y: 0, down: false, pressed: false, released: false };
    },
  };
}

// 客户端坐标 -> 绘制缓冲区坐标：CSS 缩放与 DPR 都通过这个比例吸收。
export function clientToCanvas(clientX, clientY, rect, bufferWidth, bufferHeight) {
  return {
    x: (clientX - rect.left) * (bufferWidth / rect.width),
    y: (clientY - rect.top) * (bufferHeight / rect.height),
  };
}

const input = createInputState();

// 边沿：按住只产生一次 pressed，松开只产生一次 released。
assert.equal(input.keyDown('KeyW'), true);
assert.equal(input.keyDown('KeyW'), false);
assert.equal(input.isDown('KeyW'), true);
assert.equal(input.wasPressed('KeyW'), true);
assert.equal(input.wasReleased('KeyW'), false);
input.endFrame();
assert.equal(input.wasPressed('KeyW'), false);
assert.equal(input.isDown('KeyW'), true);
assert.equal(input.keyUp('KeyW'), true);
assert.equal(input.wasReleased('KeyW'), true);
assert.equal(input.keyUp('KeyW'), false);
input.endFrame();
console.log('ok key edges');

// 一帧只采样一次，多个固定步复用同一份快照。
input.keyDown('Space');
const frame = input.snapshot();
input.endFrame();
input.keyDown('KeyE');
assert.ok(frame.pressed.includes('Space'));
assert.ok(!frame.pressed.includes('KeyE'));
assert.ok(Object.isFrozen(frame.pressed));
assert.ok(!input.wasPressed('Space'));
console.log('ok frame snapshot frozen');

// 失焦：清掉所有按住状态与尚未消费的边沿，避免“卡键”。
input.pointerDown(10, 20);
input.clear();
assert.equal(input.isDown('Space'), false);
assert.equal(input.wasPressed('KeyE'), false);
assert.equal(input.snapshot().pointer.down, false);
console.log('ok blur clears state');

// 坐标换算：800x600 的 CSS 画布、DPR 2 的缓冲区，中心仍是中心。
const rect = { left: 100, top: 50, width: 800, height: 600 };
assert.deepEqual(clientToCanvas(500, 350, rect, 1600, 1200), { x: 800, y: 600 });
assert.deepEqual(clientToCanvas(100, 50, rect, 800, 600), { x: 0, y: 0 });
assert.deepEqual(clientToCanvas(900, 650, rect, 800, 600), { x: 800, y: 600 });
console.log('ok pointer mapping');
