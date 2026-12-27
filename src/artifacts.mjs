// 产物只能按契约名和版本读取。字段只在自身属性中查找，不接受文件路径。
import { isDeepStrictEqual as equal } from 'node:util';
import { cached, select } from './artifact-index.mjs';
import { revisionCount } from './bus.mjs';
import { resolver } from './lineage.mjs';
import { registry } from './planning.mjs';
import { accepted, taskState } from './runs.mjs';
const size = x => Buffer.byteLength(JSON.stringify(x));
const field = {type:'string',minLength:1,maxLength:96};
const rev = {type:'integer',minimum:1,maximum:Number.MAX_SAFE_INTEGER};
const offset = {...rev,minimum:0};
const limit = {type:'integer',minimum:1,maximum:50};
const fields = {type:'array',items:field,minItems:1,maxItems:32};
const own = (o,k) => o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o,k);
const pick = (obj,list) => list ? Object.fromEntries(list.filter(k=>own(obj,k)).map(k=>[k,obj[k]])) : obj;

function load({root,wikiRoot},args) {
  const project = registry(root,wikiRoot);
  const spec = project.interfaces.get(args.interface);
  if (!spec || ![spec.producer,...spec.consumers].includes(args.role)) throw new Error('角色未声明该接口');
  const tasks = taskState(root);
  return n => {
    const entry = cached(root,spec,n);
    const {artifact,contract}=entry;
    if (![contract.producer,...contract.consumers].includes(args.role) || !accepted(artifact,tasks)) {
      throw new Error('无权读取或该版本未获验收');
    }
    if (artifact.taskId && artifact.version===spec.version && n===revisionCount(root,spec)) {
      const graph=resolver(project,new Map([[spec.name,artifact]]),tasks);
      if (!graph.resolve(spec.name).ready) throw new Error('当前产物已过期，需重新验收');
    }
    let value = artifact.data;
    for (const key of args.path || []) {
      if (!own(value,key)) throw new Error('字段路径不存在');
      value = value[key];
    }
    return {version:artifact.version,value,entry};
  };
}
function page(items, start=0, count=10, total=items.length, sliced=false) {
  const out = [];
  let bytes = 0;
  for (const row of sliced?items:items.slice(start,start+count)) {
    bytes += size(row)+1;
    if (bytes > 3400) {
      if (!out.length) throw new Error('单条记录过大，请指定 fields 或用 luna_artifact_get 分段读取');
      break;
    }
    out.push(row);
  }
  const next = start+out.length;
  return {total,items:out,...(next<total ? {nextOffset:next}:{})};
}

export function artifactTools(tool) {
  const base = {role:field,interface:field,rev,path:{type:'array',items:field,maxItems:12},offset};
  const required = ['role','interface','rev'];
  // 查询返回独立副本，避免进程内调用者改写缓存中的嵌套值。
  const expose=fn=>(...args)=>JSON.parse(JSON.stringify(fn(...args)));
  return {
    luna_artifact_get: tool('按版本取产物。path 是字段或下标序列。超限按 JSON 文本字符翻页。', {...base,fields}, required,
      expose((ctx,a)=>{
        const {value,version} = load(ctx,a)(a.rev);
        const data=pick(value,a.fields), start=a.offset||0;
        if (!start && size(data)<=3400) return {version,rev:a.rev,data};
        const chars=Array.from(JSON.stringify(data));
        const next=start+512;
        return {version,rev:a.rev,encoding:'json',chunk:chars.slice(start,next).join(''),...(next<chars.length?{nextOffset:next}:{})};
      }),true),
    luna_artifact_query: tool('对数组按单个字段精确筛选并投影，默认十条。', {...base,fields,limit,
      where:{type:'object',required:['field','equals'],properties:{field,equals:{}},additionalProperties:false}},required,
      expose((ctx,a)=>{
        const {value,version,entry}=load(ctx,a)(a.rev);
        if(!Array.isArray(value)) throw new Error('需要数组，请用 path 定位');
        const {total,values}=select(entry,value,a);
        return {version,rev:a.rev,...page(values.map(x=>pick(x,a.fields)),a.offset,a.limit,total,true)};
      }),true),
    luna_artifact_diff: tool('比较 fromRev 到 rev 的直接子项。数组按下标比较，大值另取。', {...base,fromRev:rev,limit}, [...required,'fromRev'],
      expose((ctx,a)=>{
        const get=load(ctx,a), before=get(a.fromRev), after=get(a.rev);
        const box=x=> x!==null && typeof x==='object' ? x : {$:x};
        const x=box(before.value),y=box(after.value);
        const rows=[];
        const small=v=>size(v)>512?{bytes:size(v),omitted:true}:{value:v};
        for (const key of new Set([...Object.keys(x),...Object.keys(y)])) {
          if (own(x,key)&&own(y,key)&&equal(x[key],y[key])) continue;
          rows.push({key,...(own(x,key)?{before:small(x[key])}:{}),...(own(y,key)?{after:small(y[key])}:{})});
        }
        return {fromRev:a.fromRev,rev:a.rev,fromVersion:before.version,version:after.version,...page(rows,a.offset,a.limit)};
      }),true),
  };
}
