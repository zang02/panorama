/* core/constants.js — справочники: статусы, материалы, каркасы, типы паркинга и объектов района */
(function(){
'use strict';
const APP=window.APP=window.APP||{};
function put(o,p){for(const k in p){if(k==='position')o.position.copy(p[k]);else if(k==='rotation')o.rotation.copy(p[k]);else o[k]=p[k];}return o;}
const STATUS={
  free:{t:'Свободна',base:0x22c55e,em:0x14532d,txt:'text-emerald-300',bg:'bg-emerald-500/20',br:'border-emerald-500/30',css:'#22c55e'},
  reserved:{t:'Бронь',base:0xf59e0b,em:0x78350f,txt:'text-amber-300',bg:'bg-amber-500/20',br:'border-amber-500/30',css:'#f59e0b'},
  sold:{t:'Продана',base:0x64748b,em:0x1e293b,txt:'text-slate-300',bg:'bg-slate-600/30',br:'border-slate-500/40',css:'#64748b'}
};
const CATS={apartment:'Квартира',commercial:'Коммерция',parking:'Паркинг',storage:'Кладовая'};

// Материалы фасада
const MATERIALS={
  glass:{name:'Стекло и графит',core:0x3a4455,trim:0x1e2636,glass:0x9ad8f0,rough:0.4,metal:0.3},
  clinker:{name:'Клинкер и бронза',core:0x9a4a2f,trim:0x3b1d12,glass:0xdfe9ec,rough:0.82,metal:0.05},
  stone:{name:'Светлый камень',core:0xc9c1b2,trim:0x7a6f5d,glass:0xdfeaf0,rough:0.62,metal:0.06},
  brick:{name:'Красный кирпич',core:0xa9553c,trim:0x5a2d22,glass:0xe7eef0,rough:0.86,metal:0.03},
  concrete:{name:'Бетон и дерево',core:0x9a9a92,trim:0x7a5230,glass:0xcfe3ea,rough:0.7,metal:0.05},
  acp:{name:'АКП (композитные панели)',core:0x8a97a6,trim:0x2b323a,glass:0xcfe3ea,rough:0.38,metal:0.55},
  granite:{name:'Гранит',core:0x6e6a66,trim:0x2f2d2c,glass:0xdfe9ec,rough:0.28,metal:0.1},
  plaster:{name:'Декоративная штукатурка',core:0xd9cdb6,trim:0x8a7a62,glass:0xdfeaf0,rough:0.95,metal:0.0}
};
// Каркас (форма корпуса)
const FRAMES={
  tower:{name:'Башня',w:0.78,d:0.85},
  slab:{name:'Пластина',w:1.3,d:0.78},
  terraced:{name:'Террасный',w:1.08,d:0.92},
  lshape:{name:'Г-образный',w:1.2,d:0.9}
};
// Типы паркинга
const PARKING_TYPES={
  above:{name:'Надземный'},
  underground:{name:'Подземный'},
  guest:{name:'Гостевой (наземный)'}
};
// Объекты района и двора
const ENV_TYPES={
  hospital:{name:'Больница',color:0xef4444,icon:'➕',h:8,w:6,d:5},
  school:{name:'Школа',color:0x3b82f6,icon:'🏫',h:5,w:7,d:5},
  shop:{name:'Магазин / ТЦ',color:0x8b5cf6,icon:'🛍',h:4,w:7,d:6},
  house:{name:'Жилой дом рядом',color:0x94a3b8,icon:'🏢',h:11,w:4,d:4},
  clinic:{name:'Поликлиника',color:0x2a7f8e,icon:'➕',h:18,w:66,d:18},
  kindergarten:{name:'Детский сад',color:0xf4c542,icon:'🧸',h:7,w:100,d:80},
  alley:{name:'Аллея',color:0x22c55e,icon:'🌳',h:9,w:120,d:12},
  sports:{name:'Спортплощадка',color:0x4a7a52,icon:'⚽',h:4,w:30,d:18},
  stop:{name:'Остановка',color:0xf59e0b,icon:'🚌'},
  lake_park:{name:'Парк с озером',color:0x2b86ad,icon:'🏞',h:4,w:146,d:96},
  park:{name:'Сквер / парк',color:0x22c55e,icon:'🌳'},
  courtyard:{name:'Закрытый двор',color:0x16a34a,icon:'🏡'},
  guard:{name:'Охранная будка',color:0x0ea5e9,icon:'🛡'},
  playground:{name:'Детская площадка',color:0xf97316,icon:'🛝'},
  fence:{name:'Ограждение',color:0x23272d,icon:'🚧',h:1.8,w:30,d:0.4,noLabel:true},
  gate:{name:'Въезд с КПП',color:0xf2c230,icon:'🚪',h:2.2,w:14,d:0.6,noLabel:true},
  driveway:{name:'Проезд (пожарный)',color:0xb9b9b4,icon:'🚒',h:0,w:40,d:4.2,noLabel:true},
  ev_charger:{name:'Электрозарядная станция',color:0x2f9e55,icon:'⚡',h:1.6,w:7.5,d:5.3},
  amphitheater:{name:'Амфитеатр',color:0x9a6a3a,icon:'🎭',h:3.2,w:20,d:16},
  bbq:{name:'Барбекю-зона',color:0xb5503a,icon:'🍖',h:3,w:10,d:8},
  lounge:{name:'Зона отдыха',color:0x6aa86a,icon:'⛱',h:2.8,w:14,d:10},
  lane:{name:'Малая улица',color:0x8a919a,icon:'🛣',h:0.2,w:200,d:20,noLabel:true},
  promenade:{name:'Прогулочная аллея',color:0xd9cfb4,icon:'🚶',h:0.2,w:240,d:24},
  guest_parking:{name:'Гостевой паркинг',color:0x5a6270,icon:'🅿',h:0.2,w:60,d:11.3},
  installation:{name:'Инсталляция (свой CSS)',color:0xa855f7,icon:'✨',h:4,css:'css/objects/installation.css',shape:'box',w:2,d:2}
};
const GFH=3.4, FH=3.0;
Object.assign(APP,{put,STATUS,CATS,MATERIALS,FRAMES,PARKING_TYPES,ENV_TYPES,GFH,FH});
})();
