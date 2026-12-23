/* ui/buy.js — блок «Способы покупки» карточки квартиры (контракт 1.9): вкладки по Unit.financing.methods —
   100 % оплата, рассрочка, trade-in, ипотека (калькулятор по программам, «Сравнить программы», заявка с расчётом).
   Расчёты — ZHK3D.finance (js/shared/finance.js, порт contract/tools/finance.py). Каталог — APP.finCatalog, стадия и срок сдачи — корпус квартиры.
   На узком экране (≤ 639 px) вкладки превращаются в аккордеон: панель раскрывается под своим заголовком. */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const F=()=>window.ZHK3D.finance;
const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const kzt=n=>Math.round(n).toLocaleString('ru-RU')+' ₸';
const pct=r=>String(Math.round(r*10000)/100).replace('.',',')+' %';
const mln=v=>{const x=Math.round(v*100)/100;return String(x).replace('.',',')+' млн ₸';};
const years=m=>{const y=m/12;if(y!==Math.floor(y))return m+' мес.';const a=y%10,b=y%100;return y+' '+(b>10&&b<15?'лет':a===1?'год':a>1&&a<5?'года':'лет');};
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const get=(o,k,d)=>o&&o[k]!==undefined&&o[k]!==null?o[k]:d;
const asOfText=cat=>{const m=/^(\d{4})-(\d\d)-(\d\d)/.exec((cat&&cat.asOf)||'');return m?`${m[3]}.${m[2]}.${m[1]}`:'';};
const PAY=['full','installment','tradein','mortgage'];
const TAB_ICON={full:'fa-money-bill-wave',installment:'fa-calendar-days',tradein:'fa-arrows-rotate',mortgage:'fa-building-columns'};
const TAB_NAME={full:'100 % оплата',installment:'Рассрочка',tradein:'Trade-in',mortgage:'Ипотека'};

/* состояние карточки: сбрасывается при выборе другой квартиры, взнос и срок остаются */
let S=null,CTX=null;
function fresh(keep){
  return {method:null,programId:null,dp:keep?keep.dp:0.3,term:keep?keep.term:180,income:'confirmed',op:5,social:false,deposit:96,
    instDp:null,months:null,compare:false,lead:null};
}
const cat=()=>APP.finCatalog;
function unitFin(){return APP.Fin.of(CTX.unit,CTX.complex,cat());}
function building(){return CTX.complex.buildings.find(b=>b.id===CTX.unit.buildingId)||{};}
function stage(){return building().salesStage||'ddu';}
function progList(){const ids=unitFin().programs,c=cat();return c.programs.filter(p=>ids.includes(p.id));}
function curProg(){const l=progList();return l.find(p=>p.id===S.programId)||l[0]||null;}
function variantOf(p){const f=(CTX.complex.finance||{}).variants;return (f&&f[p.id])||'standard';}
const hasUnc=p=>p.kind==='grid'&&(p.grids||[]).some(g=>g.income==='unconfirmed');

/** Параметры программы при выбранных пользователем значениях: допустимые границы и «эффективные» взнос и срок. */
function limits(p){
  const unc=S.income==='unconfirmed'&&hasUnc(p),k=p.kind;
  const dpMin=k==='deposit'?0:F().dp_min_for(p,unc?'unconfirmed':'confirmed',CTX.finish); // контракт 1.10: взнос зависит от отделки (Наурыз)
  const dpMax=k==='savings'?Math.max(dpMin,get(p,'depositTarget',0.5)):get(p,'dpMax',0.9);
  const tMax=k==='otbasy'?(p.bridgeYears+p.housingYears)*12:k==='savings'?240:get(p,unc?'termMaxUnconfirmed':'termMax',get(p,'termMax',240));
  const tMin=Math.min(12,tMax);
  const fixedDp=k==='otbasy'||k==='deposit',fixedTerm=k==='otbasy'||k==='savings';
  const dp=fixedDp?dpMin:clamp(S.dp,dpMin,dpMax);
  const term=fixedTerm?tMax:clamp(Math.round(S.term),tMin,tMax);
  return {unc,dpMin,dpMax,tMin,tMax,fixedDp,fixedTerm,dp,term,income:unc?'unconfirmed':'confirmed'};
}
function optsOf(p,L){return {finish:CTX.finish,income:L.income,object:stage()==='ready'?'ready':'ddu',variant:variantOf(p),op:S.op,social:S.social,deposit:S.deposit};}
function quoteOf(p,price){const L=limits(p);return {L,q:F().quote(p,price*1e6,L.dp,L.term,optsOf(p,L))};}

