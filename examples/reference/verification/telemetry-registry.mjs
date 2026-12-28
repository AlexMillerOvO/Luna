// 事件注册表与流验证的最小样例：先声明事件 manifest，再从模拟事件流核对
// 未声明 id、开始/结束配对、重复开始/结束、测试流量标记、PII 与参数类型白名单。
// 零依赖，仅用 Node 内置模块；在仓库根运行 node examples/reference/verification/telemetry-registry.mjs 退出 0。
import assert from 'node:assert/strict';

const STABLE_ID = /^[a-z][a-z0-9_]*$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?\d[\d\s-]{6,}$/;
const PII_WORDS = new Set([
  'email', 'e_mail', 'name', 'full_name', 'user_name', 'username', 'player_name',
  'phone', 'mobile', 'address', 'ip', 'user_id', 'player_id', 'device_id',
  'account_id', 'token', 'password', 'openid',
]);

// 事件清单在接线之前写定：id 稳定、参数类型与白名单在这里一次性声明。
const MANIFEST = {
  name: 'prototype-playtest',
  schemaVersion: 1,
  events: {
    run_start: {
      params: { mode: { type: 'enum', values: ['normal', 'daily'] } },
    },
    level_start: {
      params: { levelId: { type: 'enum', values: ['level_1', 'level_2'] } },
    },
    progress_changed: {
      params: {
        value: { type: 'int', min: 0, max: 100 },
        step: { type: 'enum', values: ['collect', 'defeat_boss'] },
      },
    },
    level_end: {
      params: {
        success: { type: 'bool' },
        score: { type: 'int', min: 0, max: 999999 },
      },
    },
    run_end: {
      params: {
        outcome: { type: 'enum', values: ['win', 'lose', 'quit'] },
        durationMs: { type: 'int', min: 0, max: 24 * 60 * 60 * 1000 },
      },
    },
  },
};

function normalizeKey(key) {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase();
}

function isPiiKey(key) {
  const normalized = normalizeKey(key);
  return PII_WORDS.has(normalized)
    || /(^|_)(email|phone|mobile|password|address)($|_)/.test(normalized);
}

function looksLikePii(value) {
  return typeof value === 'string' && (EMAIL.test(value) || PHONE.test(value));
}

function validateManifest(manifest) {
  const errors = [];
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    errors.push({ code: 'invalid_manifest', message: 'manifest 必须是对象' });
    return { ok: false, errors };
  }
  const events = manifest.events;
  if (!events || typeof events !== 'object' || Array.isArray(events) || Object.keys(events).length === 0) {
    errors.push({ code: 'empty_manifest', message: 'manifest 至少声明一个事件' });
  }
  for (const [id, definition] of Object.entries(events || {})) {
    if (!STABLE_ID.test(id)) {
      errors.push({ code: 'unstable_event_id', eventId: id, message: '事件 id 必须是稳定的 lower_snake_case' });
    }
    if (!definition || typeof definition !== 'object'
        || !definition.params || typeof definition.params !== 'object'
        || Array.isArray(definition.params)) {
      errors.push({ code: 'invalid_event_def', eventId: id, message: '事件必须带 params 对象' });
      continue;
    }
    for (const [key, rule] of Object.entries(definition.params)) {
      if (isPiiKey(key)) {
        errors.push({ code: 'manifest_pii_param', eventId: id, param: key, message: '注册表不得声明个人信息字段' });
      }
      if (!rule || !['enum', 'int', 'bool', 'string'].includes(rule.type)) {
        errors.push({ code: 'invalid_param_rule', eventId: id, param: key, message: '参数规则必须声明合法 type' });
        continue;
      }
      if (rule.type === 'enum' && (!Array.isArray(rule.values) || rule.values.length === 0)) {
        errors.push({ code: 'invalid_param_rule', eventId: id, param: key, message: 'enum 参数必须声明非空白名单' });
      }
      if (rule.type === 'int'
          && (!Number.isInteger(rule.min) || !Number.isInteger(rule.max) || rule.min > rule.max)) {
        errors.push({ code: 'invalid_param_rule', eventId: id, param: key, message: 'int 参数必须声明合法 min/max' });
      }
    }
  }
  return { ok: errors.length === 0, errors };
}

