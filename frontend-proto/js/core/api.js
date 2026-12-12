/* core/api.js — клиент API контракта (/api/v1): fetch, Bearer-токен из sessionStorage, ошибки {error:{code,message,details}}.
   Работает с любым стеком (S2, S3): различия форматов деталей 422 сводятся к списку полей ApiError.fields. */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
const BASE='/api/v1', TOKEN_KEY='zhk_token', USER_KEY='zhk_user';

const MESSAGES={0:'Нет связи с сервером',400:'Некорректный запрос',401:'Требуется вход',403:'Недостаточно прав',404:'Не найдено',
  413:'Файл слишком большой',415:'Этот тип файла не поддерживается',422:'Проверьте введённые данные',429:'Слишком много запросов, попробуйте позже',
  501:'Сервер не поддерживает эту операцию'};

class ApiError extends Error{
  constructor(status,code,message,details){super(message);this.name='ApiError';this.status=status;this.code=code;this.details=details;}
  /** Поля тела запроса, не прошедшие проверку (422): pydantic {loc:[…]}, AJV {instancePath|params.missingProperty}, демо {field}. */
  get fields(){
    const out=new Set();
    (Array.isArray(this.details)?this.details:[]).forEach(d=>{
      if(!d||typeof d!=='object')return;
      if(d.field)out.add(String(d.field));
      else if(Array.isArray(d.loc)){const loc=d.loc.filter(x=>x!=='body');if(loc.length)out.add(String(loc[0]));}
      else if(d.params&&d.params.missingProperty)out.add(String(d.params.missingProperty));
      else if(typeof d.instancePath==='string'&&d.instancePath)out.add(d.instancePath.split('/').filter(Boolean)[0]);
    });
    return [...out];
  }
}

function session(){
  try{const t=sessionStorage.getItem(TOKEN_KEY),u=JSON.parse(sessionStorage.getItem(USER_KEY)||'null');return t&&u?{token:t,user:u}:null;}
  catch(e){return null;}
}
function setSession(s){
  try{if(s){sessionStorage.setItem(TOKEN_KEY,s.token);sessionStorage.setItem(USER_KEY,JSON.stringify(s.user));}
    else{sessionStorage.removeItem(TOKEN_KEY);sessionStorage.removeItem(USER_KEY);}}catch(e){}
}

const listeners={unauthorized:[]};
/** Подписка: on('unauthorized', fn) — сервер отверг токен (истёк или отозван). */
function on(ev,fn){(listeners[ev]=listeners[ev]||[]).push(fn);}

async function request(method,path,opt){
  opt=opt||{};
  const url=new URL(BASE+path,location.origin);
  Object.entries(opt.query||{}).forEach(([k,v])=>{if(v!=null&&v!=='')url.searchParams.set(k,String(v));});
  const headers={Accept:'application/json'},s=session();
  if(s&&opt.auth!==false)headers.Authorization='Bearer '+s.token;
  let body;
  if(opt.form)body=opt.form;
  else if(opt.body!==undefined){headers['Content-Type']='application/json';body=JSON.stringify(opt.body);}
  let res;
  try{res=await fetch(url,{method,headers,body,cache:'no-store',signal:opt.timeout?AbortSignal.timeout(opt.timeout):undefined});}
  catch(e){throw new ApiError(0,'network',MESSAGES[0]);}
  if(res.status===204)return null;
  const text=await res.text();let data=null;
  if(text){try{data=JSON.parse(text);}catch(e){data=null;}}
  if(!res.ok){
    const er=(data&&data.error)||{};
    const err=new ApiError(res.status,er.code||'http_'+res.status,er.message||MESSAGES[res.status]||('Ошибка сервера ('+res.status+')'),er.details);
    if(res.status===401&&headers.Authorization){setSession(null);listeners.unauthorized.forEach(fn=>fn(err));}
    throw err;
  }
  if(data===null&&text)throw new ApiError(res.status,'bad_response','Сервер вернул не JSON');
  return data;
}

const API={
  BASE,ApiError,MESSAGES,session,on,request,
  get:(p,query,opt)=>request('GET',p,Object.assign({query},opt)),
  post:(p,body,opt)=>request('POST',p,Object.assign({body},opt)),
  put:(p,body,opt)=>request('PUT',p,Object.assign({body},opt)),
  del:(p,opt)=>request('DELETE',p,opt),
  upload:(p,form)=>request('POST',p,{form}),
  /** API доступен, если GET /health отвечает 200 и {status:'ok'}. */
  async health(){
    try{const h=await request('GET','/health',{auth:false,timeout:4000});return !!h&&h.status==='ok';}catch(e){return false;}
  },
  async login(email,password){
    const r=await request('POST','/auth/login',{body:{email,password},auth:false});
    setSession({token:r.token,user:r.user});return r.user;
  },
  logout(){setSession(null);},
};
APP.API=API;
})();
