// 项目只能定义有限算术依赖，引用指标名或常数，不解析程序或脚本。
const ops={add:(x,y)=>x+y,sub:(x,y)=>x-y,mul:(x,y)=>x*y,div:(x,y)=>y===0?null:x/y,min:Math.min,max:Math.max};
export const metricSchema={type:'array',maxItems:32,items:{type:'object',required:['id','op','args'],additionalProperties:false,
  properties:{id:{type:'string',maxLength:48},op:{enum:Object.keys(ops)},args:{type:'array',minItems:2,maxItems:2}}}};
const base={
  hits:['combat.hp','combat.damage'],ttkMs:['hits','combat.intervalMs','combat.magazine','combat.extraReloadMs'],
  cycleMs:['ttkMs','downtimeMs'],netPerMinute:['cycleMs','economy.income','economy.expense'],
  runs:['economy.price','economy.opening','economy.income','economy.expense'],purchaseMs:['runs','cycleMs'],
};
export function extend(model,values) {
  const deps={...base}, nodes=new Map(), pending=new Set();
  const source=new Map([['downtimeMs',model.downtimeMs]]);
  for(const block of ['combat','economy']) for(const [field,value] of Object.entries(model[block])) source.set(block+'.'+field,value);
  for(const n of model.metrics||[]) {
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(n.id) || n.id in values || nodes.has(n.id) || source.has(n.id)) throw new Error('指标重复或无效 '+n.id);
    nodes.set(n.id,n);
    deps[n.id]=n.args.filter(x=>typeof x==='string');
  }
  function read(id) {
    if (Number.isFinite(id)) return id;
    if (typeof id!=='string') throw new Error('指标参数需要名称或常数');
    if (source.has(id)) return source.get(id);
    if (Object.prototype.hasOwnProperty.call(values,id)) return values[id];
    const node=nodes.get(id);
    if (!node || pending.has(id)) throw new Error('指标未知或存在依赖环 '+id);
    pending.add(id);
    const args=node.args.map(read);
    const result=args.includes(null)?null:ops[node.op](...args);
    if (result!==null && (!Number.isFinite(result)||Math.abs(result)>Number.MAX_SAFE_INTEGER)) throw new Error('指标溢出 '+id);
    pending.delete(id);
    return values[id]=result;
  }
  for(const id of nodes.keys()) read(id);
  return {values,deps};
}
export function affected(deps,changes) {
  const reached=new Set();
  for(const [k,v] of Object.entries(changes)) {
    if(typeof v==='object') for(const field of Object.keys(v)) reached.add(k+'.'+field);
    else reached.add(k);
  }
  const result=[];
  for(let pass=0;pass<Object.keys(deps).length;pass++) {
    const n=reached.size;
    for(const [id,from] of Object.entries(deps)) if(!reached.has(id)&&from.some(f=>reached.has(f))) {
      reached.add(id); result.push(id);
    }
    if(n===reached.size) break;
  }
  return result;
}
