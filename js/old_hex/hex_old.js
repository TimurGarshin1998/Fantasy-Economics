// /***********************
//  * HEX MAP — прототип v3 (с компактным рендером)
//  * - pointy-top + смещение по строкам (row-offset) — плотная «соты» укладка
//  * - render() без пустых полей: канва под реальные границы сетки
//  * - зум/пан подложки, прозрачность гексов
//  * - корректный hit-test (учитываем трансляцию сцены)
//  ***********************/
// (function(){
//   /* ===== Глобальные цены для подсказок в модалке ===== */
//   const DEFAULT_BASE_PRICE = {
//     "труд": 1.0, "зерно": 0.04, "древесина": 0.01, "железо": 0.6,
//     "рыба": 0.07, "хлеб": 0.062, "оружие": 8.5, "доспех": 5.0, "золото": 250
//   };
//   function loadGlobalPriceMap(){
//     try{
//       const txt = localStorage.getItem("fantasy_econ_cfg");
//       if (!txt) return {...DEFAULT_BASE_PRICE};
//       const cfg = JSON.parse(txt);
//       if (cfg && cfg.basePrice && typeof cfg.basePrice === 'object')
//         return {...DEFAULT_BASE_PRICE, ...cfg.basePrice};
//       return {...DEFAULT_BASE_PRICE};
//     }catch(_){ return {...DEFAULT_BASE_PRICE}; }
//   }
//   let GLOBAL_PRICE = loadGlobalPriceMap();
//   let RESOURCES = Object.keys(GLOBAL_PRICE);

//   /* ===== Локальные модификаторы ===== */
//   const TERRAIN = {
//     "равнина": { mult: {} },
//     "лес":     { mult: {"древесина": {prod:+0.2}} },
//     "горы":    { mult: {"камень": {prod:+0.2}, "железо": {prod:+0.1}} },
//     "город":   { mult: {"труд": {cons:+0.1}, "зерно": {cons:+0.08}} },
//     "берег":   { mult: {"рыба": {prod:+0.15}} }
//   };

//   const HEX_PRESETS = {
//     "урожайный год":    { prod: {"зерно": +0.30}, cons: {}, premium:+0.00 },
//     "засады на путях":  { prod: {},               cons: {}, premium:+0.10 },
//     "восстановительные работы": { prod: {"древесина":+0.10,"камень":+0.10}, cons: {"труд":+0.05}, premium:+0.02 },
//     "голод":            { prod: {"зерно": -0.30}, cons: {"зерно": +0.20},   premium:+0.08 },
//     "мирное время":     { prod: {},               cons: {"оружие": -0.10},  premium:-0.02 },
//     "война":            { prod: {},               cons: {"оружие": +0.20,"зерно":+0.05}, premium:+0.06 },
//   };
//   const PRESET_NAMES = Object.keys(HEX_PRESETS);

//   /* ===== Состояние ===== */
//   const STATE = {
//     cols: 10, rows: 10, size: 34,
//     hexes: new Map(),
//     selected: null,
//     selection: new Set(),
//     groups: [],
//     bgDataUrl: null,
//     bgAlpha: 0.5,
//     // подложка (пан/зум)
//     bgZoom: 1, bgOffsetX: 0, bgOffsetY: 0,
//     // визуал гексов
//     hexAlpha: 0.65,
//     // «сценическая» трансляция для сетки (чтобы клики попадали куда нужно)
//     viewOffsetX: 0, viewOffsetY: 0,
//   };

//   const canvas = document.getElementById('hexCanvas');
//   const ctx = canvas.getContext('2d');
//   let bgImage = null;