/* ---------- публичное ---------- */
/** Блок целиком для квартиры u активного ЖК complex; price — млн ₸ выбранной отделки. */
function html(u,complex,price,finish){
  const prev=S&&CTX&&CTX.unit.id===u.id?S:null;
  CTX={unit:u,complex,price,finish:finish||null};S=prev||fresh(S?{dp:S.dp,term:S.term}:null);
  if(!cat()||!window.ZHK3D||!window.ZHK3D.finance)return '';
  const fin=unitFin(),ms=PAY.filter(m=>fin.methods.includes(m));
  if(!ms.length)return '';
  if(!S.method||!ms.includes(S.method))S.method=ms.includes('mortgage')?'mortgage':ms[0];
  const b=building();
  return `<div id="buy-block" class="space-y-2.5" data-methods="${ms.join(',')}" data-stage="${esc(stage())}" data-tab="${S.method}">
    <div class="text-[11px] uppercase tracking-wider text-slate-400 flex items-center gap-1.5"><i class="fa-solid fa-wallet text-indigo-400"></i>Способы покупки<span class="ml-auto normal-case tracking-normal text-slate-500">${esc(APP.Fin.stageText(b,cat()))}</span></div>
    <div class="buy-tabs" role="tablist">${ms.map(m=>`<div class="buy-sec" data-sec="${m}"><button type="button" role="tab" class="buy-tab${m===S.method?' on':''}" data-buy-tab="${m}" aria-selected="${m===S.method}" onclick="ZBuy.tab('${m}')"><i class="fa-solid ${TAB_ICON[m]}"></i><span>${TAB_NAME[m]}</span></button>
      <div class="buy-panel${m===S.method?' on':''}" data-buy-panel="${m}" role="tabpanel">${m===S.method?panel(m):''}</div></div>`).join('')}</div></div>`;
}
/** Цена изменилась (другая отделка): пересчитать выбранную вкладку. */
function setPrice(price,finish){if(!CTX)return;CTX.price=price;if(finish!==undefined)CTX.finish=finish||null;rerender();}
/** Есть ли открытый блок. */
const state=()=>S;

function rerender(){
  const host=document.querySelector('#buy-block [data-buy-panel].on');if(!host||!S)return;
  host.innerHTML=panel(S.method);out();
}
/** Вызвать после вставки html() в страницу: заполняет расчёт выбранной вкладки. */
function mounted(){out();}
function tab(m){
  if(!S)return;
  S.method=m;const root=$('buy-block');if(!root)return;root.dataset.tab=m;
  root.querySelectorAll('.buy-tab').forEach(b=>{const on=b.dataset.buyTab===m;b.classList.toggle('on',on);b.setAttribute('aria-selected',on);});
  root.querySelectorAll('.buy-panel').forEach(p=>{const on=p.dataset.buyPanel===m;p.classList.toggle('on',on);p.innerHTML=on?panel(m):'';});
  out();
}
function panel(m){return m==='full'?fullPanel():m==='installment'?instPanel():m==='tradein'?tradePanel():mortPanel();}

const row=(k,v,cls,attrs)=>`<div class="flex items-baseline justify-between gap-3 text-xs"><span class="text-slate-400">${k}</span><span class="font-semibold text-right ${cls||'text-slate-100'}" ${attrs||''}>${v}</span></div>`;
const leadBtn=`<button type="button" data-buy-lead onclick="ZBuy.lead()" class="w-full py-2 rounded-xl bg-indigo-600/90 hover:bg-indigo-500 text-xs font-semibold flex items-center justify-center gap-2"><i class="fa-solid fa-paper-plane"></i>Оставить заявку с этим расчётом</button>`;

/* ---------- ручной ввод взноса и срока ----------
   Поле показывает одно значение в разных единицах (% и ₸, месяцы и годы). Пока человек печатает, текст не трогаем: расчёт идёт
   по введённому, а вне границ — по ближайшей границе с подсказкой; при выходе из поля или Enter число встаёт в границы. */
