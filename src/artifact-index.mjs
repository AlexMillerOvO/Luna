import fs from 'node:fs';
import { safePath } from './core/paths.mjs';
import { atRevision } from './bus.mjs';
import { artifactHash } from './evidence.mjs';
import { isDeepStrictEqual as equal } from 'node:util';
import { DatabaseSync } from './sqlite.mjs';

const cache=new Map();
const maxBytes=16*1024*1024;
let bytes=0;
function evict(key) {
  const hit=cache.get(key);
  if (!hit) return;
  for (const db of hit.indexes.values()) db.close();
  bytes-=hit.size;
  cache.delete(key);
}
function stamp(file) {
  const st=fs.statSync(file,{bigint:true});
  return [st.dev,st.ino,st.size,st.mtimeNs,st.ctimeNs].join(':');
}
export function cached(root,spec,rev) {
  const file=safePath(root,'.luna/bus/'+spec.name+'/'+rev+'.json');
  const dir=safePath(root,'.luna/bus/'+spec.name);
  const key=file, version=()=>stamp(file)+'|'+stamp(dir)+'|'+artifactHash(spec);
  const before=version();
  const hit=cache.get(key);
  if(hit?.version===before) {
    cache.delete(key);
    cache.set(key,hit);
    return hit;
  }
  evict(key);
  const data=atRevision(root,spec,rev);
  const size=fs.statSync(file).size;
  if (version()!==before) throw new Error('读取期间产物发生变化，请重试');
  const entry={...data,size,version:before,indexes:new Map()};
  if(size<=maxBytes) {
    while(cache.size>=8 || bytes+size>maxBytes) evict(cache.keys().next().value);
    cache.set(key,entry);
    bytes+=size;
  }
  return entry;
}
const has=(x,k)=>x!==null && typeof x==='object' && Object.prototype.hasOwnProperty.call(x,k);
const scalar=v=>v===null || ['number','boolean','string'].includes(typeof v);
function indexFor(entry,rows,path,field) {
  const key=JSON.stringify([path,field]);
  if(entry.indexes.has(key)) return entry.indexes.get(key);
  if(entry.indexes.size>=3) {
    const old=entry.indexes.keys().next().value;
    entry.indexes.get(old).close();
    entry.indexes.delete(old);
  }
  const db=new DatabaseSync(':memory:');
  try {
    db.exec('CREATE TABLE matches (val TEXT, pos INTEGER PRIMARY KEY); BEGIN');
    const insert=db.prepare('INSERT INTO matches VALUES (?,?)');
    for (const [i,row] of rows.entries()) {
      if(has(row,field) && scalar(row[field])) insert.run(JSON.stringify(row[field]),i);
    }
    db.exec('COMMIT; CREATE INDEX by_value ON matches(val,pos)');
    entry.indexes.set(key,db);
    return db;
  } catch(e) { db.close(); throw e; }
}
// 只投影当前页。等值索引以 JSON 编码区分字符串、数字、布尔值和 null。
export function select(entry,rows,{where,path=[],offset=0,limit=10}) {
  if (!where) return {total:rows.length,values:rows.slice(offset,offset+limit)};
  const {field,equals}=where;
  if (DatabaseSync && entry.size<=maxBytes && rows.length>=512 && scalar(equals)) {
    const db=indexFor(entry,rows,path,field);
    const key=JSON.stringify(equals);
    const total=db.prepare('SELECT COUNT(*) AS n FROM matches WHERE val=?').get(key).n;
    const page=db.prepare('SELECT pos FROM matches WHERE val=? ORDER BY pos LIMIT ? OFFSET ?').all(key,limit,offset);
    return {total,values:page.map(row=>rows[row.pos])};
  }
  const values=[];
  let total=0;
  for(const row of rows) if(has(row,field)&&equal(row[field],equals)) {
    if(total>=offset && values.length<limit) values.push(row);
    total++;
  }
  return {total,values};
}
