/************************
 * HEX MAP — economy
 * - ресурсы, шаблоны, цены
 * - модалка «Экономика»
 * - TERRAIN в выпадающем списке
 ************************/
(function(){
  const HEX   = window.HEX || {};
  const STATE = HEX.STATE;

  const RESOURCES = ["труд","зерно","древесина","железо","рыба","хлеб","уголь","сталь"];
  const INDUSTRY_TEMPLATES = {
    "лесопилка": { prod: {"древесина": +6}, cons: {"труд": 1} },
    "шахта":     { prod: {"железо": +2},    cons: {"труд": 1, "уголь": 0.2 } },
    "ферма":     { prod: {"зерно": +10},    cons: {"труд": 1} },
    "кузница":   { prod: {"сталь": +1},     cons: {"труд": 1, "железо": 1, "уголь": 0.5} },
  };
  const CONSUMER_TEMPLATES = {
    "население": { prod: {"труд": +1}, cons: {"зерно": 3.0, "древесина": 1.0, "рыба": 0.3 } },
    "мастерская":{ prod: {}, cons: {"уголь": 0.5, "железо": 0.3, "труд": 0.5} }
  };
  HEX.RESOURCES = RESOURCES;
  HEX.INDUSTRY_TEMPLATES = INDUSTRY_TEMPLATES;
  HEX.CONSUMER_TEMPLATES = CONSUMER_TEMPLATES;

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
    if (e.key === 'fantasy_econ_cfg'){ GLOBAL_PRICE = loadGlobalPriceMap(); HEX.render?.(); }
  });

  function getDailyFlows(hex){
    const flows = { prod:{}, cons:{} };
    const econ = hex.econ || {};
    for (const name in (econ.industries||{})){
      const n = +econ.industries[name] || 0;
      const tpl = INDUSTRY_TEMPLATES[name];
      if (!tpl || n<=0) continue;
      for (const r in tpl.prod) flows.prod[r] = (flows.prod[r]||0) + tpl.prod[r]*n;
      for (const r in tpl.cons) flows.cons[r] = (flows.cons[r]||0) + tpl.cons[r]*n;
    }
    for (const name in (econ.consumers||{})){
      const n = +econ.consumers[name] || 0;
      const tpl = CONSUMER_TEMPLATES[name];
      if (!tpl || n<=0) continue;
      for (const r in tpl.prod) flows.prod[r] = (flows.prod[r]||0) + tpl.prod[r]*n;
      for (const r in tpl.cons) flows.cons[r] = (flows.cons[r]||0) + tpl.cons[r]*n;
    }
    return flows;
  }
  function localPremium(hex, res){
    const flows = getDailyFlows(hex);
    const p = +flows.prod[res] || 0;
    const c = +flows.cons[res] || 0;
    const num = (c+1) - (p+1);
    const den = (c+1) + (p+1);
    const beta = 0.9;
    const prem = beta * (num/den);
    return Math.max(-0.45, Math.min(+0.80, prem));
  }
  function localPrice(hex, res){
    const base = +GLOBAL_PRICE[res];
    if (!Number.isFinite(base) || base<=0) return NaN;
    return base * (1 + localPremium(hex, res));
  }
  function tickHex(hex, days=1){
    const flows = getDailyFlows(hex);
    const stock = (hex.econ.stock ||= {});
    RESOURCES.forEach(r=>{
      const delta = (flows.prod[r]||0) - (flows.cons[r]||0);
      stock[r] = +(stock[r]||0) + delta*days;
      if (Math.abs(stock[r]) < 1e-9) delete stock[r];
    });
  }
  HEX.getDailyFlows = getDailyFlows;
  HEX.localPrice    = localPrice;
  HEX.tickHex       = tickHex;

  const TERRAIN_OPTIONS = ["город","горы","равнина","лес","река","вода"];

  let econModal = null;
  function openEconPanel(){
    let selKey = [...STATE.selection][0];
    if (!selKey){
      const it = STATE.hexes.values().next();
      if (!it.done){
        const h = it.value; selKey = `${h.q},${h.r}`;
        STATE.selection.clear(); STATE.selection.add(selKey);
        HEX.render?.();
      }
    }
    if (!selKey){ alert('Нет гексов на карте. Добавьте гекс и выберите его.'); return; }

    const hex = STATE.hexes.get(selKey);
    if (!hex){ alert('Не удалось найти гекс.'); return; }

    hex.econ ||= { terrain:'равнина', pop:0, industries:{}, consumers:{}, stock:{} };

    if (!econModal){
      econModal = document.createElement('div');
      econModal.id = 'hexEconModal';
      HEX.FRAME.appendChild(econModal);
    }

    renderModal();

    function renderModal(){
      const flows = getDailyFlows(hex);

      const rows = RESOURCES.map(r=>{
        const p  = localPrice(hex, r);
        const pr = +flows.prod[r] || 0;
        const co = +flows.cons[r] || 0;
        const st = +hex.econ.stock[r] || 0;
        return `<tr>
          <td>${r}</td>
          <td>${Number.isFinite(p)?p.toFixed(3):'—'}</td>
          <td>${pr}</td>
          <td>${co}</td>
          <td>${st}</td>
        </tr>`;
      }).join('');

      const iRows = Object.keys(INDUSTRY_TEMPLATES).map(name=>{
        const val = +hex.econ.industries[name] || 0;
        return `<div class="row" style="display:grid;grid-template-columns:1fr auto;gap:6px;align-items:center">
          <span>${name}</span>
          <input type="number" min="0" step="1" value="${val}" data-kind="ind" data-name="${name}" style="width:90px">
        </div>`;
      }).join('');

      const cRows = Object.keys(CONSUMER_TEMPLATES).map(name=>{
        const val = +hex.econ.consumers[name] || 0;
        return `<div class="row" style="display:grid;grid-template-columns:1fr auto;gap:6px;align-items:center">
          <span>${name}</span>
          <input type="number" min="0" step="1" value="${val}" data-kind="cons" data-name="${name}" style="width:90px">
        </div>`;
      }).join('');

      const terrOptions = TERRAIN_OPTIONS.map(t=>{
        const sel = (t.toLowerCase() === String(hex.econ.terrain||'').toLowerCase()) ? 'selected' : '';
        return `<option value="${t}" ${sel}>${t}</option>`;
      }).join('');

      econModal.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
          <b>Экономика ${hex.q},${hex.r}</b>
          <button id="btnCloseEcon" class="pill">×</button>
        </div>

        <div style="display:grid;grid-template-columns:1fr auto;gap:6px;align-items:center;margin-bottom:6px">
          <span>Местность</span>
          <select id="econTerr" style="width:140px">${terrOptions}</select>
          <span>Население (чел.)</span>
          <input id="econPop" type="number" min="0" step="10" value="${hex.econ.pop||0}" style="width:140px">
        </div>

        <h4 style="margin:8px 0 4px;color:#7bd389">Предприятия</h4>
        <div style="display:grid;grid-template-columns:1fr auto;gap:6px">${iRows}</div>

        <h4 style="margin:8px 0 4px;color:#7bd389">Потребители</h4>
        <small class="small-hint">«Население» считается кратно 100 жителям (единица = 100)</small>
        <div style="display:grid;grid-template-columns:1fr auto;gap:6px;margin-top:4px">${cRows}</div>

        <div style="display:flex;gap:8px;margin:10px 0">
          <button id="btnTick1" class="pill">Тик +1 день</button>
          <button id="btnTick30" class="pill">Тик +30 дней</button>
          <button id="btnClearStock" class="pill">Очистить склад</button>
        </div>

        <div style="max-height:240px;overflow:auto;border:1px solid #2a3648;border-radius:10px">
          <table>
            <thead>
              <tr>
                <th style="text-align:left">Ресурс</th>
                <th>Лок. цена</th>
                <th>+Произв.</th>
                <th>–Потреб.</th>
                <th>Склад</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      `;

      econModal.querySelector('#btnCloseEcon').onclick = ()=>{ econModal.remove(); econModal=null; };
      econModal.querySelector('#econTerr').onchange = (e)=>{ hex.econ.terrain = e.target.value; HEX.render?.(); };
      econModal.querySelector('#econPop').oninput  = (e)=>{ hex.econ.pop = Math.max(0, +e.target.value||0); };

      econModal.querySelectorAll('input[data-kind]').forEach(inp=>{
        inp.oninput = ()=>{
          const kind = inp.dataset.kind, name = inp.dataset.name;
          const val  = Math.max(0, +inp.value||0);
          if (kind === 'ind') hex.econ.industries[name] = val;
          else                hex.econ.consumers[name]  = val;
          renderModal(); HEX.render?.();
        };
      });

      econModal.querySelector('#btnTick1').onclick  = ()=>{ tickHex(hex,1);  renderModal(); };
      econModal.querySelector('#btnTick30').onclick = ()=>{ tickHex(hex,30); renderModal(); };
      econModal.querySelector('#btnClearStock').onclick = ()=>{ hex.econ.stock = {}; renderModal(); };
    }
  }
  HEX.openEconPanel = openEconPanel;
})();