const num=t=>{const s=String(t).replace(/[^\d.,]/g,'').replace(',','.');return s===''||!isFinite(+s)?null:+s;};
const short=v=>String(Math.round(v*100)/100).replace('.',',');
let NUMS={};
/** o: {key — поле состояния, err, min, max, hint(), units:[{id,suffix,label,step,from(v)→число в единицах,to(n)→v,fmt}]} */
function numField(title,o){
  NUMS[o.key]=o;
  return `<div data-num="${o.key}"><div class="text-[11px] text-slate-400 mb-1">${title}</div>
    <div style="display:grid;grid-template-columns:repeat(${o.units.length},minmax(0,1fr));gap:6px">${o.units.map((f,i)=>`<label style="display:flex;align-items:center;gap:6px" class="bg-ink-800 border border-white/10 rounded-xl px-2.5 py-2 text-xs font-semibold">
      <input id="${f.id}" type="text" inputmode="decimal" autocomplete="off" data-unit="${i}" data-min="${f.from(o.min)}" data-max="${f.from(o.max)}" aria-label="${title}, ${f.label}" ${o.min===o.max?'disabled':''} style="min-width:0;width:100%;background:transparent;outline:none"
        onfocus="this.select()" oninput="ZBuy.type('${o.key}',${i},this)" onchange="ZBuy.commit('${o.key}')" onkeydown="ZBuy.key(event,'${o.key}',${i},this)"><span class="text-slate-400" aria-hidden="true">${f.suffix}</span></label>`).join('')}</div>
    <div data-num-hint class="text-[10px] text-slate-500 mt-0.5"></div>${o.err?`<div data-err="${o.err}" class="text-[11px] text-rose-300 mt-0.5"></div>`:''}</div>`;
}
/** Значения во всех полях, кроме того, в котором сейчас печатают. */
function numSync(key,v,active){
  const o=NUMS[key],host=document.querySelector(`#buy-block [data-num="${key}"]`);if(!o||!host)return;
  o.units.forEach((f,i)=>{const el=$(f.id);if(el&&!(active&&active===el))el.value=f.fmt(f.from(v));});
  const bad=S.out===key,h=host.querySelector('[data-num-hint]');h.textContent=(bad?'Допустимо ':'')+o.hint();h.classList.toggle('text-rose-300',bad);h.classList.toggle('text-slate-500',!bad);
}
function typeNum(key,i,el){
  const o=NUMS[key],n=num(el.value);if(!S||!o||n==null)return;
  const v=o.units[i].to(n);S.out=v<o.min-1e-9||v>o.max+1e-9?key:null;S[key]=clamp(v,o.min,o.max);S.typing=el;out();S.typing=null;
}
function commitNum(){if(!S)return;S.out=null;out();}
function keyNum(e,key,i,el){
  const o=NUMS[key];if(e.key==='Enter'){e.preventDefault();commitNum();el.select();return;}
  const d=e.key==='ArrowUp'?1:e.key==='ArrowDown'?-1:0;if(!d||!o)return;
  e.preventDefault();const f=o.units[i];S.out=null;S[key]=clamp(f.to((num(el.value)||0)+d*f.step),o.min,o.max);out();
}
const dpUnits=(pid,sid,full)=>[{id:pid,suffix:'%',label:'проценты',step:1,from:v=>Math.round(v*1e4)/100,to:n=>n/100,fmt:short},
  {id:sid,suffix:'₸',label:'тенге',step:100000,from:v=>Math.round(full()*v),to:n=>n/full(),fmt:v=>Math.round(v).toLocaleString('ru-RU')}];
const monthUnit=id=>({id,suffix:'мес.',label:'месяцев',step:1,from:v=>v,to:n=>Math.round(n),fmt:v=>String(Math.round(v))});
const yearUnit=id=>({id,suffix:'лет',label:'лет',step:1,from:v=>v/12,to:n=>Math.round(n*12),fmt:short});