function validateParams(eventId, params, definition, errors, index) {
  if (!params || typeof params !== 'object' || Array.isArray(params)) {
    errors.push({ code: 'invalid_params', index, eventId, message: 'params 必须是对象' });
    return;
  }
  for (const key of Object.keys(params)) {
    if (isPiiKey(key)) {
      errors.push({ code: 'pii_param', index, eventId, param: key, message: '参数名疑似个人信息字段' });
    } else if (!(key in definition.params)) {
      errors.push({ code: 'undeclared_param', index, eventId, param: key, message: '参数未在注册表声明' });
    }
  }
  for (const [key, rule] of Object.entries(definition.params)) {
    if (!(key in params)) {
      errors.push({ code: 'missing_param', index, eventId, param: key, message: '缺少已声明参数' });
      continue;
    }
    const value = params[key];
    if (isPiiKey(key)) continue;
    if (looksLikePii(value)) {
      errors.push({ code: 'pii_value', index, eventId, param: key, message: '参数值疑似个人信息' });
      continue;
    }
    if (rule.type === 'int') {
      if (!Number.isInteger(value)) {
        errors.push({ code: 'invalid_param_type', index, eventId, param: key, message: '需要整数' });
      } else if (value < rule.min || value > rule.max) {
        errors.push({ code: 'invalid_param_range', index, eventId, param: key, message: `需要在 ${rule.min}..${rule.max} 内` });
      }
    } else if (rule.type === 'bool') {
      if (typeof value !== 'boolean') {
        errors.push({ code: 'invalid_param_type', index, eventId, param: key, message: '需要布尔值' });
      }
    } else if (rule.type === 'enum') {
      if (typeof value !== 'string') {
        errors.push({ code: 'invalid_param_type', index, eventId, param: key, message: '需要字符串' });
      } else if (!rule.values.includes(value)) {
        errors.push({ code: 'invalid_param_enum', index, eventId, param: key, message: '值不在声明的白名单内' });
      }
    } else if (rule.type === 'string') {
      if (typeof value !== 'string') {
        errors.push({ code: 'invalid_param_type', index, eventId, param: key, message: '需要字符串' });
      } else if (Number.isInteger(rule.maxLength) && value.length > rule.maxLength) {
        errors.push({ code: 'invalid_param_length', index, eventId, param: key, message: '超过声明长度' });
      }
    }
  }
}

function validateStream(stream, { test = true, manifest = MANIFEST } = {}) {
  const report = {
    ok: true,
    errors: [],
    counts: {},
    pairs: {},
    path: [],
    testTraffic: false,
    expectTestTraffic: test,
  };
  const events = Array.isArray(stream) ? stream : [];
  if (events.length === 0) {
    report.errors.push({ code: 'empty_stream', index: -1, message: '没有可验证的事件' });
  }
  const open = [];
  const seenEnd = new Map();
  let previousTs = -Infinity;

  events.forEach((event, index) => {
    if (!event || typeof event !== 'object') {
      report.errors.push({ code: 'invalid_event', index, message: '事件必须是对象' });
      return;
    }
    const id = event.id;
    report.path.push(typeof id === 'string' ? id : null);
    if (typeof id !== 'string' || id.length === 0) {
      report.errors.push({ code: 'invalid_event_id', index, message: '事件必须有非空字符串 id' });
    }
    const definition = typeof id === 'string' ? manifest.events[id] : undefined;
    if (typeof id === 'string' && !definition) {
      report.errors.push({ code: 'undeclared_event_id', index, eventId: id, message: '事件 id 未在注册表声明' });
    }

    if (!Number.isInteger(event.ts) || event.ts < 0) {
      report.errors.push({ code: 'invalid_timestamp', index, eventId: id, message: 'ts 必须是非负整数' });
    } else {
      if (event.ts < previousTs) {
        report.errors.push({ code: 'timestamp_order', index, eventId: id, message: 'ts 必须单调不减' });
      }
      previousTs = event.ts;
    }

    if (typeof event.testTraffic !== 'boolean') {
      report.errors.push({ code: 'missing_test_marker', index, eventId: id, message: 'testTraffic 必须是布尔标记' });
    } else if (event.testTraffic !== test) {
      report.errors.push({ code: 'test_marker_mismatch', index, eventId: id, message: `testTraffic 应为 ${test}` });
    }

    if (definition) validateParams(id, event.params, definition, report.errors, index);

    if (typeof id === 'string' && definition) {
      if (id.endsWith('_start')) {
        const key = id.slice(0, -'_start'.length);
        const isOpen = open.some((entry) => entry.key === key);
        if (isOpen) {
          report.errors.push({ code: 'duplicate_start', index, eventId: id, message: `${key} 已经开始` });
        } else {
          open.push({ key, index });
        }
      } else if (id.endsWith('_end')) {
        const key = id.slice(0, -'_end'.length);
        const position = open.map((entry) => entry.key).lastIndexOf(key);
        if (position === -1) {
          const code = (seenEnd.get(key) || 0) > 0 ? 'duplicate_end' : 'unmatched_end';
          report.errors.push({ code, index, eventId: id, message: `${key} 没有可配对的开始` });
        } else if (position !== open.length - 1) {
          report.errors.push({
            code: 'misnested_end',
            index,
            eventId: id,
            message: `结束 ${key} 前应先结束 ${open[open.length - 1].key}`,
          });
        } else {
          open.pop();
          seenEnd.set(key, (seenEnd.get(key) || 0) + 1);
          report.pairs[key] = (report.pairs[key] || 0) + 1;
        }
      }
    }

    if (typeof id === 'string') report.counts[id] = (report.counts[id] || 0) + 1;
  });

  for (const entry of open) {
    report.errors.push({ code: 'unclosed_start', key: entry.key, index: entry.index, message: `${entry.key} 开始后没有结束` });
  }
  report.testTraffic = events.length > 0 && events.every((event) => event && event.testTraffic === test);
  report.ok = report.errors.length === 0;
  return report;
}

