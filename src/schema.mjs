// 接口契约的 JSON Schema 子集。先校验所有规则（包括尚未收到的可选字段），再校验数据。
import { isDeepStrictEqual as equal } from 'node:util';

const object = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const has = (x, key) => Object.prototype.hasOwnProperty.call(x, key);
const identifier = (s) => typeof s === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/.test(s);
const types = new Map([
  ['object', object], ['array', Array.isArray], ['number', Number.isFinite], ['integer', Number.isInteger],
  ['string', x => typeof x === 'string'], ['boolean', x => typeof x === 'boolean'], ['null', x => x === null],
]);

function check(ok, message) {
  if (!ok) throw new Error(message);
}

function checkSchema(schema, at) {
  check(object(schema), `${at} 应为对象`);
  for (const [key, value] of Object.entries(schema)) {
    const field = `${at}.${key}`;
    switch (key) {
      case 'title': case 'description':
        check(typeof value === 'string', `${field} 应为字符串`);
        break;
      case 'type':
        check(types.has(value), `${field} 不支持 ${JSON.stringify(value)}`);
        break;
      case 'const': break;
      case 'enum':
        check(Array.isArray(value) && value.length > 0, `${field} 应为非空数组`);
        check(!value.some((x, i) => value.slice(0, i).some(y => equal(x, y))), `${field} 有重复项`);
        break;
      case 'required':
        check(Array.isArray(value) && value.every(x => typeof x === 'string') &&
          new Set(value).size === value.length, `${field} 应为不重复的字符串数组`);
        break;
      case 'properties':
        check(object(value), `${field} 应为对象`);
        for (const [name, child] of Object.entries(value)) checkSchema(child, `${field}.${name}`);
        break;
      case 'additionalProperties':
        if (typeof value !== 'boolean') checkSchema(value, field);
        break;
      case 'items':
        checkSchema(value, field);
        break;
      case 'minimum': case 'maximum': case 'exclusiveMinimum': case 'exclusiveMaximum':
        check(Number.isFinite(value), `${field} 应为有限数值`);
        break;
      case 'minLength': case 'maxLength': case 'minItems': case 'maxItems':
        check(Number.isSafeInteger(value) && value >= 0, `${field} 应为非负整数`);
        break;
      default: throw new Error(`${field} 不支持该 schema 关键字`);
    }
  }
}

export function checkInterface(spec) {
  check(spec?.type === 'interface' && identifier(spec.name), 'interface.name 不合法');
  const name = spec.name;
  check(Number.isSafeInteger(spec.version) && spec.version > 0, `${name}.version 应为正整数`);
  check(identifier(spec.producer), `${name}.producer 不合法`);
  check(Array.isArray(spec.consumers) && spec.consumers.length > 0 &&
    spec.consumers.every(identifier) && !spec.consumers.includes(spec.producer) &&
    new Set(spec.consumers).size === spec.consumers.length, `${name}.consumers 需至少一个独立且不重复的消费者`);
  checkSchema(spec.schema, `${name}.schema`);
}

export function checkData(schema, data, at = '$') {
  if (schema.type) check(types.get(schema.type)(data), `${at} 应为 ${schema.type}`);
  if (has(schema, 'const')) check(equal(data, schema.const), `${at} 不符合 const`);
  if (schema.enum) check(schema.enum.some(x => equal(data, x)), `${at} 不在 enum 中`);
  if (object(data)) {
    for (const key of schema.required || []) check(has(data, key), `${at} 缺少必填字段 ${key}`);
    for (const [key, value] of Object.entries(data)) {
      const child = has(schema.properties || {}, key) ? schema.properties[key] : schema.additionalProperties;
      check(child !== false, `${at} 不允许额外字段 ${key}`);
      if (object(child)) checkData(child, value, `${at}.${key}`);
    }
  } else if (Array.isArray(data)) {
    check(!(data.length < schema.minItems || data.length > schema.maxItems), `${at} 数组长度超出范围`);
    if (schema.items) data.forEach((item, i) => checkData(schema.items, item, `${at}[${i}]`));
  } else if (typeof data === 'string') {
    const len = [...data].length;
    check(!(len < schema.minLength || len > schema.maxLength), `${at} 字符串长度超出范围`);
  } else if (typeof data === 'number') {
    check(Number.isFinite(data) && !(data < schema.minimum || data > schema.maximum ||
      data <= schema.exclusiveMinimum || data >= schema.exclusiveMaximum), `${at} 数值超出范围`);
  }
}
