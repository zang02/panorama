/* ui/fin-admin.js — админка «Ипотека» (контракт 1.9, только admin): банки и программы, форма программы с редактором сетки ставок,
   настройки оплаты (скидка, рассрочка, trade-in), квоты; «Программы ЖК». Сохранение: API-режим — PUT /finance (422 показываем),
   демо-режим и файл — в сохранение проекта (state.finance). Проверка до отправки — ZHK3D.finance.validateCatalog (правило PUT /finance). */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const A=()=>window.ADM;
let draft=null,open=null,gsel={},dirty=false,err='';
const KINDS={grid:'сетка',cascade:'каскад',deposit:'депозит',savings:'накопит.',otbasy:'Отбасы',nauryz:'Наурыз',todo:'—'};
const STAGES=[['presale','Pre-sales'],['ddu','ДДУ'],['ready','Сдан']];
const fld='w-full bg-ink-900 border border-white/10 rounded-lg px-2 py-1 text-[11px] focus:outline-none focus:border-amber-400';
const clone=o=>JSON.parse(JSON.stringify(o));
const num=(v,k)=>{const x=parseFloat(String(v).replace(',','.'));return isFinite(x)?x*(k||1):null;};
const pctv=v=>v==null?'':Math.round(v*10000)/100;

function canEdit(){if(!A().isApi())return true;const s=APP.API.session();return !!s&&s.user.role==='admin';}
function load(){draft=clone(A().state.finance||APP.finCatalog);dirty=false;err='';open=null;}
function render(){
  const host=$('p-fin');if(!host)return;
  if(!canEdit()){host.innerHTML='<div class="text-xs text-slate-400">Раздел «Ипотека» доступен только роли admin.</div>';return;}
  if(!draft)load();
  const d=draft,pay=d.payment;
  host.innerHTML=`
    <div class="flex items-center justify-between gap-2"><span class="text-xs font-semibold text-slate-300">Банки и программы <span class="text-slate-500 font-normal">· на ${esc(d.asOf||'')}</span></span>
      <button id="fin-reload" onclick="FinAdmin.reload()" title="Отменить несохранённые правки" class="px-2.5 py-1 rounded-lg bg-ink-800 text-[11px] font-semibold"><i class="fa-solid fa-rotate"></i></button></div>
    ${d.banks.map(b=>bankBlock(b)).join('')}
    <div class="flex gap-1.5"><input id="fin-nb-id" placeholder="id банка" class="${fld} w-24"><input id="fin-nb-name" placeholder="Название банка" class="${fld}"><button onclick="FinAdmin.addBank()" class="px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-[11px] font-semibold whitespace-nowrap"><i class="fa-solid fa-plus"></i> Банк</button></div>
    <div class="bg-ink-850 border border-white/10 rounded-xl p-2.5 space-y-1.5 text-[11px]" id="fin-pay">
      <div class="font-bold text-slate-300">Способы оплаты</div>
      <div class="grid grid-cols-2 gap-1.5">
        <label class="flex items-center gap-1 bg-ink-900 border border-white/10 rounded-lg px-2 py-1" title="Скидка при 100 % оплате">Скидка, %<input id="fin-disc" type="number" step="0.1" min="0" max="50" value="${pctv(pay.full.discount)}" onchange="FinAdmin.pay('discount',this.value)" class="w-full bg-transparent text-right focus:outline-none"></label>
        <label class="flex items-center gap-1 bg-ink-900 border border-white/10 rounded-lg px-2 py-1">Рассрочка: взнос от, %<input id="fin-idp" type="number" step="1" min="0" max="100" value="${pctv(pay.installment.dpMin)}" onchange="FinAdmin.pay('dpMin',this.value)" class="w-full bg-transparent text-right focus:outline-none"></label>
        <label class="flex items-center gap-1 bg-ink-900 border border-white/10 rounded-lg px-2 py-1">Мин. месяцев<input id="fin-imin" type="number" min="1" value="${pay.installment.minMonths}" onchange="FinAdmin.pay('minMonths',this.value)" class="w-full bg-transparent text-right focus:outline-none"></label>
        <label class="flex items-center gap-1 bg-ink-900 border border-white/10 rounded-lg px-2 py-1">По умолчанию, мес.<input id="fin-idef" type="number" min="1" value="${pay.installment.defaultMonths}" onchange="FinAdmin.pay('defaultMonths',this.value)" class="w-full bg-transparent text-right focus:outline-none"></label>
      </div>
      <div class="flex flex-wrap gap-x-4 gap-y-1">Рассрочка на стадиях: ${STAGES.map(([k,t])=>`<label class="flex items-center gap-1"><input type="checkbox" ${pay.installment.stages.includes(k)?'checked':''} onchange="FinAdmin.payStage('${k}',this.checked)"> ${t}</label>`).join('')}</div>
      <label class="block text-slate-400">Trade-in (текст в карточке)<textarea rows="2" onchange="FinAdmin.pay('tradeinNote',this.value)" class="${fld} mt-0.5 resize-none">${esc(pay.tradein.note||'')}</textarea></label>
    </div>
    <div class="bg-ink-850 border border-white/10 rounded-xl p-2.5 space-y-1.5 text-[11px]"><div class="font-bold text-slate-300">Квоты</div>
      ${d.quotas.map((q,i)=>`<div class="flex gap-1.5 items-center"><code class="text-slate-500 w-24 truncate">${esc(q.id)}</code><input value="${esc(q.name)}" onchange="FinAdmin.quotaName(${i},this.value)" class="${fld}"></div>`).join('')}
      <div class="text-slate-500">Квота у квартиры выставляется в её редакторе (флажок «Наурыз / Ұмай»).</div></div>
    <div id="fin-err" class="${err?'':'hidden '}text-xs text-rose-300 bg-rose-950/40 border border-rose-800/50 rounded-xl px-2.5 py-1.5" role="alert">${esc(err)}</div>
    <button id="fin-save" onclick="FinAdmin.save()" class="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-ink-900 font-bold text-xs flex items-center justify-center gap-2"><i class="fa-solid fa-floppy-disk"></i>Сохранить каталог${dirty?' *':''}</button>`;
}
function bankBlock(b){
  const ps=draft.programs.filter(p=>p.bank===b.id);
  return `<div class="bg-ink-850 border border-white/10 rounded-xl p-2.5 space-y-1.5" data-fin-bank="${esc(b.id)}">
    <div class="flex items-center gap-1.5"><input value="${esc(b.name)}" onchange="FinAdmin.bankName('${esc(b.id)}',this.value)" class="flex-1 bg-transparent text-xs font-bold focus:outline-none border-b border-transparent focus:border-amber-400">
      <button onclick="FinAdmin.addProg('${esc(b.id)}')" title="Добавить программу (сетка)" class="px-2 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-[11px] font-semibold"><i class="fa-solid fa-plus"></i></button>
      <button onclick="FinAdmin.delBank('${esc(b.id)}')" aria-label="Удалить банк" class="w-7 h-7 rounded-lg bg-ink-800 hover:bg-rose-600/80 grid place-items-center"><i class="fa-solid fa-trash-can text-xs"></i></button></div>
    ${ps.map(p=>progRow(p)).join('')||'<div class="text-[11px] text-slate-500">Программ нет.</div>'}</div>`;
}
function progRow(p){
  const on=p.enabled!==false;
  return `<div class="rounded-lg bg-ink-900/70 border border-white/5" data-fp="${esc(p.id)}">
    <div class="flex items-center gap-2 px-2 py-1.5 text-[11px]"><label class="flex items-center gap-1.5 flex-1 min-w-0"><input type="checkbox" data-fp-on="${esc(p.id)}" ${on?'checked':''} onchange="FinAdmin.toggle('${esc(p.id)}',this.checked)"><span class="truncate ${on?'':'text-slate-500 line-through'}" title="${esc(p.name)}">${esc(p.name)}</span></label>
      <span class="text-slate-500">${KINDS[p.kind]||p.kind}</span>
      <button data-fp-edit="${esc(p.id)}" onclick="FinAdmin.edit('${esc(p.id)}')" aria-label="Изменить" class="w-6 h-6 rounded bg-ink-800 hover:bg-ink-800/60 grid place-items-center"><i class="fa-solid fa-pen text-[10px]"></i></button>
      <button data-fp-del="${esc(p.id)}" onclick="FinAdmin.delProg('${esc(p.id)}')" aria-label="Удалить" class="w-6 h-6 rounded bg-ink-800 hover:bg-rose-600/80 grid place-items-center"><i class="fa-solid fa-trash-can text-[10px]"></i></button></div>
    ${open===p.id?progForm(p):''}</div>`;
}
function progForm(p){
  const cell='flex items-center gap-1 bg-ink-900 border border-white/10 rounded-lg px-2 py-1';
  const inp=(label,key,val,extra)=>`<label class="${cell}">${label}<input data-pf="${key}" type="number" step="any" value="${val==null?'':val}" onchange="FinAdmin.field('${esc(p.id)}','${key}',this.value)" ${extra||''} class="w-full bg-transparent text-right focus:outline-none"></label>`;
  const quotas=draft.quotas.map(q=>`<option value="${esc(q.id)}" ${p.quota===q.id?'selected':''}>${esc(q.name)}</option>`).join('');
  return `<div class="border-t border-white/5 p-2 space-y-1.5 text-[11px]" data-fp-form="${esc(p.id)}">
    <input data-pf="name" value="${esc(p.name)}" onchange="FinAdmin.field('${esc(p.id)}','name',this.value)" class="${fld}" placeholder="Название">
    <div class="grid grid-cols-2 gap-1.5">
      <label class="${cell}">Банк<select data-pf="bank" onchange="FinAdmin.field('${esc(p.id)}','bank',this.value)" class="flex-1 min-w-0 bg-transparent focus:outline-none">${draft.banks.map(b=>`<option value="${esc(b.id)}" ${p.bank===b.id?'selected':''}>${esc(b.name)}</option>`).join('')}</select></label>
      <label class="${cell}">Категория<select data-pf="category" onchange="FinAdmin.field('${esc(p.id)}','category',this.value)" class="flex-1 bg-transparent focus:outline-none"><option value="apartment" ${(p.category||'apartment')==='apartment'?'selected':''}>квартиры</option><option value="commercial" ${p.category==='commercial'?'selected':''}>коммерция</option></select></label>
      ${inp('Надбавка, %','markup',pctv(p.markup||0))}${inp('Взнос от, %','dpMin',pctv(p.dpMin))}${inp('Взнос до, %','dpMax',pctv(p.dpMax))}${inp('Срок до, мес.','termMax',p.termMax)}
      ${inp('Заём от, ₸','loanMin',p.loanMin)}${inp('Заём до, ₸','loanMax',p.loanMax)}
      <label class="${cell} col-span-2">Квота<select data-pf="quota" onchange="FinAdmin.field('${esc(p.id)}','quota',this.value)" class="flex-1 bg-transparent focus:outline-none"><option value="">нет</option>${quotas}</select></label></div>
    <div class="flex flex-wrap gap-x-3 gap-y-1">Стадии: ${STAGES.map(([k,t])=>`<label class="flex items-center gap-1"><input type="checkbox" data-pf-stage="${k}" ${p.stages.includes(k)?'checked':''} onchange="FinAdmin.stage('${esc(p.id)}','${k}',this.checked)"> ${t}</label>`).join('')}</div>
    <label class="block text-slate-400">Условия (по строке на пункт)<textarea data-pf="extra" rows="4" onchange="FinAdmin.field('${esc(p.id)}','extra',this.value)" class="${fld} mt-0.5 resize-y">${esc((p.extra||[]).join('\n'))}</textarea></label>
    ${gridEditor(p)}</div>`;
}
/* ---- редактор сетки ставок: срок × взнос ---- */
function gridsOf(p){
  if(p.kind==='grid')return (p.grids||[]).map((g,i)=>({g,key:'grids',i,rowsKey:'terms',label:g.label||('Сетка '+(i+1))}));
  if(p.kind==='cascade')return (p.cascades||[]).map((g,i)=>({g,key:'cascades',i,rowsKey:'periods',label:g.label||('Каскад '+(i+1))}));
  return [];
}
function gridEditor(p){
  const gs=gridsOf(p);if(!gs.length)return `<div class="text-slate-500">У программы вида «${KINDS[p.kind]||p.kind}» ставки заданы формулой; сетки нет.</div>`;
  const si=Math.min(gsel[p.id]||0,gs.length-1),{g,key,i,rowsKey}=gs[si];
  const rows=g[rowsKey],th=rowsKey==='terms'?'срок ≤, мес.':'период до, мес.';
  const ci='w-14 bg-ink-900 border border-white/10 rounded px-1 py-0.5 text-right focus:outline-none focus:border-amber-400';
  return `<div class="space-y-1" data-grid-ed="${esc(p.id)}">
    <div class="flex items-center gap-1.5"><span class="font-bold text-slate-300">Сетка ставок, %</span>
      <select data-grid-sel onchange="FinAdmin.gridPick('${esc(p.id)}',+this.value)" class="flex-1 min-w-0 bg-ink-900 border border-white/10 rounded px-1 py-0.5">${gs.map((x,n)=>`<option value="${n}" ${n===si?'selected':''}>${esc(x.label)}</option>`).join('')}</select></div>
    <div class="overflow-x-auto"><table class="text-[10px] border-collapse" data-grid="${key}:${i}"><thead><tr><th class="text-left text-slate-500 pr-1 whitespace-nowrap">${th} \\ взнос ≥, %</th>
      ${g.dp.map((d,c)=>`<th class="px-0.5"><div class="flex items-center gap-0.5"><input data-dp="${c}" type="number" step="any" value="${pctv(d)}" onchange="FinAdmin.gridDp('${esc(p.id)}',${si},${c},this.value)" class="${ci}"><button data-del-col="${c}" onclick="FinAdmin.gridDelCol('${esc(p.id)}',${si},${c})" aria-label="Удалить столбец" class="text-slate-500 hover:text-rose-400">×</button></div></th>`).join('')}
      <th><button data-add-col onclick="FinAdmin.gridAddCol('${esc(p.id)}',${si})" aria-label="Добавить столбец" class="px-1.5 rounded bg-ink-800 hover:bg-ink-800/60">+</button></th></tr></thead><tbody>
      ${rows.map((t,r)=>`<tr><td class="pr-1"><div class="flex items-center gap-0.5"><input data-row="${r}" type="number" step="1" value="${t}" onchange="FinAdmin.gridRow('${esc(p.id)}',${si},${r},this.value)" class="${ci}"><button data-del-row="${r}" onclick="FinAdmin.gridDelRow('${esc(p.id)}',${si},${r})" aria-label="Удалить строку" class="text-slate-500 hover:text-rose-400">×</button></div></td>
        ${g.rates[r].map((v,c)=>`<td class="px-0.5 py-0.5"><input data-cell="${r},${c}" type="number" step="any" value="${pctv(v)}" onchange="FinAdmin.gridCell('${esc(p.id)}',${si},${r},${c},this.value)" class="${ci}"></td>`).join('')}<td></td></tr>`).join('')}
      </tbody></table></div>
    <button data-add-row onclick="FinAdmin.gridAddRow('${esc(p.id)}',${si})" class="px-2 py-1 rounded bg-ink-800 hover:bg-ink-800/60 border border-white/10">+ строка</button>
    <span class="text-slate-500">Ставка: строка — первый срок ≥ нужного, столбец — последний взнос ≤ вашего. Пусто — нет ставки.</span></div>`;
}
const prog=id=>draft.programs.find(p=>p.id===id);
function gridOf(id,si){const p=prog(id);return gridsOf(p)[si];}
function touch(){dirty=true;err='';const b=$('fin-save');if(b&&!/\*$/.test(b.textContent))b.lastChild.textContent='Сохранить каталог *';}
const FinAdmin={
  render,load,
  reload(){load();render();},
  toggle(id,on){prog(id).enabled=!!on;touch();render();},
  edit(id){open=open===id?null:id;render();},
  delProg(id){if(!confirm('Удалить программу?'))return;draft.programs=draft.programs.filter(p=>p.id!==id);if(open===id)open=null;touch();render();},
  delBank(id){if(draft.programs.some(p=>p.bank===id)&&!confirm('Удалить банк вместе с его программами?'))return;draft.programs=draft.programs.filter(p=>p.bank!==id);draft.banks=draft.banks.filter(b=>b.id!==id);touch();render();},
  bankName(id,v){const b=draft.banks.find(x=>x.id===id);if(b&&v.trim())b.name=v.trim();touch();},
  addBank(){
    const id=$('fin-nb-id').value.trim().toLowerCase(),name=$('fin-nb-name').value.trim();
    if(!/^[a-z0-9][a-z0-9-]*$/.test(id)||!name){err='Банк: id — латиница, цифры и дефис; название обязательно';render();return;}
    if(draft.banks.some(b=>b.id===id)){err='Банк с таким id уже есть';render();return;}
    draft.banks.push({id,name});touch();render();
  },
  addProg(bank){
    let n=1;while(draft.programs.some(p=>p.id===`${bank}-new-${n}`))n++;
    const id=`${bank}-new-${n}`;
    draft.programs.push({id,bank,name:'Новая программа '+n,kind:'grid',stages:['ddu'],markup:0.05,dpMin:0.2,termMax:240,extra:[],
      grids:[{label:'Стандарт',variant:'standard',income:'confirmed',dp:[0.2,0.3],terms:[60,240],rates:[[0.18,0.17],[0.19,0.18]]}]});
    open=id;touch();render();
  },
  field(id,k,v){
    const p=prog(id);
    if(k==='name'){p.name=v.trim()||p.name;}
    else if(k==='bank'||k==='category'){p[k]=v;}
    else if(k==='quota'){if(v)p.quota=v;else delete p.quota;}
    else if(k==='extra'){p.extra=v.split('\n').map(x=>x.trim()).filter(Boolean);}
    else{const share=(k==='markup'||k==='dpMin'||k==='dpMax');const x=num(v,share?0.01:1);if(x==null)delete p[k];else p[k]=share?Math.round(x*1e6)/1e6:x;}
    touch();if(k==='name'||k==='bank')render();
  },
  stage(id,k,on){const p=prog(id),s=new Set(p.stages);on?s.add(k):s.delete(k);p.stages=STAGES.map(x=>x[0]).filter(x=>s.has(x));touch();},
  pay(k,v){
    const pay=draft.payment;
    if(k==='discount')pay.full.discount=(num(v,0.01)||0);
    else if(k==='tradeinNote')pay.tradein.note=v;
    else if(k==='dpMin')pay.installment.dpMin=(num(v,0.01)||0);
    else pay.installment[k]=Math.max(1,Math.round(num(v)||1));
    touch();
  },
  payStage(k,on){const s=new Set(draft.payment.installment.stages);on?s.add(k):s.delete(k);draft.payment.installment.stages=STAGES.map(x=>x[0]).filter(x=>s.has(x));touch();},
  quotaName(i,v){if(v.trim())draft.quotas[i].name=v.trim();touch();},
  gridPick(id,i){gsel[id]=i;render();},
  gridCell(id,si,r,c,v){const {g}=gridOf(id,si);const x=num(v,0.01);g.rates[r][c]=x==null?null:Math.round(x*1e6)/1e6;touch();},
  gridDp(id,si,c,v){const {g}=gridOf(id,si);g.dp[c]=Math.round((num(v,0.01)||0)*1e6)/1e6;touch();},
  gridRow(id,si,r,v){const {g,rowsKey}=gridOf(id,si);g[rowsKey][r]=Math.round(num(v)||0);touch();},
  gridAddRow(id,si){const {g,rowsKey}=gridOf(id,si);const last=g[rowsKey][g[rowsKey].length-1]||0;g[rowsKey].push(last+12);g.rates.push(g.rates.length?g.rates[g.rates.length-1].slice():g.dp.map(()=>null));touch();render();},
  gridDelRow(id,si,r){const {g,rowsKey}=gridOf(id,si);if(g[rowsKey].length<2)return;g[rowsKey].splice(r,1);g.rates.splice(r,1);touch();render();},
  gridAddCol(id,si){const {g}=gridOf(id,si);const last=g.dp[g.dp.length-1]||0;g.dp.push(Math.round((last+0.1)*100)/100);g.rates.forEach(row=>row.push(row.length?row[row.length-1]:null));touch();render();},
  gridDelCol(id,si,c){const {g}=gridOf(id,si);if(g.dp.length<2)return;g.dp.splice(c,1);g.rates.forEach(row=>row.splice(c,1));touch();render();},
  async save(){
    err='';
    const e=window.ZHK3D.finance.catalogError(draft);
    if(e){err=e;render();A().toast('Каталог не сохранён: '+e,'warn');return false;}
    const body=clone(draft);
    if(A().isApi()){
      let ok=false;
      try{const r=await APP.API.put('/finance',body);draft=clone(r);A().state.finance=r;APP.finCatalog=r;ok=true;}
      catch(x){if(!(x instanceof APP.API.ApiError))throw x;
        const det=Array.isArray(x.details)?x.details.map(d=>d&&(d.msg||d.message)||'').filter(Boolean).join('; '):'';
        err=(x.status===422?'Сервер отклонил каталог (422): ':x.status===403?'Только admin: ':'')+(det||x.message);render();A().toast(err,'warn');return false;}
      if(ok){APP.Fin.invalidate();await A().sync();}
    }else{A().state.finance=clone(draft);APP.finCatalog=A().state.finance;APP.Fin.invalidate();A().commit();}
    dirty=false;A().toast('Каталог сохранён');render();return true;
  },
  /* ---- Программы ЖК ---- */
  renderCx(){
    const host=$('d-cxprog');if(!host)return;const c=A().active;if(!c){host.innerHTML='';return;}
    const cat=A().state.finance||APP.finCatalog,sel=c.finance&&c.finance.programs;
    host.innerHTML=`<div class="font-bold text-slate-300 text-[11px]">Программы ЖК</div>
      <label class="flex items-center gap-2 text-[11px]"><input type="radio" name="cxp" id="cxp-all" ${sel==null?'checked':''} onchange="FinAdmin.cxMode(true)"> Все программы каталога</label>
      <label class="flex items-center gap-2 text-[11px]"><input type="radio" name="cxp" id="cxp-some" ${sel!=null?'checked':''} onchange="FinAdmin.cxMode(false)"> Только выбранные</label>
      <div id="cxp-list" class="${sel==null?'opacity-40 pointer-events-none ':''}space-y-1 pl-1">${APP.Fin.programsByBank(cat).map(g=>`<div class="text-[10px] uppercase text-slate-500 mt-1">${esc(g.bank.name)}</div>${g.programs.map(p=>`<label class="flex items-center gap-2 text-[11px]"><input type="checkbox" class="cxp-ch" value="${esc(p.id)}" ${sel&&sel.includes(p.id)?'checked':''} onchange="FinAdmin.cxSave()"> ${esc(p.name)}</label>`).join('')}`).join('')}</div>`;
  },
  cxMode(all){const c=A().active;if(all)FinAdmin.cxSet(null);else FinAdmin.cxSet(APP.Fin.programsByBank(A().state.finance||APP.finCatalog).flatMap(g=>g.programs.map(p=>p.id)));},
  cxSave(){FinAdmin.cxSet([...document.querySelectorAll('.cxp-ch:checked')].map(x=>x.value));},
  async cxSet(list){
    const c=A().active,fin=Object.assign({variants:{}},c.finance||{},{programs:list});
    if(A().isApi()){await A().run(async()=>{await APP.API.put('/complexes/'+c.id,A().cxBody({finance:fin}));await A().sync();FinAdmin.renderCx();},'Программы ЖК сохранены');return;}
    c.finance=fin;APP.Fin.invalidate();A().commit();FinAdmin.renderCx();A().toast('Программы ЖК сохранены');
  },
  tabVisible(){const b=$('t-fin');if(b)b.classList.toggle('hidden',!canEdit());}
};
window.FinAdmin=FinAdmin;
})();
