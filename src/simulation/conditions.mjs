// 结构化机制为主。文字中的明确矛盾也会阻断计算，禁止对冲突模型给出数值。
const registry={
  combat:{flags:['shield','regen','mitigation','phases'],pattern:/护盾|回血|回生命|生命回复|生命恢复|治疗|自愈|再生|吸血|减伤|多阶段|阶段切换|无敌帧/,need:'补充护盾、回复、减伤或阶段时间线'},
  economy:{flags:['prepaid','cap','debt','variable'],pattern:/入场费|门票费|先付|预付|先扣|垫付|资源上限|余额上限|负债|随机收入/,need:'按事件顺序验证启动资金、余额下限及结算规则'},
  route:{flags:['key','switch','consumable','dynamic'],pattern:/钥匙|消耗道具|消耗资源|开关|机关|动态门|门禁|单向门/,need:'补充钥匙、开关和资源状态转移'},
  draw:{flags:['ordered','combined','weighted','replacement','fixed','redraw'],pattern:/先.{0,10}(?:抓|抽|拿|摸).{0,14}(?:再|后|然后).{0,10}(?:抽|抓|拿|摸)|按顺序|依次抽|顺序抽取|有放回|保底|加权/,need:'明确各组件数量、顺序和抽取规则'},
  growth:{flags:['cap','breakthrough','reset','nonlinear'],pattern:/封顶|等级上限|突破|非线性|指数成长|重置等级|乘区/,need:'补充上限、突破或分段曲线'},
  coverage:{flags:['turning','switch','trajectory','movingRange'],pattern:/转向|转身|转速|切换目标|换目标|弹道|射程变化|多段覆盖|重新锁定/,need:'补充转向、弹道、目标切换和分段覆盖时间'},
};
export const conditionSchema={type:'object',additionalProperties:false,properties:Object.fromEntries(
  Object.entries(registry).map(([key,r])=>[key,{type:'array',maxItems:12,items:{enum:[...r.flags,'unknown']}}]))};
const labels={combat:'战斗',economy:'经济',route:'路线',draw:'抽牌',growth:'成长',coverage:'覆盖'};
// 文本里把机制说成“没有/不存在/无法……”时，不应按该机制停算。
const NEGATED=/(?:没有|没|无|并非|不是|不存在|不设|未设|不会|不能|不可|不允许|不支持|无需|不需要|禁止|取消|移除|去掉|排除|不含|不考虑|不采用|无法|不|未|without|not|no)(?:\s|[^\s，。；,.;!?]){0,4}$/i;
function liveMatch(pattern,text){
  const re=new RegExp(pattern.source,pattern.flags.includes('g')?pattern.flags:pattern.flags+'g');
  for(const m of text.matchAll(re)){
    const before=text.slice(Math.max(0,m.index-12),m.index);
    if(m[0]&&!NEGATED.test(before)) return true;
  }
  return false;
}
export function conflict(input,text='',conditions={}) {
  const positive=text.normalize('NFKC').toLowerCase().replace(/\s+/g,'')
    .replace(/(?:恢复|回复|回充|补充|回)(?:约|每秒)?(?:\d+(?:\.\d+)?%?)?(?:点|最大|当前|的)*(?:血量|血|生命值?|hp)|(?:血量|hp|生命值?)(?:每秒|持续|自动)?(?:回复|恢复|再生)|(?:每秒|持续|自动)回\d+(?:点)?血/g,'回血')
    .replace(/(?:回血|护盾|治疗|自愈|减伤|生命回复|生命恢复|入场费|钥匙|封顶|转向|阶段切换)(?:机制|效果)?(?:已经|已被|已|被)?(?:移除|去除|取消|关闭|禁用|删除|不存在)/g,'')
    .replace(/(?:不再|无|没有|不会)(?:任何|持续|自动|每秒)?(?:回血|治疗|自愈|吸血|再生)/g,'')
    .replace(/(?:不具备|不考虑|不存在|没有|取消|不会|不含|无需|禁止|无|不)(?:任何|额外)?(?:回血|护盾|减伤|生命回复|入场费|钥匙|封顶|切换目标|保底|转向|转身|重新锁定|阶段切换)/g,'');
  for (const [model,{pattern,need}] of Object.entries(registry)) {
    if (!input[model]) continue;
    const flags=conditions[model]||[];
    if (!flags.length && model==='combat' && /(?:每秒|持续|自动|可能|定时)(?:恢复|回复|回补)|(?:回血|治疗|护盾)(?:未知|不确定)|(?:是否|可能有)(?:回血|护盾|治疗)/.test(positive)) {
      return {model,flags:['unknown'],reason:'请确认回复、护盾等机制及其数值，补充 conditions.combat。'};
    }
    if (flags.length || liveMatch(pattern,positive)) return {model,flags,reason:labels[model]+'试算已停：'+need+'。'};
  }
}
