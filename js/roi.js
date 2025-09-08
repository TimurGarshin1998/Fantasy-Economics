/***********************
 * ROI: Окупаемость построек
 ***********************/
window.ROI = window.ROI || {
  list: [],        // [{id,name, capex, upkeep, labor, outputs:[{itemId,qty}], inputs:[{itemId,qty}], history:[{date, revenue, cost, profit}]}]
  nextId: 1
};

// ——— helpers ———
function roiFindItemById(id){
  return (Array.isArray(window.items) ? items : []).find(x => +x.id === +id) || null;
}
function roiSafe(x, d=0){ x = Number(x); return Number.isFinite(x) ? x : d; }

// Возьмём «цену для отображения» так же, как в таблице товаров.
// Если getItemDisplayPrice отсутствует — считаем вручную: состав×magic → пол → премия.
function roiGetDisplayPriceForItemId(id, priceMap){
  const it = roiFindItemById(id);
  if (!it) return NaN;

  if (typeof window.getItemDisplayPrice === 'function'){
    return window.getItemDisplayPrice(it, priceMap);
  }
  // fallback — локально
  const base = (typeof window.computeItemCurrentPrice === 'function')
    ? window.computeItemCurrentPrice(it, priceMap)
    : NaN;
  const floored = (typeof window.applyTypeFloor === 'function') ? window.applyTypeFloor(it, base) : base;
  let prem = 0;
  if (typeof window.computeMarketPremium === 'function'){
    try { prem = computeMarketPremium(it.id) || 0; } catch(e){}
  }
  return roiSafe(floored, 0) * (1 + roiSafe(prem, 0));
}

// Собрать строку вида "3×Пиломатериалы, 200×Верёвка"
function roiFlowsToText(arr){
  if (!Array.isArray(arr) || !arr.length) return '—';
  return arr.map(x=>{
    const it = roiFindItemById(x.itemId);
    return `${roiSafe(x.qty)}×${it ? it.name : ('#'+x.itemId)}`;
  }).join(', ');
}

// Подстановка «труд» по ресурсу
function roiGetLaborPrice(priceMap){
  return roiSafe(priceMap?.['труд'] ?? window.basePrice?.['труд'] ?? 1, 1);
}

// Расчёт месячной экономики постройки
function roiComputeMonthly(build, priceMap){
  const revenue = roiSafe(build.outputs?.reduce((s,row)=>{
    const p = roiGetDisplayPriceForItemId(row.itemId, priceMap);
    return s + roiSafe(row.qty,0) * roiSafe(p,0);
  }, 0), 0);

  // Затраты: входы по ценам + труд/мес (через ресурс "труд") + обслуживание в золоте
  const costInputs = roiSafe(build.inputs?.reduce((s,row)=>{
    const p = roiGetDisplayPriceForItemId(row.itemId, priceMap);
    return s + roiSafe(row.qty,0) * roiSafe(p,0);
  }, 0), 0);

  const laborCost = roiSafe(build.labor,0) * roiGetLaborPrice(priceMap);
  const upkeep    = roiSafe(build.upkeep, 0);

  const cost = costInputs + laborCost + upkeep;
  const profit = revenue - cost;

  return { revenue, cost, profit, laborCost, costInputs, upkeep };
}

// Оценка окупаемости (мес)
function roiPaybackMonths(build, monthlyProfit){
  const capex = roiSafe(build.capex, 0);
  const pm = roiSafe(monthlyProfit, 0);
  if (pm <= 0) return Infinity;
  return capex / pm;
}

// ——— CRUD ———
function roiAddBuilding(){
  const name   = (document.getElementById('roiName').value || '').trim();
  const capex  = roiSafe(document.getElementById('roiCapex').value, 0);
  const upkeep = roiSafe(document.getElementById('roiUpkeep').value, 0);
  const labor  = roiSafe(document.getElementById('roiLabor').value, 0);
  if (!name) return alert('Введите название постройки');
  const id = ROI.nextId++;
  ROI.list.push({ id, name, capex, upkeep, labor, outputs: [], inputs: [], history: [] });
  // сброс формы
  document.getElementById('roiName').value='';
  document.getElementById('roiCapex').value='';
  document.getElementById('roiUpkeep').value='0';
  document.getElementById('roiLabor').value='0';
  roiPopulateTargets();
  renderROI(window.lastPriceMap || {});
}
function roiRemoveBuilding(id){
  ROI.list = ROI.list.filter(b => b.id !== id);
  roiPopulateTargets();
  renderROI(window.lastPriceMap || {});
}