/* ---------- 100 % оплата ---------- */
function fullPanel(){
  const c=cat().payment.full,price=CTX.price*1e6,disc=F().rnd(price*c.discount),total=price-disc;
  return `<div class="space-y-2" data-pay="full">
    ${row('Цена',kzt(price))}
    ${row('Скидка '+pct(c.discount)+' при 100 % оплате','−'+kzt(disc),'text-emerald-300','data-discount="'+disc+'"')}
    <div class="flex items-baseline justify-between border-t border-white/10 pt-2"><span class="text-xs text-slate-300">Итого к оплате</span><b id="buy-total" data-value="${total}" class="text-lg text-emerald-400">${kzt(total)}</b></div>
    ${c.note?`<div class="text-[11px] text-slate-500">${esc(c.note)}</div>`:''}${leadBtn}</div>`;
}

/* ---------- рассрочка ---------- */
function instRange(){
  const c=cat().payment.installment,left=APP.Fin.monthsLeft(building());
  const max=Math.max(c.minMonths,left==null?c.defaultMonths:left);
  return {min:c.minMonths,max,left,dpMin:c.dpMin};
}
function instState(){
  const R=instRange();
  if(S.instDp==null)S.instDp=R.dpMin;
  if(S.months==null)S.months=R.max;
  S.instDp=clamp(S.instDp,R.dpMin,0.9);S.months=clamp(Math.round(S.months),R.min,R.max);
  return R;
}
function instPanel(){
  const R=instState(),c=cat().payment.installment;
  return `<div class="space-y-2.5" data-pay="installment">
    ${numField('Первоначальный взнос',{key:'instDp',err:'dp',min:R.dpMin,max:0.9,hint:()=>`от ${pct(R.dpMin)} до 90 %`,units:dpUnits('buy-idp','buy-idp-sum',()=>CTX.price*1e6*(1+get(c,'markup',0)))})}
    <div>${numField('Срок рассрочки',{key:'months',min:R.min,max:R.max,hint:()=>`от ${R.min} до ${R.max} мес.`,units:[monthUnit('buy-months')]})}
      <div class="text-[10px] text-slate-500 mt-0.5">${R.left!=null?`до конца квартала сдачи (${esc(APP.Fin.qText(building().handover))}) — ${R.max} мес.; можно уменьшить`:`по умолчанию ${R.max} мес.`}</div></div>
    <div id="buy-out" class="rounded-xl bg-ink-800/70 border border-white/10 p-2.5 space-y-1.5"></div>
    <div class="text-[11px] text-slate-500">${esc(c.note||'')}</div>${leadBtn}</div>`;
}
function instOut(){
  const R=instState(),r=F().installment(cat(),CTX.price,S.instDp,S.months),b=building();
  numSync('instDp',S.instDp,S.typing);numSync('months',S.months,S.typing);
  const out=$('buy-out');
  out.dataset.monthly=r.monthly;out.dataset.down=r.down;out.dataset.months=r.months;
  out.innerHTML=row('Первоначальный взнос',kzt(r.down))+row('Остаток',kzt(CTX.price*1e6*(1+get(cat().payment.installment,'markup',0))-r.down))
    +`<div class="flex items-baseline justify-between border-t border-white/10 pt-1.5"><span class="text-xs text-slate-300">Платёж в месяц</span><b id="buy-monthly" data-value="${r.monthly}" class="text-lg text-emerald-400">${kzt(r.monthly)}</b></div>`
    +row('Число платежей',r.months+' мес.')+row('Переплата','нет — без переплаты','text-emerald-300')
    +(b.handover?row('Срок сдачи',APP.Fin.qText(b.handover)+(R.left!=null?` · через ${R.left} мес.`:'')):'');
  const e=document.querySelector('#buy-block [data-err="dp"]');if(e)e.textContent=r.errors.join('; ');
}

/* ---------- trade-in ---------- */
function tradePanel(){
  const c=cat().payment.tradein;
  return `<div class="space-y-2.5" data-pay="tradein"><div class="text-xs text-slate-300 leading-snug">${esc(c.note||'Зачёт вашей квартиры в счёт новой после оценки.')}</div>
    <div class="text-[11px] text-slate-500">Менеджер свяжется с вами, назначит оценку вашей квартиры и пересчитает условия покупки.</div>
    <button type="button" id="buy-tradein-btn" data-buy-lead="tradein" onclick="ZBuy.lead('tradein')" class="w-full py-2 rounded-xl bg-indigo-600/90 hover:bg-indigo-500 text-xs font-semibold flex items-center justify-center gap-2"><i class="fa-solid fa-clipboard-check"></i>Заявка на оценку</button></div>`;
}

