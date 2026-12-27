import fs from 'node:fs';
import { registry } from '../src/planning.mjs';
import { approveBaseline, compareBaseline } from '../src/acceptance.mjs';
const [op,dir,expected,by,reason,reviewer,changeType,source]=process.argv.slice(2);
if (!dir || !['diff','approve'].includes(op)) throw new Error('node tools/acceptance.mjs diff|approve 项目目录 [预期摘要 署名 理由 复核人 变更类型 来源]');
const project=registry(fs.realpathSync(dir));
const result=op==='diff'?compareBaseline(project):approveBaseline(project,{expected,by,reason,reviewer,changeType,source});
console.log(JSON.stringify(result,null,2));
