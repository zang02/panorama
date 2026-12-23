/* shared/finance.js — способы покупки и ипотека (контракт 1.9): порт contract/tools/finance.py один к одному, без зависимостей.
   Обычный скрипт без import/export: регистрирует globalThis.ZHK3D.finance (в Node — ещё и module.exports).
   Деньги — тенге (целые), доли — 0.165 = 16,5 %, сроки — месяцы; цена квартиры unit.price — млн ₸ (без надбавки).
   quote(program, price, dp, term, opts) — price в ₸ (как в finance.py price*(1+markup)); opts: income, object, variant, op, social, deposit.
   Сверка — data/finance-fixtures.json (копия contract/finance-fixtures.json). Нашёл расхождение с эталоном — править finance.py, не этот файл. */
(function(root){
'use strict';
const Z=root.ZHK3D=root.ZHK3D||{};
const EPS=1e-9;
const has=(o,k)=>o!=null&&o[k]!==undefined;
/** dict.get: ключ есть (даже null) — его значение, иначе d. */
const get=(o,k,d)=>has(o,k)?o[k]:d;
/** Округление денег до тенге: половина — вверх. */
const rnd=x=>Math.floor(x+0.5);
const pow=Math.pow;
/** 175000000 → «175 000 000» (как f'{x:,}'.replace(',', ' ')). */
const grp=n=>String(n).replace(/\B(?=(\d{3})+(?!\d))/g,' ');

/** Ежемесячный аннуитетный платёж, как ROUND(PMT) в калькуляторе. */
function annuity(loan,rate,n){
  if(n<=0)return 0;
  if(rate<=0)return rnd(loan/n);
  const i=rate/12,k=pow(1+i,n);
  return rnd(loan*i*k/(k-1));
}
/** Платёж, после которого остаётся balloon (его гасит депозит-заклад). */
function balloonAnnuity(principal,balloon,rate,n){
  const i=rate/12,k=pow(1+i,n);
  return (principal*k-balloon)*i/(k-1);
}
/** Ставка из сетки: строка — первый срок terms ≥ term, столбец — последний dp ≤ взноса; нет — null. */
function cell(grid,dp,term){
  const row=grid.terms.findIndex(t=>term<=t);
  const cols=[];grid.dp.forEach((d,c)=>{if(dp+EPS>=d)cols.push(c);});
  if(row<0||!cols.length)return null;
  return grid.rates[row][cols[cols.length-1]];
}
function pickGrid(p,income,object,variant){
  income=income||'confirmed';variant=variant||'standard';
  let cands=(p.grids||[]).filter(g=>get(g,'income','confirmed')===income&&get(g,'variant','standard')===variant);
  if(object){const f=cands.filter(g=>get(g,'object',object)===object);if(f.length)cands=f;}
  return cands.length?cands[0]:null;
}
function base(p,price,dp){
  const full=price*(1+get(p,'markup',0)),down=full*dp;
  return [full,down,full-down];
}
// Ежемесячный взнос по жилищному займу Отбасы, % от договорной суммы (лист «50-50», строка 16)
const HOUSING_PCT={6:0.0081,7:0.007,8:0.0062,9:0.0056,10:0.0051,11:0.0046,12:0.0043,14:0.0038,16:0.0034,18:0.0031,21:0.0028,23:0.0026,25:0.0025};
const CITY='Алматы'; // все ЖК витрины — в Алматы; у ЖК пока нет поля «город»

/** Минимальный взнос: по доходу (dpMinUnconfirmed) и по отделке (dpMinByFinish, v1.10 — Наурыз: чистовая 10 %, иначе 20 %). */
function dp_min_for(p,income,finish){
  let d=get(p,income==='unconfirmed'?'dpMinUnconfirmed':'dpMin',get(p,'dpMin',0));
  if(finish&&p.dpMinByFinish&&has(p.dpMinByFinish,finish))d=income==='unconfirmed'?Math.max(d,p.dpMinByFinish[finish]):p.dpMinByFinish[finish];
  return d;
}
/** Отделки корпуса: Building.finishes или все три у жилого (порт finishes.offered). */
const FIN_IDS=['rough','whitebox','turnkey'];
function offeredFinishes(b){return b.finishes!=null?b.finishes.slice():((b.kind||'residential')==='residential'?FIN_IDS.slice():[]);}
const pyRound=x=>{const f=Math.floor(x),d=x-f;return d<0.5?f:d>0.5?f+1:(f%2===0?f:f+1);}; // как round() в Python (до чётного)
/** Отделка объекта по умолчанию (порт finance.default_finish): finishMix или первая отделка корпуса; не квартира — null. */
function default_finish(unit,b){
  if(unit.category!=='apartment')return null;
  const fs=offeredFinishes(b),mix=b.finishMix;
  if(mix!=null&&fs.length>=2)return ((unit.idx+5*unit.floor)%12<pyRound(+mix*12))?fs[fs.length-1]:fs[0];
  return fs.length?fs[0]:null;
}
/** Расчёт по программе p: {program, errors[], priceFull, down, loan, rate, monthly, overpay, steps?, grid?, deposit?, note?}. */
function quote(p,price,dp,term,o){
  o=o||{};
  const income=o.income||'confirmed',object=o.object||'ddu',variant=o.variant||'standard';
  const finish=o.finish||null,op=o.op==null?5.0:o.op,social=!!o.social,deposit=o.deposit==null?null:o.deposit;
  const kind=p.kind;
  const res={program:p.id,errors:[]};
  let err=res.errors;
  if(kind==='todo'){err.push('условия не заданы');return res;}
  const unc=income==='unconfirmed';
  const dpMin=dp_min_for(p,income,finish);
  if(dp+EPS<dpMin)err.push(`взнос меньше ${rnd(dpMin*100)} %`);
  if(p.dpMax!=null&&dp>p.dpMax+EPS)err.push(`взнос больше ${rnd(p.dpMax*100)} %`);
  const tmax=get(p,unc?'termMaxUnconfirmed':'termMax',p.termMax);
  if(tmax&&term>tmax)err.push(`срок больше ${tmax} мес.`);
  const [full,down,loan]=base(p,price,dp);
  Object.assign(res,{priceFull:rnd(full),down:rnd(down),loan:rnd(loan)});
  const lmax=(object==='ready'&&p.loanMaxReady)?p.loanMaxReady:p.loanMax;
  if(lmax&&loan>lmax)err.push(`заём больше ${grp(lmax)} ₸`);
  if(p.loanMin&&loan<p.loanMin)err.push(`заём меньше ${grp(p.loanMin)} ₸`);

  if(kind==='grid'){
    const g=pickGrid(p,income,object,variant);
    const rate=g?cell(g,dp,term):null;
    if(rate==null){err.push('нет ставки для такого взноса и срока');return res;}
    const m=annuity(loan,rate,term);
    Object.assign(res,{rate,monthly:m,overpay:m*term-rnd(loan),grid:g.label});
  }else if(kind==='cascade'){
    const c=p.cascades.find(c=>c.object===object)||p.cascades[0];
    let col=null;
    if(dp+EPS>=c.dp[0]){c.dp.forEach((d,i)=>{if(dp+EPS>=d)col=i;});}
    if(col==null)return res;
    const rates=c.rates.map(r=>r[col]);
    const b=rates[rates.length-1];
    const a=loan*(b/12)*pow(1+b/12,term)/(pow(1+b/12,term)-1);
    let bal=loan;const pays=[];
    for(let k=1;k<=term;k++){
      const prin=a-bal*b/12;
      let r=rates[rates.length-1];for(let j=0;j<c.periods.length;j++){if(k<=c.periods[j]){r=rates[j];break;}}
      pays.push(prin+bal*r/12);bal-=prin;
    }
    const steps=[];let lo=1;
    c.periods.forEach((lim,j)=>{
      const hi=Math.min(lim,term);
      if(hi>=lo){const seg=pays.slice(lo-1,hi);steps.push({from:lo,to:hi,rate:rates[j],monthly:rnd(seg.reduce((s,x)=>s+x,0)/seg.length)});}
      lo=lim+1;
    });
    Object.assign(res,{rate:rates[0],steps,monthly:steps[0].monthly,overpay:rnd(pays.reduce((s,x)=>s+x,0)-loan)});
  }else if(kind==='deposit'){ // Алтын ұя: заём на полную цену, половина — на депозите-закладе
    const dep=full*p.depositShare;
    const m=balloonAnnuity(full,dep,p.rate,term);
    Object.assign(res,{rate:p.rate,loan:rnd(full),down:0,deposit:rnd(dep),monthly:rnd(m),overpay:rnd(m*term-(full-dep))});
    res.errors=err.filter(e=>!e.startsWith('взнос'));
  }else if(kind==='savings'){ // Көркем
    const dd=deposit||96;
    const st=p.steps.find(s=>s.deposit===dd);
    if(!st){err.push('нет такого срока депозита');return res;}
    const m1=annuity(full,st.rate,240);
    const after=full/2;
    const m2=annuity(after,st.after,st.afterMonths);
    Object.assign(res,{rate:st.rate,monthly:m1,steps:[
      {from:1,to:st.deposit,rate:st.rate,monthly:m1,note:`копите на депозите до ${rnd(p.depositTarget*100)} %`},
      {from:st.deposit+1,to:st.deposit+st.afterMonths,rate:st.after,monthly:m2}],
      overpay:rnd(m1*st.deposit+m2*st.afterMonths+full*dp-full)});
  }else if(kind==='otbasy'){
    if(op+EPS<get(p,'opMin',0))err.push(`оценочный показатель меньше ${p.opMin}`);
    const ok=p.bridgeRateByOP.filter(x=>op+EPS>=x.op);
    const r1=ok.length?ok[ok.length-1].rate:p.bridgeRateByOP[0].rate;
    const hy=p.housingYears;
    const r2=p.housingRateByTerm.find(x=>x.years>=hy).rate;
    const pct=HOUSING_PCT[hy];
    if(pct===undefined){err.push(`нет взноса по жилищному займу на ${hy} лет`);return res;}
    // как в калькуляторе: 30/70 считается от цены с надбавкой плюс 20 %, 50/50 — от цены
    const bs=p.id==='otbasy-30-70'?full*1.2:full;
    const m1=bs*r1/12,m2=bs*pct;
    const by=p.bridgeYears;
    Object.assign(res,{rate:r1,monthly:rnd(m1),steps:[
      {from:1,to:by*12,rate:r1,monthly:rnd(m1),note:'промежуточный заём, только вознаграждение'},
      {from:by*12+1,to:(by+hy)*12,rate:r2,monthly:rnd(m2),note:'жилищный заём'}],
      overpay:rnd(m1*by*12+m2*hy*12-loan/2)});
  }else if(kind==='nauryz'){
    const r1=p.rates[social?'social':'other'];
    const lm=get(p.loanMaxByCity,CITY,p.loanMaxByCity['*']);
    if(loan>lm)err.push(`заём больше ${grp(lm)} ₸`);
    const m=annuity(loan,r1,term);
    Object.assign(res,{rate:r1,monthly:m,overpay:m*term-rnd(loan),
      note:'первые 8 лет — предварительный заём, затем жилищный от 3,5 %; платёж упрощённо по ставке предзайма'});
  }
  return res;
}
/** Расчёт по входу как в POST /finance/quote: {programId, price (млн ₸), dp, term, income, object, variant, op, social, deposit, finish}. */
function quoteById(catalog,inp){
  if(inp.programId==='installment')return installment(catalog,inp.price,inp.dp,inp.term);
  const p=catalog.programs.find(x=>x.id===inp.programId);
  if(!p)return null;
  return quote(p,inp.price*1e6,inp.dp,inp.term,inp);
}

function loanLimit(p,object){
  if((object||'ddu')==='ready'&&p.loanMaxReady)return p.loanMaxReady;
  if(p.loanMaxByCity)return get(p.loanMaxByCity,CITY,p.loanMaxByCity['*']);
  return p.loanMax;
}
/** Проходит ли объект по программе (правило контракта 1.9). unit.price — млн ₸. */
function eligible(p,unit,building,complex){
  const stage=building.salesStage||'ddu';
  const fin=(complex&&complex.finance)||{};
  if(p.kind==='todo'||p.enabled===false)return false;
  if(!p.stages.includes(stage))return false;
  if(unit.category!==get(p,'category','apartment'))return false;
  if(p.quota&&!(unit.quotas||[]).includes(p.quota))return false;
  if(fin.programs!=null&&!fin.programs.includes(p.id))return false;
  const full=unit.price*1e6*(1+get(p,'markup',0));
  const dpMin=dp_min_for(p,'confirmed',default_finish(unit,building));
  const loan=full*(1-dpMin);
  const lmax=loanLimit(p,stage==='ready'?'ready':'ddu');
  if(lmax&&loan>lmax+0.5)return false;
  if(p.loanMin){
    const top=full*(1-get(p,'dpMax',dpMin));
    if(full*(1-dpMin)<p.loanMin-0.5&&top<p.loanMin-0.5)return false;
  }
  if(p.priceMax&&full>p.priceMax+0.5)return false;
  return true;
}
/** Unit.financing: {programs:[id], methods:[full|installment|tradein|mortgage]} — порядок программ как в каталоге. */
function financing(catalog,unit,building,complex){
  const stage=building.salesStage||'ddu';
  const pay=catalog.payment;
  const programs=catalog.programs.filter(p=>eligible(p,unit,building,complex)).map(p=>p.id);
  const methods=['full'];
  if(pay.installment.stages.includes(stage))methods.push('installment');
  if(pay.tradein.categories.includes(unit.category))methods.push('tradein');
  if(programs.length)methods.push('mortgage');
  return {programs,methods};
}
/** Рассрочка: взнос dp от цены (млн ₸), остаток равными платежами months месяцев, без переплаты. */
function installment(catalog,priceMln,dp,months){
  const c=catalog.payment.installment;
  const full=priceMln*1e6*(1+get(c,'markup',0));
  const err=[];
  if(dp+EPS<c.dpMin)err.push(`взнос меньше ${rnd(c.dpMin*100)} %`);
  months=Math.max(Math.trunc(months),c.minMonths);
  const down=rnd(full*dp);
  return {down,months,monthly:rnd((full-down)/months),overpay:0,errors:err};
}
/** Месяцев до сдачи: handover 'YYYY-Qn' — до конца квартала; today — Date (местные поля), 'YYYY-MM-DD' или {y,mo}. */
function handoverMonths(handover,today){
  let ty,tm;
  if(today==null)today=new Date();
  if(typeof today==='string'){const m=today.match(/^(\d+)-(\d+)/);ty=+m[1];tm=+m[2];}
  else if(today instanceof Date){ty=today.getFullYear();tm=today.getMonth()+1;}
  else{ty=today.y;tm=today.mo!=null?today.mo:today.m;}
  const y=parseInt(handover.slice(0,4),10),q=parseInt(handover.slice(-1),10);
  return (y-ty)*12+q*3-tm;
}
/** Проверки PUT /finance сверх схемы. Бросает Error с причиной; иначе true. */
function validateCatalog(cat){
  const need=(ok,msg)=>{if(!ok)throw new Error(msg);};
  const banks=cat.banks.map(b=>b.id);
  need(new Set(banks).size===banks.length,'повторяется id банка');
  const ids=cat.programs.map(p=>p.id);
  need(new Set(ids).size===ids.length,'повторяется id программы');
  need(!ids.includes('installment'),'id installment занят рассрочкой');
  const quotas=new Set(cat.quotas.map(q=>q.id));
  const inc=xs=>xs.every((a,i)=>i===xs.length-1||a<xs[i+1]);
  for(const p of cat.programs){
    need(banks.includes(p.bank),`${p.id}: нет банка ${p.bank}`);
    need(!p.quota||quotas.has(p.quota),`${p.id}: нет квоты ${p.quota}`);
    for(const g of p.grids||[]){
      need(inc(g.dp)&&inc(g.terms),`${p.id}: dp и terms сетки должны возрастать`);
      need(g.rates.length===g.terms.length&&g.rates.every(r=>r.length===g.dp.length),`${p.id}: размер rates не совпадает с terms × dp`);
    }
    if(p.kind==='grid')need(!!(p.grids&&p.grids.length),`${p.id}: у grid нет сеток`);
    for(const c of p.cascades||[]){
      need(inc(c.periods)&&(!p.termMax||c.periods[c.periods.length-1]>=p.termMax),`${p.id}: periods должны возрастать и покрывать termMax`);
      need(c.rates.length===c.periods.length&&c.rates.every(r=>r.length===c.dp.length),`${p.id}: размер rates каскада`);
    }
  }
  return true;
}
/** Мягкая проверка: null, если каталог верен, иначе текст причины. */
function catalogError(cat){try{validateCatalog(cat);return null;}catch(e){return e.message;}}

const api={dp_min_for,default_finish,rnd,annuity,balloonAnnuity,cell,pickGrid,quote,quoteById,eligible,financing,installment,handoverMonths,validateCatalog,catalogError,loanLimit,HOUSING_PCT,CITY,EPS};
Z.finance=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