function event(id, ts, params, testTraffic = true) {
  return { id, ts, testTraffic, params };
}

function cloneStream(stream) {
  return stream.map((entry) => ({ ...entry, params: { ...entry.params } }));
}

function assertRejected(stream, codes, options) {
  const report = validateStream(stream, options);
  assert.equal(report.ok, false, `应拒绝该流: ${JSON.stringify(report.errors)}`);
  for (const code of codes) {
    assert.ok(
      report.errors.some((error) => error.code === code),
      `缺少预期错误 ${code}: ${JSON.stringify(report.errors)}`,
    );
  }
  return report;
}

// ---- 注册表门禁：先过 manifest，再允许接线/校验事件 ----
const manifestReport = validateManifest(MANIFEST);
assert.equal(manifestReport.ok, true, JSON.stringify(manifestReport.errors));
assert.equal(manifestReport.errors.length, 0);
assert.equal(Object.keys(MANIFEST.events).length, 5);

const badManifest = {
  ...MANIFEST,
  events: {
    ...MANIFEST.events,
    PlayerProfile: { params: { email: { type: 'string', maxLength: 80 } } },
  },
};
const badManifestReport = validateManifest(badManifest);
assert.equal(badManifestReport.ok, false);
assert.ok(badManifestReport.errors.some((error) => error.code === 'unstable_event_id'));
assert.ok(badManifestReport.errors.some((error) => error.code === 'manifest_pii_param'));

// ---- 合法模拟流：两局完整路径，run/level 配对，测试流量统一标记 ----
const validStream = [
  event('run_start', 1000, { mode: 'normal' }),
  event('level_start', 1001, { levelId: 'level_1' }),
  event('progress_changed', 2000, { value: 2, step: 'collect' }),
  event('level_end', 3000, { success: true, score: 30 }),
  event('run_end', 3100, { outcome: 'win', durationMs: 2100 }),
  event('run_start', 4000, { mode: 'daily' }),
  event('level_start', 4001, { levelId: 'level_2' }),
  event('progress_changed', 4500, { value: 1, step: 'defeat_boss' }),
  event('level_end', 5000, { success: false, score: 10 }),
  event('run_end', 5100, { outcome: 'lose', durationMs: 1100 }),
];
const expectedPath = [
  'run_start', 'level_start', 'progress_changed', 'level_end', 'run_end',
  'run_start', 'level_start', 'progress_changed', 'level_end', 'run_end',
];

const validReport = validateStream(validStream);
assert.equal(validReport.ok, true, JSON.stringify(validReport.errors));
assert.equal(validReport.errors.length, 0);
assert.deepEqual(validReport.path, expectedPath);
assert.deepEqual(validReport.pairs, { run: 2, level: 2 });
assert.equal(validReport.testTraffic, true);
assert.equal(Object.values(validReport.counts).reduce((sum, count) => sum + count, 0), validStream.length);

