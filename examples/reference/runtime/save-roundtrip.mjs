// 存档/读档的最小可运行样例：版本、迁移、校验、损坏降级、可注入存储。
// 零依赖，node 直接运行。
import assert from 'node:assert/strict';

export const SAVE_KEY = 'luna.reference.save';
export const CURRENT_VERSION = 2;

export function defaultSave() {
  return {
    version: CURRENT_VERSION,
    seed: 1,
    level: 1,
    hp: 100,
    inventory: [],
    settings: { muted: false },
  };
}

// 测试注入用；浏览器里替换成 window.localStorage。
export function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(key) { return map.has(key) ? map.get(key) : null; },
    setItem(key, value) { map.set(key, String(value)); },
    removeItem(key) { map.delete(key); },
    dump() { return Object.fromEntries(map); },
  };
}

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const intInRange = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

// 只做前进迁移；未知的未来版本留给更新的代码处理。
export function migrate(raw) {
  let save = { ...raw };
  if (save.version === 0) {
    save = {
      version: 1,
      seed: 1,
      level: save.level,
      hp: save.hp,
      inventory: [],
      muted: save.muted,
    };
  }
  if (save.version === 1) {
    save = {
      version: 2,
      seed: save.seed,
      level: save.level,
      hp: save.hp,
      inventory: save.inventory,
      settings: { muted: save.muted },
    };
  }
  return save;
}

// 逐字段校验并用默认值修复；返回干净存档和问题列表。
export function sanitize(raw) {
  const issues = [];
  const save = defaultSave();
  if (!isRecord(raw)) return { save, issues: ['not an object'] };
  if (raw.version !== CURRENT_VERSION) issues.push('version');
  if (intInRange(raw.seed, 0, 0xffffffff)) save.seed = raw.seed; else issues.push('seed');
  if (intInRange(raw.level, 1, 99)) save.level = raw.level; else issues.push('level');
  if (intInRange(raw.hp, 0, 100)) save.hp = raw.hp; else issues.push('hp');
  if (Array.isArray(raw.inventory)) {
    const kept = raw.inventory.filter((item) => typeof item === 'string').slice(0, 32);
    if (kept.length !== raw.inventory.length) issues.push('inventory');
    save.inventory = kept;
  } else {
    issues.push('inventory');
  }
  if (isRecord(raw.settings) && typeof raw.settings.muted === 'boolean') {
    save.settings.muted = raw.settings.muted;
  } else {
    issues.push('settings');
  }
  return { save, issues };
}

function backup(storage, key, text) {
  try {
    storage.setItem(key + '.broken', text);
  } catch {
    // 备份失败不影响降级：游戏仍然要能启动。
  }
}

export function createSaveStore({ storage, key = SAVE_KEY } = {}) {
  assert.ok(storage, '需要注入 storage');
  return {
    load() {
      let text;
      try {
        text = storage.getItem(key);
      } catch (error) {
        return {
          ok: false,
          status: 'storage-unavailable',
          save: defaultSave(),
          issues: [String(error.name || error)],
        };
      }
      if (text === null || text === undefined) {
        return { ok: false, status: 'empty', save: defaultSave(), issues: [] };
      }
      let raw;
      try {
        raw = JSON.parse(text);
      } catch {
        backup(storage, key, text);
        return { ok: false, status: 'corrupt-json', save: defaultSave(), issues: ['JSON.parse'] };
      }
      if (!isRecord(raw) || !intInRange(raw.version, 0, 0xffffffff)) {
        backup(storage, key, text);
        return { ok: false, status: 'invalid-shape', save: defaultSave(), issues: ['version'] };
      }
      if (raw.version > CURRENT_VERSION) {
        backup(storage, key, text);
        return {
          ok: false,
          status: 'future-version',
          save: defaultSave(),
          issues: [`v${raw.version}`],
        };
      }
      const migrated = migrate(raw);
      const { save, issues } = sanitize(migrated);
      const status = raw.version < CURRENT_VERSION
        ? 'migrated'
        : issues.length ? 'repaired' : 'loaded';
      return {
        ok: true,
        status,
        save,
        migratedFrom: raw.version < CURRENT_VERSION ? raw.version : null,
        issues,
      };
    },
    save(state) {
      const { save } = sanitize({ ...state, version: CURRENT_VERSION });
      const text = JSON.stringify(save);
      try {
        storage.setItem(key, text);
      } catch (error) {
        return {
          ok: false,
          status: 'write-failed',
          error: String(error.name || error),
          save,
        };
      }
      return { ok: true, status: 'saved', save, bytes: text.length };
    },
    clear() {
      try {
        storage.removeItem(key);
        return true;
      } catch {
        return false;
      }
    },
  };
}

