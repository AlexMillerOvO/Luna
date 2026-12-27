import fs from 'node:fs';
import { invoke } from './operations.mjs';
import { safePath } from './paths.mjs';

// 返回 false 时交给原有模块命令处理。位置参数数量固定，避免角色名与目录同名时被误取。
export function orchestrationCommand(cmd, argv) {
  const positional = [], flags = {};
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i];
    if (['--plan', '--json'].includes(x)) flags[x.slice(2)] = true;
    else if (['--taskId', '--runId'].includes(x) && cmd === 'submit') flags[x.slice(2)] = argv[++i];
    else if (x === '--actor' && cmd === 'solo') flags.actor = argv[++i];
    else if (['--inputs', '--knowledge'].includes(x) && cmd === 'submit') flags[x.slice(2)] = JSON.parse(argv[++i]);
    else if (/^--(rev|version)(=|$)/.test(x)) {
      const [key, value] = x.slice(2).split(/=(.*)/);
      const raw = value ?? argv[++i];
      if (!/^\d+$/.test(raw)) throw new Error('--' + key + ' 需要整数');
      flags[key] = Number(raw);
    } else if (x.startsWith('--')) throw new Error('未知选项 ' + x);
    else positional.push(x);
  }
  const count = { run: 0, solo: 0, submit: 3, inbox: 1, plan: 1 }[cmd];
  const root = fs.realpathSync(positional.length === count + 1 ? positional.pop() : process.cwd());
  if (cmd === 'plan' && !fs.existsSync(safePath(root, 'roles'))) return false;
  if (positional.length !== count || (cmd === 'run' && !flags.plan)) {
    throw new Error('参数不完整，请用 luna help 查看 ' + cmd + ' 用法');
  }
  const [role, name, file] = positional;
  const args = cmd === 'run' ? {} : cmd === 'solo' ? { actor: flags.actor || 'solo' } : { role };
  if (cmd === 'submit') {
    if (flags.rev === undefined) throw new Error('需要 --rev，首次提交用 0');
    for (const k of ['taskId','runId']) if (flags[k]) args[k] = flags[k];
    args.interface = name;
    args.rev = flags.rev;
    if (flags.knowledge !== undefined) args.knowledge = flags.knowledge;
    if (flags.inputs !== undefined) args.inputs = flags.inputs;
    if (flags.version !== undefined) args.version = flags.version;
    args.data = JSON.parse(fs.readFileSync(file, 'utf8'));
  }
  const value = invoke({ root }, cmd === 'run' ? 'luna_run_plan' : cmd === 'solo' ? 'luna_solo_plan' : 'luna_' + cmd, args);
  if (cmd === 'plan' && !flags.json) {
    console.log(`✓ ${value.pack}（${value.tokens}/${value.budget}，UTF-8 字节估算）`);
  } else console.log(JSON.stringify(value, null, 2));
  return true;
}