//   /* ===== Геометрия: pointy-top row-offset ===== */
//   // вершина вверх, первый луч от +30°
//   function drawHex(x, y, size, fill, stroke, lineW = 1, alpha = 1){
//     const a = Math.PI / 3; // 60°
//     ctx.save();
//     ctx.globalAlpha = alpha;
//     ctx.beginPath();
//     for (let i=0;i<6;i++){
//       const px = x + size * Math.cos(a*i + Math.PI/6);
//       const py = y + size * Math.sin(a*i + Math.PI/6);
//       (i===0) ? ctx.moveTo(px,py) : ctx.lineTo(px,py);
//     }
//     ctx.closePath();
//     if (fill){   ctx.fillStyle = fill;   ctx.fill(); }
//     if (stroke){ ctx.lineWidth = lineW;  ctx.strokeStyle = stroke; ctx.stroke(); }
//     ctx.restore();
//   }

//   // Axial(q,r) -> pixel (без MARGIN!): плотная упаковка без щелей
//   // x = √3 * size * (q + r/2)
//   // y = 1.5 * size * r
//   function axialToPixel(q, r, size){
//     const x = Math.sqrt(3) * size * (q + r/2);
//     const y = 1.5 * size * r;
//     return [x, y];
//   }

//   /* ===== Модель экономики гекса ===== */
//   function hexKey(q,r){ return `${q},${r}`; }
//   function ensureHex(q,r){
//     const key = hexKey(q,r);
//     if (!STATE.hexes.has(key)){
//       STATE.hexes.set(key, { q,r, terrain:'равнина', pop:0, prod:{}, cons:{}, presets:new Set() });
//     }
//     return STATE.hexes.get(key);
//   }

//   function rebuildGrid(cols,rows,size){
//     STATE.cols=cols; STATE.rows=rows; STATE.size=size;
//     for (let r=0;r<rows;r++) for (let q=0;q<cols;q++) ensureHex(q,r);
//     const allowed = new Set();
//     for (let r=0;r<rows;r++) for (let q=0;q<cols;q++) allowed.add(hexKey(q,r));
//     Array.from(STATE.hexes.keys()).forEach(k=>{ if(!allowed.has(k)) STATE.hexes.delete(k); });
//     render();
//   }

//   function computeLocalPremium(hex, res){
//     const base = GLOBAL_PRICE[res];
//     if (!Number.isFinite(base)) return 0;

//     let prod = Number(hex.prod?.[res] || 0);
//     let cons = Number(hex.cons?.[res] || 0);

//     const m = TERRAIN[hex.terrain]?.mult?.[res];
//     if (m?.prod) prod *= (1 + m.prod);
//     if (m?.cons) cons *= (1 + m.cons);

//     let bonusPremium = 0;
//     (hex.presets || new Set()).forEach(name=>{
//       const p = HEX_PRESETS[name]; if(!p) return;
//       if (p.prod && p.prod[res] != null) prod *= (1 + p.prod[res]);
//       if (p.cons && p.cons[res] != null) cons *= (1 + p.cons[res]);
//       if (p.premium) bonusPremium += p.premium;
//     });

//     if (prod<=0 && cons<=0) return Math.max(-0.45, Math.min(+0.80, bonusPremium));

//     const beta=0.9;
//     const num=(cons+1)-(prod+1), den=(cons+1)+(prod+1);
//     let prem = beta*(num/den) + bonusPremium;
//     return Math.max(-0.45, Math.min(+0.80, prem));
//   }
//   function computeLocalPrice(hex,res){
//     const g = Number(GLOBAL_PRICE[res] || 0);
//     const prem = computeLocalPremium(hex,res);
//     return g * (1 + prem);
//   }

//   /* ===== Подложка: рисование с панорамированием и зумом ===== */
//   function drawBackground(){
//     if (!bgImage) return;
//     const w = canvas.width, h = canvas.height;
//     const iw = bgImage.naturalWidth||bgImage.width, ih = bgImage.naturalHeight||bgImage.height;

//     ctx.save();
//     ctx.globalAlpha = STATE.bgAlpha;

//     // центр канвы + пользовательское смещение
//     ctx.translate(w/2 + STATE.bgOffsetX, h/2 + STATE.bgOffsetY);
//     ctx.scale(STATE.bgZoom, STATE.bgZoom);