// ——— Привязка потоков ———
function roiPopulateItemSelects(){
  const fill = (selId)=>{
    const sel = document.getElementById(selId);
    if (!sel) return;
    sel.innerHTML = '';
    (window.items || []).forEach(it=>{
      const opt = document.createElement('option');
      opt.value = it.id;
      opt.textContent = `[${it.id}] ${it.name}`;
      sel.appendChild(opt);
    });
  };
  fill('roiOutItem');
  fill('roiInItem');
}
function roiPopulateTargets(){
  const sel = document.getElementById('roiTarget');
  if (!sel) return;
  sel.innerHTML='';
  ROI.list.forEach(b=>{
    const opt = document.createElement('option');
    opt.value = b.id;
    opt.textContent = `[${b.id}] ${b.name}`;
    sel.appendChild(opt);
  });
}

function roiGetTarget(){
  const sel = document.getElementById('roiTarget');
  const id = Number(sel?.value);
  return ROI.list.find(b => b.id === id) || null;
}
function roiAddOutput(){
  const b = roiGetTarget(); if (!b) return alert('Выберите постройку в селекте «Для: постройка».');
  const itemId = Number(document.getElementById('roiOutItem').value);
  const qty    = roiSafe(document.getElementById('roiOutQty').value, 0);
  if (!itemId || qty <= 0) return alert('Укажи товар и количество для выхода.');
  b.outputs = b.outputs || [];
  const ex = b.outputs.find(x => x.itemId === itemId);
  if (ex) ex.qty += qty; else b.outputs.push({ itemId, qty });
  renderROI(window.lastPriceMap || {});
}
function roiAddInput(){
  const b = roiGetTarget(); if (!b) return alert('Выберите постройку в селекте «Для: постройка».');
  const itemId = Number(document.getElementById('roiInItem').value);
  const qty    = roiSafe(document.getElementById('roiInQty').value, 0);
  if (!itemId || qty <= 0) return alert('Укажи товар и количество для входа.');
  b.inputs = b.inputs || [];
  const ex = b.inputs.find(x => x.itemId === itemId);
  if (ex) ex.qty += qty; else b.inputs.push({ itemId, qty });
  renderROI(window.lastPriceMap || {});
}

// ——— История (лог месяцев) ———
function roiTickMonth(){
  const priceMap = window.lastPriceMap || {};
  ROI.list.forEach(b=>{
    const m = roiComputeMonthly(b, priceMap);
    b.history = b.history || [];
    b.history.push({
      date: new Date().toISOString().slice(0,10),
      revenue: m.revenue, cost: m.cost, profit: m.profit
    });
  });
  const box = document.getElementById('roiLog');
  if (box) {
    const p = document.createElement('div');
    p.textContent = new Date().toLocaleString() + ': Зафиксирован месяц по текущим ценам.';
    box.prepend(p);
  }
}
function roiResetHistory(){
  if (!confirm('Сбросить историю прибыли для всех построек?')) return;
  ROI.list.forEach(b => b.history = []);
  const box = document.getElementById('roiLog');
  if (box) box.textContent = '';
}

// ——— Рендер ———
function renderROI(priceMap){
  const tb = document.querySelector('#roiTbl tbody');
  if (!tb) return;
  tb.innerHTML = '';
  (ROI.list || []).forEach(b=>{
    const m = roiComputeMonthly(b, priceMap);
    const pb = roiPaybackMonths(b, m.profit);
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${b.id}</td>
      <td>${b.name}</td>
      <td>${roiSafe(b.capex).toFixed(3)}</td>
      <td>${roiFlowsToText(b.outputs)}</td>
      <td>${roiFlowsToText(b.inputs)}</td>
      <td>${m.revenue.toFixed(3)}</td>
      <td>${m.cost.toFixed(3)}</td>
      <td style="color:${m.profit>=0?'#7bd389':'#ff9b9b'}">${m.profit.toFixed(3)}</td>
      <td>${(pb===Infinity)?'∞':pb.toFixed(1)}</td>
      <td><span class="del" title="Удалить" onclick="roiRemoveBuilding(${b.id})">×</span></td>
    `;
    tb.appendChild(tr);
  });

  // селекты товаров/построек
  roiPopulateItemSelects();
  roiPopulateTargets();
}

// ——— интеграция с общей моделью ———
// вызываем из recalc() после пересчёта цен:
window.renderROI = renderROI;
