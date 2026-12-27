import { rebuild } from '../wiki/query.mjs';
import fs from 'node:fs';
import { pending, inspect, review, recover } from '../wiki/store.mjs';
import { wikiPath } from '../wiki/context.mjs';
import { invoke } from './operations.mjs';

const usage = `luna wiki <命令> [--root 项目目录] [--wiki-root 知识库绝对路径]
  status | lint | pending | reindex | recover
  brief、search、get 默认速查，--detail full 展开。brief 和 search 支持 --offset N
  brief <设计问题> [--genre 主品类,副品类] [--focus gameplay,balance,economy,combat,level,psychology] [--metrics 测算.json]
  search [关键词] [--role 名] [--mechanic 机制] [--genre 品类] [--domain 领域] [--tag 标签] [--kind design|reference|success|failure] [--limit 1-50] [--offset N]
  get <页面 id> [--rev N] [--detail card|question|recommendation|alternative|experiment|reconsiderIf|reference|full]
  ingest <草稿.json>
  capture <经验.json> --allow-probes
  inspect <candidateId>
  approve|reject <candidateId> --by <审核人> [--reason 理由]`;

export function wikiCommand([cmd, ...args]) {
  if (!cmd || ['help', '--help'].includes(cmd)) { console.log(usage); return; }
  const flags = new Map();
  const positional = [];
  const allowed = {
    brief: ['--detail', '--offset', '--genre', '--focus', '--metrics'],
    search: ['--role', '--genre', '--mechanic', '--domain', '--detail', '--tag', '--kind', '--limit', '--offset'], get: ['--rev', '--detail'], capture: ['--allow-probes'],
    approve: ['--by', '--reason'], reject: ['--by', '--reason'],
  };
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    if (!key.startsWith('--')) { positional.push(key); continue; }
    if (flags.has(key) || !['--root', '--wiki-root', ...(allowed[cmd] || [])].includes(key)) {
      throw new Error('未知或重复选项 ' + key);
    }
    if (key === '--allow-probes') flags.set(key, true);
    else {
      const value = args[++i];
      if (!value || value.startsWith('--')) throw new Error(key + ' 缺少值');
      flags.set(key, value);
    }
  }
  const read = ['status', 'lint', 'pending', 'reindex', 'recover'].includes(cmd);
  if (cmd !== 'search' && positional.length !== (read ? 0 : 1)) throw new Error(usage);
  const root = fs.realpathSync(flags.get('--root') || process.cwd());
  const ctx = { root, wikiRoot: flags.get('--wiki-root'), runProbes: flags.has('--allow-probes') };
  const kb = wikiPath(root, ctx.wikiRoot);
  const [id] = positional;
  let output;
  switch (cmd) {
    case 'recover': output = recover(kb); break;
    case 'reindex': output = rebuild(kb); break;
    case 'brief': {
      const input = { goal: id };
      if (flags.has('--detail')) input.detail = flags.get('--detail');
      if (flags.has('--offset')) input.offset = Number(flags.get('--offset'));
      if (flags.has('--genre')) {
        const names = flags.get('--genre');
        input.genres = names === 'none' ? [] : names.split(/[,，]/).map(x => x.trim());
      }
      if (flags.has('--focus')) input.focus = flags.get('--focus').split(',').map(x => x.trim());
      if (flags.has('--metrics')) {
        const metrics = JSON.parse(fs.readFileSync(flags.get('--metrics'), 'utf8'));
        if (!metrics || typeof metrics !== 'object' || Array.isArray(metrics) ||
            !Object.keys(metrics).length || Object.keys(metrics).some(k => !['scenario', 'conditions', 'combat', 'economy', 'draw', 'coverage', 'growth', 'route'].includes(k))) {
          throw new Error('测算文件应包含 combat、economy、draw、coverage、growth 或 route 对象');
        }
        Object.assign(input, metrics);
      }
      output = invoke(ctx, 'luna_design_brief', input);
      break;
    }
    case 'pending': output = { items: pending(kb) }; break;
    case 'inspect': output = inspect(kb, id); break;
    case 'approve': case 'reject':
      if (!flags.has('--by')) throw new Error('审核须指定 --by <审核人>');
      output = review(kb, id, { decision: cmd, by: flags.get('--by'), reason: flags.get('--reason') });
      break;
    case 'ingest': output = invoke(ctx, 'luna_knowledge_ingest', JSON.parse(fs.readFileSync(id, 'utf8'))); break;
    case 'capture': {
      if (!ctx.runProbes) throw new Error('复盘会运行项目探针，可信项目请明确传 --allow-probes');
      const draft = JSON.parse(fs.readFileSync(id, 'utf8'));
      const report = invoke(ctx, 'luna_check', {});
      if (!report.checkId) throw new Error('缺少有效的全局验收证据 ' + report.failures.join(' '));
      output = invoke(ctx, 'luna_experience_propose', { ...draft, checkId: report.checkId });
      break;
    }
    case 'status': case 'lint': output = invoke(ctx, 'luna_knowledge_' + cmd, {}); break;
    case 'get': {
      const args = { id };
      if (flags.has('--detail')) args.detail = flags.get('--detail');
      if (flags.has('--rev')) args.rev = Number(flags.get('--rev'));
      output = invoke(ctx, 'luna_knowledge_get', args);
      break;
    }
    case 'search': {
      const filter = {};
      for (const option of ['role', 'genre', 'mechanic', 'domain', 'detail']) {
        if (flags.has('--' + option)) filter[option] = flags.get('--' + option);
      }
      if (positional.length) filter.query = positional.join(' ');
      if (flags.has('--tag')) filter.tag = flags.get('--tag');
      if (flags.has('--kind')) filter.kind = flags.get('--kind');
      if (flags.has('--offset')) filter.offset = Number(flags.get('--offset'));
      if (flags.has('--limit')) filter.limit = Number(flags.get('--limit'));
      output = invoke(ctx, 'luna_knowledge_search', filter);
      break;
    }
    default: throw new Error(usage);
  }
  console.log(JSON.stringify(output, null, 2));
  if (output.pass === false) process.exitCode = 1;
}
