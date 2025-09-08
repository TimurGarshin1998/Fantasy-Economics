/***********************
 * HEX MAP — clean build
 * pointy-top axial grid (row-offset), без ступенчатых сдвигов
 * Фрейм + тулбар внутри фрейма
 * Режимы: select | pan | zoom | add | delete
 * Зум вокруг курсора, панорамирование, добавление только в пустую ячейку
 ***********************/
(function () {
  // ---------- State ----------
  const STATE = {
    size: 40,                               // радиус гекса (px)
    view: { scale: 1, offX: 0, offY: 0 },   // мир → экран
    hexes: new Map(),                       // "q,r" -> {q,r}
    selection: new Set(),                   // выбранные ключи
    mode: 'select',                         // активный инструмент
    hexAlpha: 0.85
  };

  // ---------- Frame + Toolbar + Canvas ----------
  function toolBtn(id, label) {
    return `<button id="tool-${id}" class="pill" style="padding:6px 10px;cursor:pointer">${label}</button>`;
  }

  function createFrame() {
    const wrap = document.createElement('div');
    wrap.id = 'hexFrame';
    Object.assign(wrap.style, {
      position: 'relative',
      margin: '12px auto',
      width: 'min(1600px, 95vw)',
      height: 'min(950px, 80vh)',
      background: '#0e141c',
      border: '1px solid #2a3648',
      borderRadius: '12px',
      overflow: 'hidden'
    });

    const bar = document.createElement('div');
    bar.id = 'hexTools';
    Object.assign(bar.style, {
      position: 'absolute', left: '12px', top: '12px', zIndex: 2,
      background: '#121821', border: '1px solid #2a3648', borderRadius: '12px',
      padding: '10px', color: '#e6e6e6', font: '13px system-ui',
      boxShadow: '0 6px 14px rgba(0,0,0,0.35)'
    });
    bar.innerHTML = `
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <strong>Инструменты:</strong>
        ${toolBtn('select','Выделение')}
        ${toolBtn('pan','Перемещение')}
        ${toolBtn('zoom','Зум')}
        ${toolBtn('add','Добавить')}
        ${toolBtn('delete','Удалить')}
        <button id="btnHexEcon" class="pill" style="margin-left:6px">Экономика</button>
        
        <span id="hexStatus" style="margin-left:8px;color:#9aa4ad"></span>
      </div>
      <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <button id="btnDeleteSelected" class="pill">Удалить выбранные</button>
        <label style="display:flex;gap:6px;align-items:center">
          Размер гекса
          <input id="hexSizeSlider" type="range" min="20" max="90" step="1" value="${STATE.size}">
        </label>
        <label style="display:flex;gap:6px;align-items:center">
          Прозрачность
          <input id="hexAlphaSlider" type="range" min="0.2" max="1" step="0.01" value="${STATE.hexAlpha}">
        </label>
      </div>
      <div style="margin-top:4px;color:#9aa4ad">
        Колесо мыши — зум вокруг курсора. В режиме «Зум» можно тянуть мышью вверх/вниз.
      </div>
    `;

    const canvas = document.createElement('canvas');
    canvas.id = 'hexCanvas';
    Object.assign(canvas.style, {
      position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block'
    });

    wrap.appendChild(canvas);
    wrap.appendChild(bar);
    document.body.appendChild(wrap);
    return { wrap, bar, canvas };
  }

  const { wrap: FRAME, bar: UI, canvas } = createFrame();
  const ctx = canvas.getContext('2d');
// простая модалка для редактирования экономики гекса
let econModal = null;
function openEconPanel(){
  const selKey = [...STATE.selection][0];
  if (!selKey) return alert('Выбери гекс (клик).');
  const hex = STATE.hexes.get(selKey);
  if (!hex) return;

  if (!econModal){
    econModal = document.createElement('div');
    econModal.id = 'hexEconModal';
    Object.assign(econModal.style, {
      position:'absolute', right:'12px', top:'12px', zIndex:3,
      width:'360px', background:'#121821', border:'1px solid #2a3648',
      borderRadius:'12px', padding:'12px', color:'#e6e6e6', font:'13px system-ui',
      boxShadow:'0 8px 18px rgba(0,0,0,0.4)'
    });
    FRAME.appendChild(econModal);
  }

  function renderModal(){
    const flows = getDailyFlows(hex);
    const priceRows = RESOURCES.map(r=>{
      const p = localPrice(hex, r);
      return `<tr><td>${r}</td><td>${Number.isFinite(p)?p.toFixed(3):'—'}</td><td>${+(flows.prod[r]||0)}</td><td>${+(flows.cons[r]||0)}</td><td>${+(hex.econ.stock[r]||0)}</td></tr>`;
    }).join('');

    const indRows = Object.keys(INDUSTRY_TEMPLATES).map(n=>{
      const v = +hex.econ.industries[n]||0;
      return `<div class="row"><span>${n}</span><input type="number" min="0" step="1" value="${v}" data-kind="ind" data-name="${n}" style="width:80px"></div>`;
    }).join('');
    const consRows = Object.keys(CONSUMER_TEMPLATES).map(n=>{
      const v = +hex.econ.consumers[n]||0;
      return `<div class="row"><span>${n}</span><input type="number" min="0" step="1" value="${v}" data-kind="cons" data-name="${n}" style="width:80px"></div>`;
    }).join('');

    econModal.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
        <b>Экономика гекса ${hex.q},${hex.r}</b>
        <button id="btnCloseEcon" class="pill">×</button>
      </div>
      <div style="display:grid;grid-template-columns:1fr auto;gap:6px;align-items:center;margin-bottom:6px">
        <span>Население (чел.)</span>
        <input id="econPop" type="number" min="0" step="10" value="${hex.econ.pop||0}" style="width:120px">
      </div>

      <h4 style="margin:8px 0 4px;color:#7bd389">Предприятия</h4>
      <div style="display:grid;grid-template-columns:1fr auto;gap:6px">${indRows}</div>

      <h4 style="margin:8px 0 4px;color:#7bd389">Потребители</h4>
      <small style="color:#9aa4ad">«Население» считается кратно 100 жителям (единица = 100)</small>
      <div style="display:grid;grid-template-columns:1fr auto;gap:6px;margin-top:4px">${consRows}</div>

      <div style="display:flex;gap:8px;margin:10px 0">
        <button id="btnTick1" class="pill">Тик +1 день</button>
        <button id="btnTick30" class="pill">Тик +30 дней</button>
        <button id="btnClearStock" class="pill">Очистить склад</button>
      </div>

      <div style="max-height:220px;overflow:auto;border:1px solid #2a3648;border-radius:10px">
        <table style="width:100%;border-collapse:collapse;font-size:12px">
          <thead>
            <tr><th style="text-align:left;padding:6px;border-bottom:1px solid #2a3648">Ресурс</th>
                <th style="padding:6px;border-bottom:1px solid #2a3648">Лок. цена</th>
                <th style="padding:6px;border-bottom:1px solid #2a3648">+Произв.</th>
                <th style="padding:6px;border-bottom:1px solid #2a3648">–Потреб.</th>
                <th style="padding:6px;border-bottom:1px solid #2a3648">Склад</th></tr>
          </thead>
          <tbody>${priceRows}</tbody>
        </table>
      </div>
    `;

    econModal.querySelector('#btnCloseEcon').onclick = ()=>{ econModal.remove(); econModal=null; };
    econModal.querySelector('#econPop').oninput = (e)=>{ hex.econ.pop = Math.max(0, +e.target.value||0); };
    econModal.querySelectorAll('input[data-kind]').forEach(inp=>{
      inp.oninput = ()=>{
        const k = inp.dataset.kind, name = inp.dataset.name;
        const val = Math.max(0, +inp.value||0);
        if (k==='ind') hex.econ.industries[name]=val;
        else hex.econ.consumers[name]=val;
        renderModal();
        render(); // обновим подписи на карте, если нужно
      };
    });
    econModal.querySelector('#btnTick1').onclick  = ()=>{ tickHex(hex,1);  renderModal(); };
    econModal.querySelector('#btnTick30').onclick = ()=>{ tickHex(hex,30); renderModal(); };
    econModal.querySelector('#btnClearStock').onclick = ()=>{ hex.econ.stock={}; renderModal(); };
  }
  renderModal();
}

  // ---------- DPI-aware sizing ----------
  function fitCanvas() {
    const W = FRAME.clientWidth;
    const H = FRAME.clientHeight;
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.scale(dpr, dpr);
  }
  fitCanvas();
  window.addEventListener('resize', () => { fitCanvas(); render(); });

  // старт: центрируем вид относительно CSS-размера фрейма
  STATE.view.offX = FRAME.clientWidth / 2;
  STATE.view.offY = FRAME.clientHeight / 2;

  // ---------- Geometry ----------
  function axialToPixel(q, r, size) {
    const x = Math.sqrt(3) * size * (q + r / 2);
    const y = 1.5 * size * r;
    return [x, y];
  }
  function pixelToAxial(x, y, size) {
    const q = (Math.sqrt(3) / 3 * x - 1 / 3 * y) / size;
    const r = (2 / 3 * y) / size;
    return { q, r };
  }
  function axialRound(q, r) {
    let x = q, z = r, y = -x - z;
    let rx = Math.round(x), ry = Math.round(y), rz = Math.round(z);
    const xd = Math.abs(rx - x), yd = Math.abs(ry - y), zd = Math.abs(rz - z);
    if (xd > yd && xd > zd) rx = -ry - rz;
    else if (yd > zd) ry = -rx - rz;
    else rz = -rx - ry;
    return { q: rx, r: rz };
  }
  const hexKey = (q, r) => `${q},${r}`;

  // ---------- Render ----------
  function drawHex(x, y, size, fill, stroke, lineW = 1, alpha = 1) {
    const a = Math.PI / 3;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const px = x + size * Math.cos(a * i + Math.PI / 6);
      const py = y + size * Math.sin(a * i + Math.PI / 6);
      (i === 0) ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    }
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.lineWidth = lineW; ctx.strokeStyle = stroke; ctx.stroke(); }
    ctx.restore();
  }

//   function render() {
//     const { scale, offX, offY } = STATE.view;
//     const { size, hexAlpha } = STATE;

//     ctx.fillStyle = '#0e141c';
//     ctx.fillRect(0, 0, canvas.width, canvas.height);

//     ctx.save();
//     ctx.translate(offX, offY);
//     ctx.scale(scale, scale);

//     STATE.hexes.forEach(h => {
//       const [x, y] = axialToPixel(h.q, h.r, size);
//       const k = hexKey(h.q, h.r);
//       const selected = STATE.selection.has(k);
//       const fill = selected ? '#23354b' : '#1a2532';
//       drawHex(x, y, size, fill, '#2a3648', 1, hexAlpha);
//       if (selected) drawHex(x, y, size, null, '#7bd389', 2, 1);

//       ctx.fillStyle = '#c8d2db';
//       ctx.font = '12px system-ui';
//       ctx.textAlign = 'center';
//       ctx.fillText(k, x, y + 4);
//     });

    
    
//     ctx.restore();
//     updateToolbarStatus();
//   }
function render() {
  const { scale, offX, offY } = STATE.view;
  const { size, hexAlpha }   = STATE;

  // фон
  ctx.fillStyle = '#0e141c';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(offX, offY);
  ctx.scale(scale, scale);

  // вспомогательные цвета по террену (если у гекса есть econ.terrain)
  const terrFill = (t) => ({
    'лес'      : '#0f2a1f',
    'горы'     : '#2b2b33',
    'степь'    : '#1d2a1a',
    'побережье': '#122431',
    'город'    : '#2a1f2c',
    'равнина'  : '#161f2a'
  }[t] || '#161f2a');

  // какие ресурсы выводить кратко под координатой
  const SHOW_HINT = ['зерно', 'древесина'];

  STATE.hexes.forEach(h => {
    const [x, y] = axialToPixel(h.q, h.r, size);
    const k = hexKey(h.q, h.r);
    const selected = STATE.selection.has(k);

    // базовая заливка: от террейна, а если выбран — мягкая подсветка
    const baseFill = h.econ && h.econ.terrain ? terrFill(h.econ.terrain) : '#161f2a';
    const fill     = selected ? '#23354b' : baseFill;

    drawHex(x, y, size, fill, '#2a3648', 1, hexAlpha);
    if (selected) drawHex(x, y, size, null, '#7bd389', 2, 1);

    // подпись координаты
    ctx.fillStyle = '#c8d2db';
    ctx.font = '12px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(k, x, y + 4);

    // мини-экономика (если есть econ)
    if (h.econ) {
      const lines = [];
      SHOW_HINT.forEach(r => {
        const prod = +h.econ.productions?.[r]  || 0;
        const cons = +h.econ.consumptions?.[r] || 0;
        const d    = prod - cons;

        // локальная цена, если есть функция; иначе пусто
        let lp = '';
        if (typeof localPrice === 'function') {
          const p = localPrice(h, r);
          if (Number.isFinite(p)) lp = ` (${p.toFixed(2)})`;
        }

        lines.push(`${r[0]}:${d >= 0 ? '+' : ''}${d.toFixed(1)}${lp}`);
      });

      if (lines.length) {
        ctx.fillStyle = '#9aa4ad';
        ctx.font = '11px system-ui';
        ctx.fillText(lines.join('  '), x, y + size - 10);
      }
    }
  });

  ctx.restore();
  updateToolbarStatus();
}

// Хук на глобальные базовые цены из localStorage (как в твоём hex v3)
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

// суммарные дневные потоки для гекса по шаблонам
function getDailyFlows(hex){
  const flows = { prod:{}, cons:{} };
  const econ = hex.econ;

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
  // население напрямую (добавочно к шаблону «население» если хочешь): по желанию можно убрать
  return flows;
}

// локальная премия: чем больше (производство − потребление), тем ниже цена, и наоборот
function localPremium(hex, res){
  const flows = getDailyFlows(hex);
  const p = +flows.prod[res] || 0;
  const c = +flows.cons[res] || 0;
  const num = (c+1) - (p+1);
  const den = (c+1) + (p+1);
  // мягкая чувствительность
  const beta = 0.9;
  const prem = beta * (num/den);
  return Math.max(-0.45, Math.min(+0.80, prem)); // -45%..+80%
}

function localPrice(hex, res){
  const base = +GLOBAL_PRICE[res];
  if (!Number.isFinite(base) || base<=0) return NaN;
  return base * (1 + localPremium(hex, res));
}

// суточный «тик»: конвертирует потоки в движение по складам
function tickHex(hex, days=1){
  const flows = getDailyFlows(hex);
  const stock = hex.econ.stock;
  RESOURCES.forEach(r=>{
    const delta = (flows.prod[r]||0) - (flows.cons[r]||0);
    stock[r] = +(stock[r]||0) + delta*days;
    if (Math.abs(stock[r]) < 1e-9) delete stock[r];
  });
}

  // ---------- Map ops ----------
  //function ensureHex(q, r) { STATE.hexes.set(hexKey(q, r), { q, r }); }
  function ensureHex(q, r) {
  const key = `${q},${r}`;
  if (!STATE.hexes.has(key)) {
    STATE.hexes.set(key, {
      q, r,
      econ: {
        pop: 0,                    // население (чел.)
        industries: {},            // {"лесопилка": кол-во, ...}
        consumers: {},             // {"население": кратные 100 жителям, ...}
        stock: {}                  // склад: {"зерно": число, ...}
      }
    });
  }
  return STATE.hexes.get(key);
}


  function hasHex(q, r) { return STATE.hexes.has(hexKey(q, r)); }
  function deleteSelected() { [...STATE.selection].forEach(k => STATE.hexes.delete(k)); STATE.selection.clear(); render(); }

  // ---------- Coords helpers ----------
  function getCanvasPoint(e) {
    const rect = canvas.getBoundingClientRect();
    return { sx: e.clientX - rect.left, sy: e.clientY - rect.top };
  }
  function screenToWorld(sx, sy) {
    const { scale, offX, offY } = STATE.view;
    return { x: (sx - offX) / scale, y: (sy - offY) / scale };
  }

  // ---------- Picking / Add / Delete ----------
  function pickHexAtCanvasPoint(sx, sy) {
    const w = screenToWorld(sx, sy);
    const ax = pixelToAxial(w.x, w.y, STATE.size);
    const rnd = axialRound(ax.q, ax.r);
    return hasHex(rnd.q, rnd.r) ? { q: rnd.q, r: rnd.r } : null;
  }
  function addHexAtCanvasPoint(sx, sy) {
    const w = screenToWorld(sx, sy);
    const ax = pixelToAxial(w.x, w.y, STATE.size);
    const rnd = axialRound(ax.q, ax.r);
    if (!hasHex(rnd.q, rnd.r)) {
      ensureHex(rnd.q, rnd.r);
      STATE.selection.clear();
      STATE.selection.add(hexKey(rnd.q, rnd.r));
      render();
    }
  }
  function deleteHexAtCanvasPoint(sx, sy) {
    const hit = pickHexAtCanvasPoint(sx, sy);
    if (hit) {
      const k = hexKey(hit.q, hit.r);
      STATE.hexes.delete(k);
      STATE.selection.delete(k);
      render();
    }
  }

  // ---------- Mouse input (single set of handlers) ----------
  // wheel — zoom about cursor (canvas coords)
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = (e.deltaY < 0) ? 1.1 : 0.9;
    const { sx, sy } = getCanvasPoint(e);

    const { scale, offX, offY } = STATE.view;
    const wx = (sx - offX) / scale;
    const wy = (sy - offY) / scale;

    const newScale = clamp(scale * factor, 0.25, 6);
    STATE.view.scale = newScale;

    STATE.view.offX = sx - wx * newScale;
    STATE.view.offY = sy - wy * newScale;

    render();
  }, { passive: false });

  // drag for pan / zoom-drag
  let dragging = false, dragStartX = 0, dragStartY = 0, startOffX = 0, startOffY = 0, startScale = 1;
  canvas.addEventListener('mousedown', (e) => {
    if (STATE.mode === 'pan') {
      dragging = true;
      dragStartX = e.clientX; dragStartY = e.clientY;
      startOffX = STATE.view.offX; startOffY = STATE.view.offY;
      e.preventDefault();
    } else if (STATE.mode === 'zoom') {
      dragging = true;
      dragStartY = e.clientY;
      startScale = STATE.view.scale;
      e.preventDefault();
    }
  });
  window.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    if (STATE.mode === 'pan') {
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;
      STATE.view.offX = startOffX + dx;
      STATE.view.offY = startOffY + dy;
      render();
    } else if (STATE.mode === 'zoom') {
      const dy = e.clientY - dragStartY;
      const factor = Math.pow(1.0015, -dy);
      STATE.view.scale = clamp(startScale * factor, 0.25, 6);
      render();
    }
  });
  window.addEventListener('mouseup', () => { dragging = false; });

  // click — single handler
  canvas.addEventListener('click', (e) => {
    const { sx, sy } = getCanvasPoint(e);
    if (STATE.mode === 'add')       return addHexAtCanvasPoint(sx, sy);
    if (STATE.mode === 'delete')    return deleteHexAtCanvasPoint(sx, sy);
    if (STATE.mode === 'select') {
      const hit = pickHexAtCanvasPoint(sx, sy);
      if (!hit) return;
      const k = hexKey(hit.q, hit.r);
      if (e.shiftKey) (STATE.selection.has(k) ? STATE.selection.delete(k) : STATE.selection.add(k));
      else { STATE.selection.clear(); STATE.selection.add(k); }
      render();
    }
  });

  // ---------- Toolbar wiring ----------
  function highlightMode() {
    (UI.querySelectorAll('.pill') || []).forEach(b => b.classList.remove('active'));
    const btn = UI.querySelector(`#tool-${STATE.mode}`);
    if (btn) btn.classList.add('active');
  }
  function updateToolbarStatus() {
    const st = UI.querySelector('#hexStatus');
    if (st) st.textContent = `режим: ${STATE.mode} | выделено: ${STATE.selection.size} | масштаб: ${STATE.view.scale.toFixed(2)}`;
  }
  ['select', 'pan', 'zoom', 'add', 'delete'].forEach(m => {
    UI.querySelector(`#tool-${m}`).onclick = () => { STATE.mode = m; highlightMode(); };
  });
  UI.querySelector('#btnDeleteSelected').onclick = deleteSelected;
  UI.querySelector('#hexSizeSlider').oninput = (e) => { STATE.size = +e.target.value || STATE.size; render(); };
  UI.querySelector('#hexAlphaSlider').oninput = (e) => { STATE.hexAlpha = +e.target.value || STATE.hexAlpha; render(); };
  highlightMode(); updateToolbarStatus();

  // ---------- Utils ----------
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  // ---------- Seed (hex ring around 0,0) ----------
  function seed(radius = 4) {
    for (let q = -radius; q <= radius; q++) {
      const r1 = Math.max(-radius, -q - radius);
      const r2 = Math.min(radius, -q + radius);
      for (let r = r1; r <= r2; r++) ensureHex(q, r);
    }
  }
// === Глобальные ресурсы (ключи должны совпадать с именами из основной модели) ===
const RESOURCES = ["труд","зерно","древесина","железо","рыба","хлеб","уголь","сталь"];

// простые шаблоны производств: в день на 1 единицу мощности
// знак плюс = производит, минус = потребляет (в пересчёте на ресурс «труд» тоже)
const INDUSTRY_TEMPLATES = {
  "лесопилка": { prod: {"древесина": +6}, cons: {"труд": 1} },
  "шахта":     { prod: {"железо": +2},    cons: {"труд": 1, "уголь": 0.2 } },
  "ферма":     { prod: {"зерно": +10},    cons: {"труд": 1} },
  "кузница":   { prod: {"сталь": +1},     cons: {"труд": 1, "железо": 1, "уголь": 0.5} },
};

// шаблоны потребителей/поставщиков (население в пересчёте «на 100 жителей»)
const CONSUMER_TEMPLATES = {
  "население": { // 100 жителей в день
    prod: {"труд": +1},                         // условная «ед. труда» в сутки
    cons: {"зерно": 3.0, "древесина": 1.0, "рыба": 0.3 } // еда/топливо
  },
  "мастерская": {
    prod: {}, cons: {"уголь": 0.5, "железо": 0.3, "труд": 0.5}
  }
};

  // ---------- Init ----------
  seed(4);
  render();
})();
