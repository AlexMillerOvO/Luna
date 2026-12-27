// 长时间的行为检查在独立进程内运行。工作目录和授权从 MCP 会话继承。
import { invoke } from './operations.mjs';
process.once('message', ({context,name,args}) => {
  try {
    const output = invoke(context,name,args);
    process.send({output,lastCheck:context.lastCheck});
  } catch (e) { process.send({error:e.message}); }
  process.disconnect();
});
