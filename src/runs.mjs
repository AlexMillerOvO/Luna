import { artifactHash } from './evidence.mjs';
import fs from 'node:fs';
import { safePath } from './core/paths.mjs';
import { createHash } from 'node:crypto';

export const eventHash = record => createHash('sha256').update(JSON.stringify(record)).digest('hex');

class TaskLogError extends Error {
  constructor(message, line, recoverable=false) {
    super(message);
    this.name='TaskLogError';
    this.line=line;
    this.recoverable=recoverable;
  }
}

function parseRecords(file, text) {
  const state = { next: 1, tasks: {} };
  let sequence = 0;
  let previousHash = null;
  let chainStarted = false;
  let legacySeen = false;
  const lines=text.split('\n');
  let lastNonEmpty=-1;
  for (let i=0;i<lines.length;i++) if (lines[i].trim()) lastNonEmpty=i;
  for (let lineNo=0; lineNo<lines.length; lineNo++) {
    const line=lines[lineNo];
    if (!line.trim()) continue;
    let r;
    try { r=JSON.parse(line); }
    catch (e) {
      throw new TaskLogError(`任务日志第 ${lineNo+1} 行 JSON 损坏：${e.message}`,lineNo+1,lineNo===lastNonEmpty);
    }
    if (!r || typeof r!=='object' || Array.isArray(r) || typeof r.op!=='string') {
      throw new TaskLogError(`任务日志第 ${lineNo+1} 行事件格式无效`,lineNo+1,lineNo===lastNonEmpty);
    }
    if (r.hash!==undefined) {
      if (legacySeen) throw new TaskLogError(`任务日志第 ${lineNo+1} 行在旧日志后开始摘要链，请先执行迁移`,lineNo+1,false);
      const {hash, ...body}=r;
      if (typeof hash!=='string' || r.previous!==previousHash || eventHash(body)!==hash) {
        throw new TaskLogError(`任务日志第 ${lineNo+1} 行链式摘要不匹配`,lineNo+1,false);
      }
      previousHash=hash;
      chainStarted=true;
    } else if (chainStarted) {
      throw new TaskLogError(`任务日志第 ${lineNo+1} 行缺少链式摘要`,lineNo+1,false);
    } else {
      legacySeen=true;
    }
    if (r.op === 'create') {
      if (!/^task-[0-9]+$/.test(r.id) || state.tasks[r.id]) throw new TaskLogError(`任务日志第 ${lineNo+1} 行 create 无效`,lineNo+1,false);
      state.tasks[r.id] = {
        id: r.id, revision: 1, role: r.role, reviewer: r.reviewer, subject: r.subject, description: r.description || '',
        status: 'pending', blockedBy: r.blockedBy || [], writeScopes: r.writeScopes || [],
        owner: null, createdBy: r.by, createdAt: r.ts, deleted: false,
      };
      const n = Number(r.id.split('-')[1]);
      if (Number.isFinite(n) && n >= state.next) state.next = n + 1;
      continue;
    }
    const t = state.tasks[r.id];
    if (!t) continue;
    if (!Number.isSafeInteger(r.revision) || r.revision !== t.revision + 1) {
      throw new TaskLogError(`任务日志第 ${lineNo+1} 行 revision 不连续，期望 ${t.revision+1}`,lineNo+1,false);
    }
    if (!r.by || typeof r.by!=='string') throw new TaskLogError(`任务日志第 ${lineNo+1} 行缺少操作者`,lineNo+1,false);
    const valid = {
      claim: ['pending','completed'], review: ['in_progress'], approve: ['awaiting_review'],
      complete: ['in_progress'], release: ['in_progress','awaiting_review'],
      reassign: ['pending','in_progress','awaiting_review','completed'], delete: ['pending','in_progress','awaiting_review','completed'],
    };
    if (!valid[r.op]) throw new TaskLogError(`任务日志第 ${lineNo+1} 行操作未知 ${r.op}`,lineNo+1,false);
    if (!valid[r.op].includes(t.status)) throw new TaskLogError(`任务日志第 ${lineNo+1} 行状态 ${t.status} 不能执行 ${r.op}`,lineNo+1,false);
    if (r.op === 'claim') { t.status = 'in_progress'; t.owner = r.by; t.runId = r.runId; t.basis = r.basis; t.baseline = r.baseline; t.inputs = r.inputs; delete t.evidence; delete t.approvedBy; }
    else if (r.op === 'review') { t.status = 'awaiting_review'; t.evidence = r.evidence; }
    else if (r.op === 'approve') { t.status = 'completed'; t.approvedBy = r.by; }
    else if (r.op === 'complete') { t.status = 'completed'; t.evidence = r.evidence; }
    else if (r.op === 'release') { t.status = 'pending'; t.owner = null; }
    else if (r.op === 'reassign') { t.owner = r.to; }
    else if (r.op === 'delete') { t.deleted = true; }
    else continue;
    if (['approve','complete'].includes(r.op)) t.completedOrder = ++sequence;
    if (t.status === 'completed' && t.runId && t.evidence && (!t.reviewer || t.approvedBy === t.reviewer)) {
      (t.runs ??= {})[t.runId] = {outputs:t.evidence.outputs,digests:t.evidence.digests};
    }
    t.revision = r.revision;
  }
  return state;
}