// ---- 未声明事件 id ----
const undeclaredId = cloneStream(validStream);
undeclaredId[2].id = 'mystery_event';
const undeclaredIdReport = assertRejected(undeclaredId, ['undeclared_event_id']);
assert.equal(undeclaredIdReport.errors.length, 1);

// ---- 未声明参数 ----
const undeclaredParam = cloneStream(validStream);
undeclaredParam[2].params.debug = 'yes';
const undeclaredParamReport = assertRejected(undeclaredParam, ['undeclared_param']);
assert.equal(undeclaredParamReport.errors.length, 1);

// ---- 开始没有结束（流末尾仍未闭合） ----
const missingEndReport = assertRejected(validStream.slice(0, -1), ['unclosed_start']);
assert.equal(missingEndReport.errors.length, 1);
assert.equal(missingEndReport.errors[0].key, 'run');

// ---- 孤立的结束、重复结束、重复开始 ----
const strayEndReport = assertRejected(
  [event('level_end', 10, { success: true, score: 10 })],
  ['unmatched_end'],
);
assert.equal(strayEndReport.errors.length, 1);

const duplicateEndReport = assertRejected([
  event('run_start', 10, { mode: 'normal' }),
  event('run_end', 11, { outcome: 'quit', durationMs: 1 }),
  event('run_end', 12, { outcome: 'quit', durationMs: 1 }),
], ['duplicate_end']);
assert.equal(duplicateEndReport.errors.length, 1);

const duplicateStartReport = assertRejected([
  event('run_start', 10, { mode: 'normal' }),
  event('run_start', 11, { mode: 'normal' }),
  event('run_end', 12, { outcome: 'quit', durationMs: 1 }),
], ['duplicate_start']);
assert.equal(duplicateStartReport.errors.length, 1);

// ---- 测试流量标记：测试流必须全 true，生产流必须全 false，混合流失败 ----
const badMarker = cloneStream(validStream);
badMarker[3].testTraffic = false;
assertRejected(badMarker, ['test_marker_mismatch']);

const productionStream = validStream.map((entry) => ({ ...entry, testTraffic: false }));
const productionReport = validateStream(productionStream, { test: false });
assert.equal(productionReport.ok, true, JSON.stringify(productionReport.errors));
assert.equal(productionReport.testTraffic, true);
assert.equal(productionReport.expectTestTraffic, false);
assertRejected(validStream, ['test_marker_mismatch'], { test: false });

// ---- PII：字段名与值都拒绝 ----
const piiParam = cloneStream(validStream);
piiParam[2].params.email = 'player@example.com';
const piiParamReport = assertRejected(piiParam, ['pii_param']);
assert.equal(piiParamReport.errors.length, 1);

const piiKey = cloneStream(validStream);
piiKey[2].params.playerName = 'Alice';
const piiKeyReport = assertRejected(piiKey, ['pii_param']);
assert.equal(piiKeyReport.errors.length, 1);

const piiValue = cloneStream(validStream);
piiValue[2].params.step = 'player@example.com';
const piiValueReport = assertRejected(piiValue, ['pii_value']);
assert.equal(piiValueReport.errors.length, 1);

// ---- 参数类型与枚举白名单 ----
const badParams = cloneStream(validStream);
badParams[2].params.value = 'two';
badParams[2].params.step = 'fly';
const badParamsReport = assertRejected(badParams, ['invalid_param_type', 'invalid_param_enum']);

console.log(`ok manifest gate: ${Object.keys(MANIFEST.events).length} events, stable ids, typed params, no PII keys`);
console.log('ok manifest gate rejects unstable id and declared PII field (unstable_event_id, manifest_pii_param)');
console.log(`ok valid stream: ${validStream.length} events, run pairs=${validReport.pairs.run}, level pairs=${validReport.pairs.level}, path complete, errors=0`);
console.log('ok undeclared event id rejected (undeclared_event_id)');
console.log('ok undeclared param rejected (undeclared_param)');
console.log('ok missing start/end pair rejected (unclosed_start, unmatched_end)');
console.log('ok duplicate start and duplicate end rejected (duplicate_start, duplicate_end)');
console.log('ok test traffic marker enforced in test and production modes (test_marker_mismatch)');
console.log('ok PII param name and PII value rejected (pii_param, pii_value)');
console.log('ok param type and enum whitelist enforced (invalid_param_type, invalid_param_enum)');
console.log(`ok telemetry registry all checks passed (piiValueErrors=${piiValueReport.errors.length}, badParamErrors=${badParamsReport.errors.length})`);