//     // вписать по меньшей стороне (при зуме=1)
//     const k = Math.min(w/iw, h/ih);
//     const dw = iw*k, dh = ih*k;
//     ctx.drawImage(bgImage, -dw/2, -dh/2, dw, dh);

//     ctx.restore();
//   }

//   /* ====== ВАЖНО: новый render() без пустых полей ====== */
//   function render(){
//     const { size } = STATE;

//     // 1) считаем реальные границы по центрам гексов (+радиус)
//     let minX =  Infinity, minY =  Infinity;
//     let maxX = -Infinity, maxY = -Infinity;
//     STATE.hexes.forEach(h=>{
//       const [cx, cy] = axialToPixel(h.q, h.r, size);
//       minX = Math.min(minX, cx - size);
//       maxX = Math.max(maxX, cx + size);
//       minY = Math.min(minY, cy - size);
//       maxY = Math.max(maxY, cy + size);
//     });
//     if (!isFinite(minX)) { minX=minY=0; maxX=maxY=1; }

//     const PAD = 28;
//     const cw = Math.max(800, Math.ceil(maxX - minX + PAD*2));
//     const ch = Math.max(520, Math.ceil(maxY - minY + PAD*2));
//     canvas.width  = cw;
//     canvas.height = ch;

//     // 2) рисуем фон и подложку
//     ctx.fillStyle = '#0e141c';
//     ctx.fillRect(0,0,cw,ch);
//     drawBackground();

//     // 3) сдвиг «мира» так, чтобы minX/minY попали в паддинги
//     STATE.viewOffsetX = PAD - minX;
//     STATE.viewOffsetY = PAD - minY;

//     ctx.save();
//     ctx.translate(STATE.viewOffsetX, STATE.viewOffsetY);

//     // 4) сетка
//     STATE.hexes.forEach(h=>{
//       const [x, y] = axialToPixel(h.q, h.r, size);
//       const fill = ({
//         'лес':'#0f2a1f','горы':'#2b2b33','город':'#2a1f2c','берег':'#122431'
//       }[h.terrain]) || '#161f2a';

//       drawHex(x, y, size, fill, '#2a3648', 1, STATE.hexAlpha);

//       const sel = (STATE.selected && STATE.selected.q===h.q && STATE.selected.r===h.r);
//       const inMulti = STATE.selection.has(hexKey(h.q,h.r));
//       if (sel || inMulti) drawHex(x,y,size, null, sel?'#7bd389':'#78c1ff', 2, 1);

//       ctx.fillStyle='#c9d3dc'; ctx.font='12px system-ui'; ctx.textAlign='center';
//       ctx.fillText(`${h.q},${h.r}`, x, y+4);
//     });

//     ctx.restore();

//     updateSelCount();
//     renderGroupsSelect();
//   }

//   /* ===== Преобразование координат для кликов (экран → мир) ===== */
//   function screenToWorld(mx, my){
//     return [ mx - STATE.viewOffsetX, my - STATE.viewOffsetY ];
//   }

//   /* ===== Клики по гексам ===== */
//   canvas.addEventListener('click', (e)=>{
//     const rect = canvas.getBoundingClientRect();
//     const mx = e.clientX - rect.left, my = e.clientY - rect.top;
//     const [wx, wy] = screenToWorld(mx, my);
//     const {size} = STATE;

//     let best=null, bestD=Infinity;
//     STATE.hexes.forEach(h=>{
//       const [x,y]=axialToPixel(h.q,h.r,size);
//       const d2=(x-wx)*(x-wx)+(y-wy)*(y-wy);
//       if(d2<bestD){bestD=d2; best=h;}
//     });
//     if(!best || Math.sqrt(bestD)>size*1.1) return;

//     if (e.shiftKey){
//       const k=hexKey(best.q,best.r);
//       if (STATE.selection.has(k)) STATE.selection.delete(k);
//       else STATE.selection.add(k);
//       render(); return;
//     }
//     STATE.selected=best; openHexModal();
//   });

