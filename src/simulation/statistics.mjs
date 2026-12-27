// 以一次独立观察为单位。IQR 标记只用于复查，绝不自动剔除样本。
export const MIN_EVIDENCE = 30;
function describe(values) {
  const n=values.length;
  if (!n) return {samples:0,mean:null,variance:null,ci95:null,outliers:0};
  let mean=0, m2=0;
  for (const [i,x] of values.entries()) {
    const d=x-mean;
    mean+=d/(i+1);
    m2+=d*(x-mean);
  }
  if(!Number.isFinite(mean)||!Number.isFinite(m2)) throw new Error('样本超出可计算范围');
  const variance=n>1?Math.max(0,m2/(n-1)):null;
  const half=1.96*Math.sqrt(variance/n);
  const sorted=values.slice().sort((a,b)=>a-b);
  function quantile(p) {
    const position=(n-1)*p, i=Math.floor(position);
    return sorted[i]+(position-i)*(sorted[Math.ceil(position)]-sorted[i]);
  }
  const low=quantile(.25), high=quantile(.75), margin=1.5*(high-low);
  const outliers=n<4?0:values.filter(v=>v<low-margin||v>high+margin).length;
  return {samples:n,mean,variance,ci95:n>=MIN_EVIDENCE?[mean-half,mean+half]:null,outliers};
}
// 用 95% 置信区间的全区间判定“达标”，不用点估计：只比均值会把噪声当成结论。
// lte 要求区间上界 <= target；gte 要求区间下界 >= target。均值已超标即 not_supported，
// 均值达标但区间跨过阈值即 inconclusive。样本不足 30 条不判 supported。
function decide(statistics, e) {
  if (statistics.samples < e.minSamples || statistics.samples < MIN_EVIDENCE || !statistics.ci95) return 'insufficient';
  const [low, high] = statistics.ci95;
  if (e.operator === 'lte' ? high <= e.target : low >= e.target) return 'supported';
  const missed = e.operator === 'lte' ? statistics.mean > e.target : statistics.mean < e.target;
  return missed ? 'not_supported' : 'inconclusive';
}
export function summarize(e) {
  const {observations,model,decision,publication,...meta}=e;
  const bags=new Map();
  for (const o of observations) {
    const k=o.group||'default';
    if(!bags.has(k)) bags.set(k,[]);
    bags.get(k).push(o.value);
  }
  if (bags.size>16) throw new Error('实验分组最多 16 个');
  const groups=Object.fromEntries([...bags].map(([k,v])=>{
    const stats=describe(v);
    return [k,{...stats,outcome:decide(stats,e)}];
  }));
  const statistics=describe(observations.map(o=>o.value));
  const {samples,mean}=statistics;
  return {...meta,samples,mean,statistics,groups,minEvidence:MIN_EVIDENCE,outcome:decide(statistics,e)};
}