export function readTasks(file) {
  if (!fs.existsSync(file)) return { next: 1, tasks: {} };
  return parseRecords(file,fs.readFileSync(file,'utf8'));
}

// 将旧版无摘要事件一次性迁移为连续链。原文件先备份，迁移失败不覆盖源日志。
export function migrateTaskLog(file) {
  if (!fs.existsSync(file)) return { migrated:false, reason:'日志不存在' };
  const text=fs.readFileSync(file,'utf8');
  const rows=text.split('\n').filter(Boolean).map((line,i)=>{
    try { return JSON.parse(line); }
    catch (e) { throw new TaskLogError(`任务日志第 ${i+1} 行 JSON 损坏：${e.message}`,i+1,false); }
  });
  if (!rows.length || rows.every(r=>r.hash)) return { migrated:false, reason:'日志已迁移' };
  if (rows.some(r=>r.hash!==undefined || r.previous!==undefined)) throw new TaskLogError('任务日志包含混合摘要格式，不能自动迁移',0,false);
  const migrated=[];
  let previous=null;
  for (const row of rows) {
    const body={...row,previous};
    const record={...body,hash:eventHash(body)};
    migrated.push(JSON.stringify(record));
    previous=record.hash;
  }
  const backup=file+'.legacy-'+Date.now();
  fs.copyFileSync(file,backup);
  const tmp=file+'.migrate-'+Date.now()+'.tmp';
  fs.writeFileSync(tmp,migrated.join('\n')+'\n',{flag:'wx',mode:0o600});
  fs.renameSync(tmp,file);
  return { migrated:true, events:rows.length, backup };
}

// 只允许截断最后一条损坏记录。中间损坏必须从备份恢复，避免静默改写任务历史。
export function recoverTaskLog(file) {
  if (!fs.existsSync(file)) return { recovered:false, reason:'日志不存在' };
  const text=fs.readFileSync(file,'utf8');
  const lines=text.split('\n');
  let lastNonEmpty=-1;
  for (let i=0;i<lines.length;i++) if (lines[i].trim()) lastNonEmpty=i;
  if (lastNonEmpty<0) return { recovered:false, reason:'日志为空' };
  try { parseRecords(file,text); return { recovered:false, reason:'日志完整' }; }
  catch (e) {
    if (!(e instanceof TaskLogError) || !e.recoverable || e.line-1!==lastNonEmpty) throw e;
    const starts=text.split('\n');
    const prefix=starts.slice(0,lastNonEmpty).join('\n')+(lastNonEmpty>0?'\n':'');
    parseRecords(file,prefix);
    const backup=file+'.recovery-'+Date.now();
    fs.copyFileSync(file,backup);
    fs.writeFileSync(file,prefix,{flag:'w'});
    return { recovered:true, removedLine:e.line, backup };
  }
}


export const taskState = root => readTasks(safePath(root, '.team/tasks.jsonl')).tasks;
export function activeRun(root, role) {
  const active = Object.values(taskState(root)).filter(t => !t.deleted && t.role === role &&
    ['in_progress','awaiting_review'].includes(t.status));
  if (active.length > 1) throw new Error('同一角色存在多个执行批次');
  const t = active[0];
  if (!t) return {};
  if (t.status !== 'in_progress' || !t.runId) throw new Error('任务等待复核或需要释放后重新认领');
  return {taskId:t.id, runId:t.runId};
}

export function accepted(record, tasks) {
  if (!record.taskId && !record.runId) return true;
  const t = tasks[record.taskId];
  const run = t?.runs?.[record.runId];
  return !!(run && !t.deleted && t.role === record.role &&
    run.digests?.[record.interface] === artifactHash(record) &&
    run.outputs.some(o => o.interface === record.interface && o.rev === record.rev && o.version === record.version));
}