//   /* ===== Зум/пан подложки (Space + ЛКМ) ===== */
//   let panning=false, panLastX=0, panLastY=0;
//   canvas.addEventListener('wheel',(e)=>{
//     e.preventDefault();
//     const factor = e.deltaY<0 ? 1.1 : 0.9;
//     const rect = canvas.getBoundingClientRect();
//     const mx = e.clientX - rect.left, my = e.clientY - rect.top;

//     // зум вокруг курсора (для подложки)
//     const beforeX = (mx - canvas.width/2 - STATE.bgOffsetX) / STATE.bgZoom;
//     const beforeY = (my - canvas.height/2 - STATE.bgOffsetY) / STATE.bgZoom;

//     STATE.bgZoom = Math.max(0.25, Math.min(3, STATE.bgZoom*factor));

//     const afterX = beforeX * STATE.bgZoom;
//     const afterY = beforeY * STATE.bgZoom;
//     STATE.bgOffsetX += (afterX - (mx - canvas.width/2 - STATE.bgOffsetX));
//     STATE.bgOffsetY += (afterY - (my - canvas.height/2 - STATE.bgOffsetY));

//     const z = document.getElementById('bgZoom'); if (z) z.value = STATE.bgZoom;
//     render();
//   }, {passive:false});

//   canvas.addEventListener('mousedown',(e)=>{
//     if (!e.shiftKey && e.button===0 && e.getModifierState(' ')){ // Space + ЛКМ
//       panning=true; panLastX=e.clientX; panLastY=e.clientY;
//       e.preventDefault();
//     }
//   });
//   window.addEventListener('mousemove',(e)=>{
//     if(!panning) return;
//     const dx=e.clientX-panLastX, dy=e.clientY-panLastY;
//     panLastX=e.clientX; panLastY=e.clientY;
//     STATE.bgOffsetX += dx; STATE.bgOffsetY += dy;
//     render();
//   });
//   window.addEventListener('mouseup',()=>{ panning=false; });

//   /* ===== Модалка гекса ===== */
//   const M = {
//     modal: document.getElementById('hexModal'),
//     back:  document.getElementById('hexBackdrop'),
//     id:    document.getElementById('hexId'),
//     terr:  document.getElementById('hexTerrain'),
//     pop:   document.getElementById('hexPop'),
//     presetBar: document.getElementById('hexPresetsBar'),
//     resSel: document.getElementById('flowRes'),
//     qty:    document.getElementById('flowQty'),
//     tblBody: document.querySelector('#flowsTbl tbody'),
//     btnClose: document.getElementById('btnCloseHex'),
//     btnProd:  document.getElementById('btnAddProd'),
//     btnCons:  document.getElementById('btnAddCons'),
//     btnClear: document.getElementById('btnClearFlows'),
//   };
//   function openHexModal(){ fillHexModal(); M.back.style.display='block'; M.modal.style.display='block'; }
//   function closeHexModal(){ M.modal.style.display='none'; M.back.style.display='none'; }
//   M.btnClose.onclick = closeHexModal; M.back.onclick = closeHexModal;

