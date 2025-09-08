;(() => {
  const HexMap = window.HexMap;
  const { STATE, hexKey, screenToWorld, pixelToAxial, axialRound, ensureHex, render, clamp } = HexMap;

  // === ресурсы (ключи совпадают с моделью цен) ===
  const RESOURCES = ["труд","зерно","древесина","железо","рыба","хлеб","уголь","сталь"];
  HexMap.RESOURCES = RESOURCES;

  // шаблоны производств (на 1 ед. мощности в день)
  const INDUSTRY_TEMPLATES = {
    "лесопилка": { prod: {"древесина": +6}, cons: {"труд": 1} },
    "шахта":     { prod: {"железо": +2},    cons: {"труд": 1, "уголь": 0.2 } },
    "ферма":     { prod: {"зерно": +10},    cons: {"труд": 1} },
    "кузница":   { prod: {"сталь": +1},     cons: {"труд": 1, "железо": 1, "уголь": 0.5} },
  };
  const CONSUMER_TEMPLATES = {
    "население": { prod: {"труд": +1}, cons: {"зерно": 3.0, "древесина": 1.0, "рыба": 0.3 } }, // 100 жителей
    "мастерская":{ prod: {}, cons: {"уголь": 0.5, "железо": 0.3, "труд": 0.5} }
  };
  HexMap.INDUSTRY_TEMPLATES = INDUSTRY_TEMPLATES;
  HexMap.CONSUMER_TEMPLATES = CONSUMER_TEMPLATES;

  // загрузка базовых цен из твоей основной конфигурации (localStorage)
  function loadGlobalPriceMap(){
    try{
      const txt = localStorage.getItem("fantasy_econ_cfg");
      if (!txt) return {};
      const cfg = JSON.parse(txt);
      return cfg?.basePrice || {};
    }catch(e){ return {}; }
  }
  let GLOBAL_PRICE = loadGlobalPriceMap();
  window.addEventListener('storage', (e)=>{
    if (e.key === 'fantasy_econ_cfg'){ GLOBAL_PRICE = loadGlobalPriceMap(); render(); }
  });

  function getDailyFlows(hex){
    const flows = { prod:{}, cons:{} };
    const econ = hex.econ || (hex.econ = {pop:0, industries:{}, consumers:{}, stock:{}});
    // предприятия
    for (const name in econ.industries){
      const n = +econ.industries[name] || 0;
      const tpl = INDUSTRY_TEMPLATES[name];
      if (!tpl || n<=0) continue;
      for (const r in tpl.prod) flows.prod[r] = (flows.prod[r]||0) + tpl.prod[r]*n;
      for (const r in tpl.cons) flows.cons[r] = (flows.cons[r]||0) + tpl.cons[r]*n;
    }
    // потребители
    for (const name in econ.consumers){
      const n = +econ.consumers[name] || 0;
      const tpl = CONSUMER_TEMPLATES[name];
      if (!tpl || n<=0) continue;
      for (const r in tpl.prod) flows.prod[r] = (flows.prod[r]||0) + tpl.prod[r]*n;
      for (const r in tpl.cons) flows.cons[r] = (flows.cons[r]||0) + tpl.cons[r]*n;
    }
    return flows;
  }
  HexMap.getDailyFlows = getDailyFlows;

  function localPremium(hex, res){
    const flows = getDailyFlows(hex);
    const p = +flows.prod[res] || 0;
    const c = +flows.cons[res] || 0;
    const num = (c+1) - (p+1);
    const den = (c+1) + (p+1);
    const beta = 0.9;
    return Math.max(-0.45, Math.min(+0.80, beta*(num/den)));
  }
  function localPrice(hex, res){
    const base = +GLOBAL_PRICE[res];
    if (!Number.isFinite(base) || base<=0) return NaN;
    return base * (1 + localPremium(hex, res));
  }
  HexMap.localPrice = localPrice;

  function tickHex(hex, days=1){
    const flows = getDailyFlows(hex);
    const stock = hex.econ.stock;
    RESOURCES.forEach(r=>{
      const delta = (flows.prod[r]||0) - (flows.cons[r]||0);
      stock[r] = +(stock[r]||0) + delta*days;
      if (Math.abs(stock[r]) < 1e-9) delete stock[r];
    });
  }
  HexMap.tickHex = tickHex;

  // ---- Модалка экономики (внутри фрейма) ----
  let econModal = null;

function openEconPanel(){
  // 1) выбрать текущий гекс (если нет — взять первый из карты)
  let selKey = [...STATE.selection][0];
  if (!selKey) {
    const it = STATE.hexes.values().next();
    if (it.done) { alert('Нет гексов на карте. Добавьте гекс и выберите его.'); return; }
    const h = it.value;
    selKey = `${h.q},${h.r}`;
    STATE.selection.clear();
    STATE.selection.add(selKey);
    render();
  }

  const hex = STATE.hexes.get(selKey);
  if (!hex) { alert('Не удалось найти гекс.'); return; }

  // 2) гарантируем econ-поле
  hex.econ = hex.econ || { terrain:'равнина', pop:0, industries:{}, consumers:{}, stock:{} };
  hex.econ.terrain   ??= 'равнина';
  hex.econ.pop       ??= 0;
  hex.econ.industries??= {};
  hex.econ.consumers ??= {};
  hex.econ.stock     ??= {};

  // 3) лениво создаём панель
  if (!econModal){
    econModal = document.createElement('div');
    econModal.id = 'hexEconModal';
    Object.assign(econModal.style, {
      position:'absolute', right:'12px', top:'12px', zIndex:3,
      width:'380px', background:'#121821', border:'1px solid #2a3648',
      borderRadius:'12px', padding:'12px', color:'#e6e6e6', font:'13px system-ui',
      boxShadow:'0 8px 18px rgba(0,0,0,0.4)'
    });
    FRAME.appendChild(econModal);
  }

  // 4) вспомогательные билдеры строк
  const flows = getDailyFlows(hex);
  const rows = (RESOURCES || []).map(r=>{
    const p  = localPrice(hex, r);
    const pr = +flows.prod[r] || 0;
    const co = +flows.cons[r] || 0;
    const st = +hex.econ.stock[r] || 0;
    return `<tr>
      <td style="text-align:left;padding:6px;border-bottom:1px solid #2a3648">${r}</td>
      <td style="padding:6px;border-bottom:1px solid #2a3648">${Number.isFinite(p)?p.toFixed(3):'—'}</td>
      <td style="padding:6px;border-bottom:1px solid #2a3648">${pr}</td>
      <td style="padding:6px;border-bottom:1px solid #2a3648">${co}</td>
      <td style="padding:6px;border-bottom:1px solid #2a3648">${st}</td>
    </tr>`;
  }).join('');

  const iRows = Object.keys(INDUSTRY_TEMPLATES||{}).map(name=>{
    const val = +hex.econ.industries[name] || 0;
    return `<div class="row" style="display:grid;grid-template-columns:1fr auto;gap:6px;align-items:center">
      <span>${name}</span>
      <input type="number" min="0" step="1" value="${val}" data-kind="ind" data-name="${name}" style="width:90px">
    </div>`;
  }).join('');

  const cRows = Object.keys(CONSUMER_TEMPLATES||{}).map(name=>{
    const val = +hex.econ.consumers[name] || 0;
    return `<div class="row" style="display:grid;grid-template-columns:1fr auto;gap:6px;align-items:center">
      <span>${name}</span>
      <input type="number" min="0" step="1" value="${val}" data-kind="cons" data-name="${name}" style="width:90px">
    </div>`;
  }).join('');

  // 5) рендер панели
  econModal.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
      <b>Экономика ${hex.q},${hex.r}</b>
      <button id="btnCloseEcon" class="pill">×</button>
    </div>

    <div style="display:grid;grid-template-columns:1fr auto;gap:6px;align-items:center;margin-bottom:6px">
      <span>Местность</span>
      <input id="econTerr" type="text" value="${hex.econ.terrain||'равнина'}" style="width:140px">
      <span>Население (чел.)</span>
      <input id="econPop" type="number" min="0" step="10" value="${hex.econ.pop||0}" style="width:140px">
    </div>

    <h4 style="margin:8px 0 4px;color:#7bd389">Предприятия</h4>
    <div style="display:grid;grid-template-columns:1fr auto;gap:6px">${iRows}</div>

    <h4 style="margin:8px 0 4px;color:#7bd389">Потребители</h4>
    <small style="color:#9aa4ad">«Население» считается кратно 100 жителям (единица = 100)</small>
    <div style="display:grid;grid-template-columns:1fr auto;gap:6px;margin-top:4px">${cRows}</div>

    <div style="display:flex;gap:8px;margin:10px 0">
      <button id="btnTick1" class="pill">Тик +1 день</button>
      <button id="btnTick30" class="pill">Тик +30 дней</button>
      <button id="btnClearStock" class="pill">Очистить склад</button>
    </div>

    <div style="max-height:240px;overflow:auto;border:1px solid #2a3648;border-radius:10px">
      <table style="width:100%;border-collapse:collapse;font-size:12px">
        <thead>
          <tr>
            <th style="text-align:left;padding:6px;border-bottom:1px solid #2a3648">Ресурс</th>
            <th style="padding:6px;border-bottom:1px solid #2a3648">Лок. цена</th>
            <th style="padding:6px;border-bottom:1px solid #2a3648">+Произв.</th>
            <th style="padding:6px;border-bottom:1px solid #2a3648">–Потреб.</th>
            <th style="padding:6px;border-bottom:1px solid #2a3648">Склад</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;

  // 6) обработчики полей
  econModal.querySelector('#btnCloseEcon').onclick = ()=>{ econModal.remove(); econModal=null; };
  econModal.querySelector('#econTerr').oninput = (e)=>{ hex.econ.terrain = (e.target.value||'').trim() || 'равнина'; render(); };
  econModal.querySelector('#econPop').oninput  = (e)=>{ hex.econ.pop = Math.max(0, +e.target.value||0); };

  econModal.querySelectorAll('input[data-kind]').forEach(inp=>{
    inp.oninput = ()=>{
      const kind = inp.dataset.kind, name = inp.dataset.name;
      const val  = Math.max(0, +inp.value||0);
      if (kind === 'ind') hex.econ.industries[name] = val;
      else                hex.econ.consumers[name]  = val;
      openEconPanel(); // перерисуем модалку «в лоб» (просто переоткроем её)
      render();
    };
  });

  econModal.querySelector('#btnTick1').onclick  = ()=>{ tickHex(hex, 1);  openEconPanel(); };
  econModal.querySelector('#btnTick30').onclick = ()=>{ tickHex(hex, 30); openEconPanel(); };
  econModal.querySelector('#btnClearStock').onclick = ()=>{ hex.econ.stock = {}; openEconPanel(); };
}

//   function openEconPanel(){
//     const selKey = [...STATE.selection][0];
//     if (!selKey) return alert('Выберите гекс (клик).');
//     const hex = STATE.hexes.get(selKey);
//     if (!hex) return;

//     if (!econModal){
//       econModal = document.createElement('div');
//       Object.assign(econModal.style, {
//         position:'absolute', right:'12px', top:'12px', zIndex:3,
//         width:'380px', background:'#121821', border:'1px solid #2a3648',
//         borderRadius:'12px', padding:'12px', color:'#e6e6e6', font:'13px system-ui',
//         boxShadow:'0 8px 18px rgba(0,0,0,0.4)'
//       });
//       HexMap.FRAME.appendChild(econModal);
//     }

//     const flows = getDailyFlows(hex);
//     const rows = RESOURCES.map(r=>{
//       const p = localPrice(hex,r);
//       return `<tr>
//         <td>${r}</td>
//         <td>${Number.isFinite(p)?p.toFixed(3):'—'}</td>
//         <td>${+(flows.prod[r]||0)}</td>
//         <td>${+(flows.cons[r]||0)}</td>
//         <td>${+(hex.econ.stock[r]||0)}</td>
//       </tr>`;
//     }).join('');

//     const iRows = Object.keys(INDUSTRY_TEMPLATES).map(n=>{
//       const v = +hex.econ.industries[n]||0;
//       return `<div class="row"><span>${n}</span>
//         <input type="number" min="0" step="1" value="${v}" data-kind="ind" data-name="${n}" style="width:80px">
//       </div>`;
//     }).join('');

//     const cRows = Object.keys(CONSUMER_TEMPLATES).map(n=>{
//       const v = +hex.econ.consumers[n]||0;
//       return `<div class="row"><span>${n}</span>
//         <input type="number" min="0" step="1" value="${v}" data-kind="cons" data-name="${n}" style="width:80px">
//       </div>`;
//     }).join('');

//     econModal.innerHTML = `
//       <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
//         <b>Экономика ${hex.q},${hex.r}</b>
//         <button id="btnCloseEcon" class="pill">×</button>
//       </div>

//       <div style="display:grid;grid-template-columns:1fr auto;gap:6px;align-items:center;margin-bottom:6px">
//         <span>Местность</span>
//         <input id="econTerr" type="text" value="${hex.econ.terrain||'равнина'}" style="width:120px">
//         <span>Население (чел.)</span>
//         <input id="econPop" type="number" min="0" step="10" value="${hex.econ.pop||0}" style="width:120px">
//       </div>

//       <h4 style="margin:8px 0 4px;color:#7bd389">Предприятия</h4>
//       <div style="display:grid;grid-template-columns:1fr auto;gap:6px">${iRows}</div>

//       <h4 style="margin:8px 0 4px;color:#7bd389">Потребители</h4>
//       <small style="color:#9aa4ad">«Население» считается кратно 100 жителям (единица = 100)</small>
//       <div style="display:grid;grid-template-columns:1fr auto;gap:6px;margin-top:4px">${cRows}</div>

//       <div style="display:flex;gap:8px;margin:10px 0">
//         <button id="btnTick1" class="pill">Тик +1 день</button>
//         <button id="btnTick30" class="pill">Тик +30 дней</button>
//         <button id="btnClearStock" class="pill">Очистить склад</button>
//       </div>

//       <div style="max-height:220px;overflow:auto;border:1px solid #2a3648;border-radius:10px">
//         <table style="width:100%;border-collapse:collapse;font-size:12px">
//           <thead>
//             <tr><th style="text-align:left;padding:6px;border-bottom:1px solid #2a3648">Ресурс</th>
//                 <th style="padding:6px;border-bottom:1px solid #2a3648">Лок. цена</th>
//                 <th style="padding:6px;border-bottom:1px solid #2a3648">+Произв.</th>
//                 <th style="padding:6px;border-bottom:1px solid #2a3648">–Потреб.</th>
//                 <th style="padding:6px;border-bottom:1px solid #2a3648">Склад</th></tr>
//           </thead>
//           <tbody>${rows}</tbody>
//         </table>
//       </div>
//     `;

//     econModal.querySelector('#btnCloseEcon').onclick = ()=>{ econModal.remove(); econModal=null; };
//     econModal.querySelector('#econTerr').oninput = (e)=>{ hex.econ.terrain = (e.target.value||'').trim() || 'равнина'; render(); };
//     econModal.querySelector('#econPop').oninput  = (e)=>{ hex.econ.pop = Math.max(0, +e.target.value||0); };

//     econModal.querySelectorAll('input[data-kind]').forEach(inp=>{
//       inp.oninput = ()=>{
//         const k = inp.dataset.kind, name = inp.dataset.name;
//         const val = Math.max(0, +inp.value||0);
//         if (k==='ind') hex.econ.industries[name]=val; else hex.econ.consumers[name]=val;
//         openEconPanel(); // перерисовать модалку
//         render();
//       };
//     });

//     econModal.querySelector('#btnTick1').onclick  = ()=>{ HexMap.tickHex(hex,1);  openEconPanel(); };
//     econModal.querySelector('#btnTick30').onclick = ()=>{ HexMap.tickHex(hex,30); openEconPanel(); };
//     econModal.querySelector('#btnClearStock').onclick = ()=>{ hex.econ.stock={}; openEconPanel(); };
//   }
  HexMap.openEconPanel = openEconPanel;
  
  // кнопка в тулбаре
//   document.addEventListener('click', (e)=>{
//     if ((e.target as HTMLElement)?.id === 'btnHexEcon'){ openEconPanel(); }
//   });
 document.addEventListener('click', (e) => {
  const el = e.target;
  if (el && el.id === 'btnHexEcon') {
    openEconPanel();
  }
});
})();
