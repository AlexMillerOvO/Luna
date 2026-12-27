import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const worker = fileURLToPath(new URL('./job-worker.mjs',import.meta.url));
export function running(session) {
  return {jobs:[...(session.jobs?.values() || [])].map(({id,name,since})=>({
    id,name,elapsedMs:Date.now()-since,cancellable:name==='luna_check',
  }))};
}
export function launch(session,id,name,args) {
  if (!session.jobs) session.jobs=new Map();
  if (session.jobs.size) throw new Error('验收进行中，请稍后重试');
  const {root,wikiRoot,runProbes}=session;
  delete session.lastCheck;
  return new Promise((resolve,reject)=>{
    const child=fork(worker,[],{stdio:['ignore','ignore','inherit','ipc'],execArgv:[],detached:process.platform!=='win32'});
    let settled=false;
    const finish=({error,output,lastCheck})=>{
      if (settled) return;
      settled=true;
      clearTimeout(timer);
      session.jobs.delete(id);
      if (error) reject(new Error(error));
      else {
        if(lastCheck) session.lastCheck=lastCheck;
        resolve(output);
      }
    };
    function stop(reason) {
      if (settled || name!=='luna_check') return;
      try {
        if (process.platform==='win32') child.kill('SIGKILL');
        else process.kill(-child.pid,'SIGKILL');
      } catch { child.kill('SIGKILL'); }
      finish({error:reason});
    }
    // 完成任务的写入阶段不可强杀。其每个探针由 gates 的独立超时限制。
    const timer=name==='luna_check' ? setTimeout(()=>stop('全局验收超时'),20*60*1000) : undefined;
    session.jobs.set(id,{id,name,since:Date.now(),cancel:()=>stop('验收已取消')});
    child.once('error',e=>finish({error:e.message}));
    child.once('message',finish);
    child.once('exit',code=>finish({error:'验收工作进程退出 '+code}));
    child.send({context:{root,wikiRoot,runProbes},name,args});
  });
}