/* ---------- ипотека ---------- */
function mortPanel(){
  const list=progList(),p=curProg();
  if(!p)return '<div class="text-xs text-slate-400">Нет подходящих программ</div>';
  S.programId=p.id;
  const L=limits(p),c=cat();
  const groups=APP.Fin.programsByBank(c).map(g=>({bank:g.bank,programs:g.programs.filter(x=>list.some(y=>y.id===x.id))})).filter(g=>g.programs.length);
  const sel=`<select id="buy-prog" onchange="ZBuy.pick(this.value)" aria-label="Ипотечная программа" class="w-full bg-ink-800 border border-white/10 rounded-xl px-2.5 py-2 text-xs font-semibold focus:outline-none focus:border-indigo-400">${groups.map(g=>`<optgroup label="${esc(g.bank.name)}">${g.programs.map(x=>`<option value="${esc(x.id)}" ${x.id===p.id?'selected':''}>${esc(x.name)}</option>`).join('')}</optgroup>`).join('')}</select>`;
  const ctl=[];
  if(hasUnc(p))ctl.push(`<label class="flex items-center gap-2 text-xs"><input id="buy-income" type="checkbox" ${S.income==='unconfirmed'?'checked':''} onchange="ZBuy.income(this.checked)"> без подтверждения дохода <span class="text-slate-500">(взнос от ${Math.round(get(p,'dpMinUnconfirmed',p.dpMin)*100)} %)</span></label>`);
  if(p.kind==='nauryz')ctl.push(`<label class="flex items-center gap-2 text-xs"><input id="buy-social" type="checkbox" ${S.social?'checked':''} onchange="ZBuy.set('social',this.checked,true)"> льготная категория <span class="text-slate-500">(${pct(p.rates.social)} вместо ${pct(p.rates.other)})</span></label>`);
  if(p.kind==='otbasy')ctl.push(`<label class="flex items-center justify-between gap-2 text-xs"><span class="text-slate-300">Оценочный показатель (ОП)</span><select id="buy-op" onchange="ZBuy.set('op',+this.value,true)" class="bg-ink-800 border border-white/10 rounded-lg px-2 py-1 font-semibold">${p.bridgeRateByOP.map(x=>`<option value="${x.op}" ${x.op===S.op?'selected':''}>${String(x.op).replace('.',',')}</option>`).join('')}</select></label>`);
  if(p.kind==='savings')ctl.push(`<label class="flex items-center justify-between gap-2 text-xs"><span class="text-slate-300">Срок депозита «Копилка»</span><select id="buy-dep" onchange="ZBuy.set('deposit',+this.value,true)" class="bg-ink-800 border border-white/10 rounded-lg px-2 py-1 font-semibold">${p.steps.map(x=>`<option value="${x.deposit}" ${x.deposit===S.deposit?'selected':''}>${x.deposit} мес. (${years(x.deposit)}), ${pct(x.rate)}</option>`).join('')}</select></label>`);
  const FN={rough:'черновой',whitebox:'предчистовой',turnkey:'чистовой'};
  const dpHint=p.dpMinByFinish&&CTX.finish&&p.dpMinByFinish[CTX.finish]!=null
    ?`<div data-dp-hint data-dp-min="${p.dpMinByFinish[CTX.finish]}" class="text-[10px] text-slate-500">по Наурызу для ${FN[CTX.finish]||CTX.finish} — от ${Math.round(p.dpMinByFinish[CTX.finish]*100)} %</div>`:'';
  const full=()=>F().rnd(CTX.price*1e6*(1+get(p,'markup',0))); // цена в ипотеку: взнос считается от неё
  const dpCtl=(L.fixedDp?`<div class="flex justify-between text-xs"><span class="text-slate-400">Первоначальный взнос</span><b id="buy-dp-v" class="text-slate-100"></b></div><div data-err="dp" class="text-[11px] text-rose-300"></div>`
    :numField('Первоначальный взнос',{key:'dp',err:'dp',min:L.dpMin,max:L.dpMax,hint:()=>`от ${pct(L.dpMin)} до ${pct(L.dpMax)}, то есть от ${mln(full()/1e6*L.dpMin)}`,units:dpUnits('buy-dp','buy-dp-sum',full)}))+dpHint;
  const termCtl=L.fixedTerm?`<div class="flex justify-between text-xs"><span class="text-slate-400">Срок</span><b id="buy-term-v" class="text-slate-100"></b></div><div data-err="term" class="text-[11px] text-rose-300"></div>`
    :numField('Срок займа',{key:'term',err:'term',min:L.tMin,max:L.tMax,hint:()=>`от ${L.tMin} до ${L.tMax} мес. (${years(L.tMax)})`,units:[monthUnit('buy-term'),yearUnit('buy-term-years')]});
  return `<div class="space-y-2.5" data-pay="mortgage" data-program="${esc(p.id)}">
    <div><label class="block text-[11px] text-slate-400 mb-1" for="buy-prog">Программа</label>${sel}</div>
    ${ctl.join('')}${dpCtl}${termCtl}
    <div id="buy-out" class="rounded-xl bg-ink-800/70 border border-white/10 p-2.5 space-y-1.5"></div>
    <div id="buy-notes" class="space-y-1"></div>
    <details id="buy-extra" open class="text-[11px] text-slate-300"><summary class="cursor-pointer text-slate-400 select-none">Условия программы</summary><ul class="list-disc pl-4 mt-1 space-y-0.5">${(p.extra||[]).map(t=>`<li>${esc(t)}</li>`).join('')}</ul></details>
    <div class="grid grid-cols-1 gap-1.5">
      <button type="button" id="buy-compare-btn" onclick="ZBuy.compare()" class="w-full py-2 rounded-xl bg-ink-800 hover:bg-ink-800/60 border border-white/10 text-xs font-semibold flex items-center justify-center gap-2"><i class="fa-solid fa-scale-balanced text-sky-400"></i>${S.compare?'Скрыть сравнение':'Сравнить программы'}</button>
      <div id="buy-compare" class="${S.compare?'':'hidden'}"></div>${leadBtn}</div>
    <div class="text-[10px] text-slate-500 leading-snug" id="buy-foot">Расчёт приблизительный, условия банков на ${esc(asOfText(c))}</div></div>`;
}
function mortOut(){
  const p=curProg();if(!p||!$('buy-out'))return;
  const {L,q}=quoteOf(p,CTX.price),out=$('buy-out'),c=cat();
  const dpv=$('buy-dp-v'),tv=$('buy-term-v');
  numSync('dp',L.dp,S.typing);numSync('term',L.term,S.typing);
  if(dpv)dpv.textContent=p.kind==='deposit'?'не требуется':`${Math.round(L.dp*100)} % · ${kzt(q.down!=null?q.down:CTX.price*1e6*(1+get(p,'markup',0))*L.dp)}`;
  if(tv)tv.textContent=L.fixedTerm?(p.kind==='otbasy'?`${years(p.bridgeYears*12)} предзайм + ${years(p.housingYears*12)} жилищный заём`:years(L.term)):`${L.term} мес. · ${years(L.term)}`;
  const rows=[];
  const mk=get(p,'markup',0);
  rows.push(row('Цена в ипотеку',mln((q.priceFull!=null?q.priceFull:CTX.price*1e6)/1e6)+(mk>0?` <span class="ml-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px] font-bold" data-markup="${mk}">+${pct(mk).replace(' %','')} %</span>`:' <span class="ml-1 text-[10px] text-emerald-300">без надбавки</span>'),'text-slate-100','id="buy-price"'));
  rows.push(row('Первоначальный взнос',q.down!=null?(p.kind==='deposit'?'не требуется':kzt(q.down)):'—','text-slate-100','id="buy-down" data-value="'+(q.down==null?'':q.down)+'"'));
  if(p.kind==='deposit')rows.push(row('Депозит-заклад',q.deposit!=null?kzt(q.deposit):'—'));
  rows.push(row(p.kind==='deposit'?'Заём (на полную стоимость)':'Сумма займа',q.loan!=null?kzt(q.loan):'—','text-slate-100','id="buy-loan" data-value="'+(q.loan==null?'':q.loan)+'"'));
  rows.push(row('Ставка',q.rate!=null?pct(q.rate):'—','text-slate-100','id="buy-rate" data-value="'+(q.rate==null?'':q.rate)+'"'));
  rows.push(`<div class="flex items-baseline justify-between border-t border-white/10 pt-1.5"><span class="text-xs text-slate-300">Платёж в месяц${q.steps&&q.steps.length>1?' <span class="text-slate-500">(первый период)</span>':''}</span><b id="buy-monthly" data-value="${q.monthly==null?'':q.monthly}" class="text-lg text-emerald-400">${q.monthly!=null?kzt(q.monthly):'—'}</b></div>`);
  rows.push(row('Переплата',q.overpay!=null?kzt(q.overpay):'—','text-slate-100','id="buy-overpay" data-value="'+(q.overpay==null?'':q.overpay)+'"'));
  if(q.steps&&q.steps.length)rows.push(`<div id="buy-steps" class="mt-1 rounded-lg border border-white/10 divide-y divide-white/5 text-[11px]">${q.steps.map((s,i)=>`<div class="px-2 py-1 flex items-baseline justify-between gap-2" data-step="${i+1}"><span class="text-slate-400">${s.from}–${s.to} мес. · ${pct(s.rate)}</span><b class="text-slate-100">${kzt(s.monthly)}</b>${s.note?`<span class="basis-full text-[10px] text-slate-500">${esc(s.note)}</span>`:''}</div>`).join('')}</div>`);
  out.innerHTML=rows.join('');
  Object.assign(out.dataset,{program:p.id,monthly:q.monthly==null?'':q.monthly,rate:q.rate==null?'':q.rate,dp:L.dp,term:L.term,loan:q.loan==null?'':q.loan,errors:q.errors.length});
  // подсказки у полей
  const errs={dp:[],term:[],other:[]};
  q.errors.forEach(e=>(/^взнос/.test(e)?errs.dp:/^срок/.test(e)?errs.term:errs.other).push(e));
  ['dp','term'].forEach(k=>{const el=document.querySelector(`#buy-block [data-err="${k}"]`);if(el)el.textContent=errs[k].join('; ');});
  // пометки
  const notes=[],st=stage();
  if(errs.other.length)notes.push(`<div class="text-[11px] text-rose-300" role="alert" data-note="error">${errs.other.map(esc).join('; ')}</div>`);
  if(p.ddExtraCollateral&&st==='ddu')notes.push(`<div class="text-[11px] text-amber-200 flex gap-1.5" data-note="collateral"><i class="fa-solid fa-triangle-exclamation mt-0.5"></i>Нужен дополнительный залог на стадии ДДУ</div>`);
  if(st==='presale')notes.push(`<div class="text-[11px] text-sky-200 flex gap-1.5" data-note="presale"><i class="fa-solid fa-hourglass-half mt-0.5"></i>Очередь на стадии pre-sales: ипотека банка до заключения ДДУ</div>`);
  if(p.quota){const qq=(c.quotas||[]).find(x=>x.id===p.quota);notes.push(`<div class="text-[11px] text-indigo-200 flex gap-1.5" data-note="quota"><i class="fa-solid fa-ticket mt-0.5"></i>Квота «${esc(qq?qq.name:p.quota)}»${qq&&qq.note?': '+esc(qq.note):''}</div>`);}
  $('buy-notes').innerHTML=notes.join('');
  if(S.compare)compareOut();
}
/** Таблица всех программ квартиры при текущих взносе и сроке (без подгонки под границы программы). */
function compareOut(){
  const host=$('buy-compare');if(!host)return;
  const rows=progList().map(p=>{
    const q=F().quote(p,CTX.price*1e6,S.dp,S.term,{finish:CTX.finish,income:'confirmed',object:stage()==='ready'?'ready':'ddu',variant:variantOf(p),op:S.op,social:S.social,deposit:S.deposit});
    const bad=q.errors.length>0||q.monthly==null;return {p,q,bad,why:q.errors[0]||'нет расчёта'};});
  rows.sort((a,b)=>(a.bad-b.bad)||((a.q.monthly||0)-(b.q.monthly||0)));
  host.innerHTML=`<table class="w-full text-[11px] border-collapse" id="buy-cmp-table"><thead><tr class="text-slate-500 text-left"><th class="font-medium py-1">Программа</th><th class="font-medium text-right">Ставка</th><th class="font-medium text-right">Платёж</th><th class="font-medium text-right">Переплата</th></tr></thead><tbody>
    ${rows.map(r=>`<tr data-cmp="${esc(r.p.id)}" data-bad="${r.bad?1:0}" data-monthly="${r.bad?'':r.q.monthly}" onclick="ZBuy.pick('${esc(r.p.id)}')" class="cursor-pointer border-t border-white/5 ${r.bad?'text-slate-500':'text-slate-100 hover:bg-white/5'}">
      <td class="py-1 pr-1"><div class="font-semibold">${esc(r.p.name)}</div><div class="text-[10px] ${r.bad?'text-rose-300/80':'text-slate-500'}">${r.bad?esc(r.why):esc(APP.Fin.bankName(cat(),r.p.bank))}</div></td>
      <td class="text-right whitespace-nowrap">${r.bad||r.q.rate==null?'—':pct(r.q.rate)}</td><td class="text-right whitespace-nowrap font-semibold">${r.bad?'—':kzt(r.q.monthly)}</td><td class="text-right whitespace-nowrap">${r.bad||r.q.overpay==null?'—':kzt(r.q.overpay)}</td></tr>`).join('')}</tbody></table>
    <div class="text-[10px] text-slate-500 mt-1">Взнос ${short(S.dp*100)} % и срок ${S.term} мес. — как в калькуляторе; нажмите строку, чтобы выбрать программу.</div>`;
}