//   function fillResourceSelect(){
//     M.resSel.innerHTML='';
//     RESOURCES.forEach(r=>{
//       const o=document.createElement('option');
//       o.value=r; o.textContent=r; M.resSel.appendChild(o);
//     });
//   }
//   function drawPresetPills(hex){
//     M.presetBar.innerHTML='';
//     PRESET_NAMES.forEach(name=>{
//       const pill=document.createElement('span');
//       pill.className='pill preset'+(hex.presets.has(name)?' active':'');
//       pill.textContent=name;
//       pill.onclick=()=>{ hex.presets.has(name)?hex.presets.delete(name):hex.presets.add(name); fillHexModal(); };
//       M.presetBar.appendChild(pill);
//     });
//   }
//   function fillFlowsTable(hex){
//     const all=new Set([...Object.keys(hex.prod||{}),...Object.keys(hex.cons||{}),...RESOURCES]);
//     M.tblBody.innerHTML='';
//     Array.from(all).forEach(r=>{
//       const p=+hex.prod?.[r]||0, c=+hex.cons?.[r]||0;
//       const prem=computeLocalPremium(hex,r), loc=computeLocalPrice(hex,r);
//       const tr=document.createElement('tr');
//       tr.innerHTML=`
//         <td>${r}</td>
//         <td><input type="number" step="0.1" value="${p}" style="width:90px" data-r="${r}" data-k="prod"></td>
//         <td><input type="number" step="0.1" value="${c}" style="width:90px" data-r="${r}" data-k="cons"></td>
//         <td>${Number.isFinite(prem)?(prem>=0?'+':'')+prem.toFixed(3):'—'}</td>
//         <td>${Number.isFinite(loc)?loc.toFixed(3):'—'}</td>`;
//       M.tblBody.appendChild(tr);
//     });
//     M.tblBody.querySelectorAll('input[type=number]').forEach(inp=>{
//       inp.oninput=()=>{
//         const r=inp.dataset.r, k=inp.dataset.k, v=+inp.value||0;
//         hex[k][r]=v; fillHexModal();
//       };
//     });
//   }
//   function fillHexModal(){
//     const h=STATE.selected; if(!h) return;
//     M.id.textContent=`${h.q},${h.r}`; M.terr.value=h.terrain; M.pop.value=h.pop;
//     drawPresetPills(h); fillResourceSelect(); fillFlowsTable(h);
//   }
//   M.terr.onchange=()=>{ if(STATE.selected){ STATE.selected.terrain=M.terr.value; render(); fillHexModal(); } };
//   M.pop.oninput =()=>{ if(STATE.selected){ STATE.selected.pop=+M.pop.value||0; } };
//   M.btnProd.onclick =()=>{ const h=STATE.selected; if(!h) return; const r=M.resSel.value, q=+M.qty.value||0; h.prod[r]=(h.prod[r]||0)+q; fillHexModal(); };
//   M.btnCons.onclick =()=>{ const h=STATE.selected; if(!h) return; const r=M.resSel.value, q=+M.qty.value||0; h.cons[r]=(h.cons[r]||0)+q; fillHexModal(); };
//   M.btnClear.onclick=()=>{ const h=STATE.selected; if(!h) return; h.prod={}; h.cons={}; fillHexModal(); };

//   /* ===== Добавление/удаление гексов вручную ===== */
//   document.getElementById('btnAddHex').onclick = ()=>{
//     const q=+document.getElementById('addQ').value, r=+document.getElementById('addR').value;
//     if(!Number.isFinite(q)||!Number.isFinite(r)) return alert('Укажи q,r');
//     ensureHex(q,r); render();
//   };
//   document.getElementById('btnDelHex').onclick = ()=>{
//     const h=STATE.selected; if(!h) return alert('Не выбран гекс');
//     STATE.hexes.delete(hexKey(h.q,h.r));
//     STATE.selected=null; render(); closeHexModal();
//   };