// 1) 写入后换一个 store 实例读取，内容一致且带 version。
const storage = memoryStorage();
const store = createSaveStore({ storage });
const saved = store.save({
  seed: 42,
  level: 3,
  hp: 77,
  inventory: ['key', 'lamp'],
  settings: { muted: true },
});
assert.equal(saved.ok, true);
assert.equal(saved.status, 'saved');
const loaded = createSaveStore({ storage }).load();
assert.equal(loaded.ok, true);
assert.equal(loaded.status, 'loaded');
assert.deepEqual(loaded.save, {
  version: CURRENT_VERSION,
  seed: 42,
  level: 3,
  hp: 77,
  inventory: ['key', 'lamp'],
  settings: { muted: true },
});
assert.equal(JSON.parse(storage.getItem(SAVE_KEY)).version, CURRENT_VERSION);
console.log('ok save roundtrip v2');

// 2) 空存储给默认值，不算错误。
const empty = memoryStorage();
const emptyLoad = createSaveStore({ storage: empty }).load();
assert.equal(emptyLoad.status, 'empty');
assert.deepEqual(emptyLoad.save, defaultSave());
console.log('ok empty storage uses defaults');

// 3) 损坏 JSON：降级默认存档、备份原文、不抛异常。
const bad = memoryStorage({ [SAVE_KEY]: '{"version":2,' });
const corrupted = createSaveStore({ storage: bad }).load();
assert.equal(corrupted.ok, false);
assert.equal(corrupted.status, 'corrupt-json');
assert.deepEqual(corrupted.save, defaultSave());
assert.equal(bad.getItem(SAVE_KEY + '.broken'), '{"version":2,');
console.log('ok corrupt json falls back');

// 4) 未来版本：不加载也不覆盖主存档，只在备份里保留。
const futureRaw = JSON.stringify({
  version: 99,
  seed: 9,
  level: 9,
  hp: 9,
  inventory: [],
  settings: { muted: false },
});
const future = memoryStorage({ [SAVE_KEY]: futureRaw });
const futureLoad = createSaveStore({ storage: future }).load();
assert.equal(futureLoad.ok, false);
assert.equal(futureLoad.status, 'future-version');
assert.deepEqual(futureLoad.save, defaultSave());
assert.equal(future.getItem(SAVE_KEY), futureRaw);
console.log('ok future version rejected');

// 5) 旧版本 v0 -> v1 -> v2 迁移。
const legacy = memoryStorage({
  [SAVE_KEY]: JSON.stringify({ version: 0, level: 4, hp: 50, muted: true }),
});
const migrated = createSaveStore({ storage: legacy }).load();
assert.equal(migrated.ok, true);
assert.equal(migrated.status, 'migrated');
assert.equal(migrated.migratedFrom, 0);
assert.equal(migrated.save.version, CURRENT_VERSION);
assert.equal(migrated.save.level, 4);
assert.equal(migrated.save.hp, 50);
assert.equal(migrated.save.settings.muted, true);
assert.deepEqual(migrated.save.inventory, []);
console.log('ok v0 migrated');

// 6) 字段类型 / 范围错误：逐项回退默认值并报告 issues。
const brokenFields = memoryStorage({
  [SAVE_KEY]: JSON.stringify({
    version: 2,
    seed: 'oops',
    level: -3,
    hp: 999,
    inventory: [1, 'key', 2],
    settings: { muted: 'yes' },
  }),
});
const repaired = createSaveStore({ storage: brokenFields }).load();
assert.equal(repaired.ok, true);
assert.equal(repaired.status, 'repaired');
assert.equal(repaired.save.seed, 1);
assert.equal(repaired.save.level, 1);
assert.equal(repaired.save.hp, 100);
assert.deepEqual(repaired.save.inventory, ['key']);
assert.equal(repaired.save.settings.muted, false);
assert.ok(repaired.issues.length >= 4);
console.log('ok invalid fields repaired');

// 7) 写入配额错误：返回失败结果，不向主循环抛异常。
const full = memoryStorage();
const originalSetItem = full.setItem;
full.setItem = (key, value) => {
  if (key === SAVE_KEY) {
    const error = new Error('quota');
    error.name = 'QuotaExceededError';
    throw error;
  }
  originalSetItem(key, value);
};
const failed = createSaveStore({ storage: full }).save({ seed: 5 });
assert.equal(failed.ok, false);
assert.equal(failed.status, 'write-failed');
assert.equal(failed.error, 'QuotaExceededError');
console.log('ok quota error contained');

// 8) 读取被浏览器拒绝：降级默认存档、标记原因。
const blocked = {
  getItem() {
    const error = new Error('denied');
    error.name = 'SecurityError';
    throw error;
  },
  setItem() {},
  removeItem() {},
};
const unreadable = createSaveStore({ storage: blocked }).load();
assert.equal(unreadable.ok, false);
assert.equal(unreadable.status, 'storage-unavailable');
assert.deepEqual(unreadable.save, defaultSave());
console.log('ok blocked storage degraded');