/* ---------- действия ---------- */
function out(){if(!S)return;if(S.method==='mortgage')mortOut();else if(S.method==='installment')instOut();}
function set(k,v,rebuild){
  if(!S)return;S.out=null;
  if(k==='dp'||k==='instDp')v=+v;else if(k==='term'||k==='months')v=+v;
  S[k]=v;
  if(k==='term'||k==='dp'){if(!isFinite(S[k]))return;}
  if(rebuild)rerender();
  out();
}
function pick(id){if(!S)return;S.programId=id;if(S.method!=='mortgage')S.method='mortgage';rerender();}
function income(on){S.income=on?'unconfirmed':'confirmed';rerender();}
function compare(){S.compare=!S.compare;const h=$('buy-compare');if(h)h.classList.toggle('hidden',!S.compare);const b=$('buy-compare-btn');if(b)b.lastChild.textContent=S.compare?'Скрыть сравнение':'Сравнить программы';if(S.compare)compareOut();}
/** Заявка с этим расчётом: LeadInput.finance {method, programId, dp, term, monthly}. */
function leadFinance(method){
  method=method||S.method;
  const base={method,programId:null,dp:null,term:null,monthly:null};
  if(method==='installment'){instState();const r=F().installment(cat(),CTX.price,S.instDp,S.months);return Object.assign(base,{dp:S.instDp,term:r.months,monthly:r.monthly});}
  if(method==='mortgage'){const p=curProg();if(!p)return base;const {L,q}=quoteOf(p,CTX.price);
    return Object.assign(base,{programId:p.id,dp:Math.round(L.dp*10000)/10000,term:L.term,monthly:q.monthly==null?null:q.monthly});}
  return base;
}
function leadText(f){
  if(f.method==='full')return '100 % оплата';
  if(f.method==='tradein')return 'Trade-in: заявка на оценку';
  if(f.method==='installment')return `Рассрочка · взнос ${short(f.dp*100)} % · ${f.term} мес. · ${kzt(f.monthly)}/мес.`;
  const p=APP.Fin.progOf(cat(),f.programId);
  return `Ипотека · ${p?APP.Fin.bankName(cat(),p.bank)+' «'+p.name+'»':f.programId} · взнос ${short(f.dp*100)} % · ${f.term} мес. · ${f.monthly!=null?kzt(f.monthly)+'/мес.':''}`;
}
function lead(method){
  if(!S)return;
  const f=leadFinance(method);S.lead=f;
  if(typeof window.setLeadFinance==='function')window.setLeadFinance(f,leadText(f));
}
window.ZBuy={type:typeNum,commit:commitNum,key:keyNum,html,mounted,setPrice,tab,set,pick,income,compare,lead,state,leadFinance,leadText};
APP.Buy=window.ZBuy;
})();