//   /* ===== Группы/мультивыбор ===== */
//   function updateSelCount(){
//     const el=document.getElementById('selCount');
//     if (el) el.textContent = STATE.selection.size?`(${STATE.selection.size})`:'';
//   }
//   function renderGroupsSelect(){
//     const sel=document.getElementById('grpSelect'); if(!sel) return;
//     const cur=sel.value; sel.innerHTML='';
//     STATE.groups.forEach((g,idx)=>{
//       const o=document.createElement('option'); o.value=idx; o.textContent=g.name; sel.appendChild(o);
//     });
//     sel.value=cur;
//   }
//   document.getElementById('btnClearSel').onclick=()=>{ STATE.selection.clear(); updateSelCount(); render(); };
//   document.getElementById('btnSaveGroup').onclick=()=>{
//     const name=(document.getElementById('grpName').value||'').trim(); if(!name) return alert('Введите имя группы');
//     if(!STATE.selection.size) return alert('Выделите гексы (Shift+клик)');
//     const members=Array.from(STATE.selection).map(k=>{ const [q,r]=k.split(',').map(Number); return {q,r}; });
//     STATE.groups.push({name,members}); STATE.selection.clear(); render(); alert('Группа сохранена');
//   };
//   document.getElementById('btnLoadGroup').onclick=()=>{
//     const idx=+document.getElementById('grpSelect').value; if(!Number.isFinite(idx)||!STATE.groups[idx]) return;
//     STATE.selection.clear(); STATE.groups[idx].members.forEach(m=>STATE.selection.add(hexKey(m.q,m.r))); render();
//   };
//   document.getElementById('btnApplyPresetToSel').onclick=()=>{
//     if(!STATE.selection.size) return alert('Нет выделения');
//     const name=prompt('Название пресета:\n'+Object.keys(HEX_PRESETS).join(', '));
//     if(!name||!HEX_PRESETS[name]) return alert('Такого пресета нет');
//     STATE.selection.forEach(k=>{ const h=STATE.hexes.get(k); if(h){ h.presets.add(name); }});
//     render(); if(STATE.selected) fillHexModal();
//   };

//   /* ===== Управление сеткой ===== */
//   document.getElementById('btnRebuild').onclick=()=>{
//     const cols=Math.max(2,Math.min(80,(+document.getElementById('gridCols').value||12)));
//     const rows=Math.max(2,Math.min(80,(+document.getElementById('gridRows').value||8)));
//     const size=Math.max(16,Math.min(120,(+document.getElementById('hexSize').value||34)));
//     rebuildGrid(cols,rows,size);
//   };

//   /* ===== Сохранение/загрузка карты ===== */
//   const MAP_KEY='fantasy_hex_map_v3';
//   function getMapSnapshot(){
//     const hexes=Array.from(STATE.hexes.values()).map(h=>({
//       q:h.q,r:h.r,terrain:h.terrain,pop:h.pop,prod:h.prod,cons:h.cons,presets:[...(h.presets||[])]
//     }));
//     return {
//       cols:STATE.cols,rows:STATE.rows,size:STATE.size,
//       hexes,groups:STATE.groups,
//       bgDataUrl:STATE.bgDataUrl,bgAlpha:STATE.bgAlpha,
//       bgZoom:STATE.bgZoom,bgOffsetX:STATE.bgOffsetX,bgOffsetY:STATE.bgOffsetY,
//       hexAlpha:STATE.hexAlpha
//     };
//   }
//   function setMapSnapshot(obj){
//     if(!obj||!Array.isArray(obj.hexes)) return;
//     STATE.cols=+obj.cols||12; STATE.rows=+obj.rows||8; STATE.size=+obj.size||34;
//     STATE.groups=Array.isArray(obj.groups)?obj.groups.slice():[];
//     STATE.bgDataUrl=obj.bgDataUrl||null; STATE.bgAlpha=Number(obj.bgAlpha??0.5);
//     STATE.bgZoom=Number(obj.bgZoom??1); STATE.bgOffsetX=Number(obj.bgOffsetX??0); STATE.bgOffsetY=Number(obj.bgOffsetY??0);
//     STATE.hexAlpha=Number(obj.hexAlpha??0.65);

//     if(STATE.bgDataUrl){ bgImage=new Image(); bgImage.src=STATE.bgDataUrl; bgImage.onload=()=>render(); } else bgImage=null;
//     const a=document.getElementById('bgAlpha'); if(a) a.value=STATE.bgAlpha;
//     const z=document.getElementById('bgZoom');  if(z) z.value=STATE.bgZoom;
//     const ha=document.getElementById('hexAlpha'); if(ha) ha.value=STATE.hexAlpha;

//     STATE.hexes.clear();
//     obj.hexes.forEach(h=>{
//       STATE.hexes.set(hexKey(h.q,h.r), {
//         q:+h.q,r:+h.r,terrain:h.terrain||'равнина',pop:+h.pop||0,
//         prod:{...h.prod},cons:{...h.cons},presets:new Set(h.presets||[])
//       });
//     });
//     STATE.selected=null; STATE.selection.clear();

//     document.getElementById('gridCols').value=STATE.cols;
//     document.getElementById('gridRows').value=STATE.rows;
//     document.getElementById('hexSize').value=STATE.size;

//     render();
//   }
//   function saveLocal(){ try{ localStorage.setItem(MAP_KEY, JSON.stringify(getMapSnapshot())); alert('Карта сохранена локально.'); }catch(e){ alert('Не удалось сохранить: '+e.message); } }
//   function loadLocal(){ try{ const t=localStorage.getItem(MAP_KEY); if(t) setMapSnapshot(JSON.parse(t)); }catch(_){ } }
//   function exportJson(){
//     const a=document.createElement('a');
//     a.href='data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(getMapSnapshot(),null,2));
//     a.download='fantasy_hex_map.json'; document.body.appendChild(a); a.click(); document.body.removeChild(a);
//   }
//   function importJson(file){
//     const r=new FileReader();
//     r.onload=()=>{ try{ setMapSnapshot(JSON.parse(r.result)); }catch(e){ alert('Неверный JSON: '+e.message); } };
//     r.readAsText(file,'utf-8');
//   }
//   document.getElementById('btnSaveMap').onclick=saveLocal;
//   document.getElementById('btnExportMap').onclick=exportJson;
//   document.getElementById('btnImportMap').onclick=()=>document.getElementById('fileMap').click();
//   document.getElementById('fileMap').addEventListener('change',(e)=>{
//     const f=e.target.files?.[0]; if(!f) return; importJson(f); e.target.value='';
//   });

//   /* ===== Подложка: загрузка/прозрачность/зум/сброс ===== */
//   document.getElementById('btnLoadBg').onclick=()=>document.getElementById('fileBg').click();
//   document.getElementById('fileBg').addEventListener('change',(e)=>{
//     const f=e.target.files?.[0]; if(!f) return;
//     const r=new FileReader();
//     r.onload=()=>{ STATE.bgDataUrl=r.result; bgImage=new Image(); bgImage.src=STATE.bgDataUrl; bgImage.onload=()=>render(); };
//     r.readAsDataURL(f); e.target.value='';
//   });
//   document.getElementById('bgAlpha').addEventListener('input',(e)=>{ STATE.bgAlpha=Number(e.target.value||0.5); render(); });
//   document.getElementById('bgZoom').addEventListener('input',(e)=>{ STATE.bgZoom=Number(e.target.value||1); render(); });
//   document.getElementById('btnResetBgView').addEventListener('click',()=>{
//     STATE.bgZoom=1; STATE.bgOffsetX=0; STATE.bgOffsetY=0;
//     const z=document.getElementById('bgZoom'); if(z) z.value=1; render();
//   });
//   document.getElementById('btnClearBg').onclick=()=>{ STATE.bgDataUrl=null; bgImage=null; render(); };

//   // Прозрачность гексов
//   document.getElementById('hexAlpha').addEventListener('input',(e)=>{ STATE.hexAlpha=Number(e.target.value||0.65); render(); });

//   /* ===== Обновление цен из основного инструмента ===== */
//   window.addEventListener('storage',(e)=>{
//     if(e.key==='fantasy_econ_cfg'){
//       GLOBAL_PRICE=loadGlobalPriceMap();
//       RESOURCES=Object.keys(GLOBAL_PRICE);
//       render();
//     }
//   });

//   /* ===== init ===== */
//   document.getElementById('btnRebuild').click();
//   loadLocal();
//   if(STATE.hexes.size===0){ rebuildGrid(STATE.cols,STATE.rows,STATE.size); }
// })();

