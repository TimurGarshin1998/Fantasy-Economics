/************************
 * HEX MAP — core (toolbar вне фрейма; dblclick = Экономика)
 ************************/
(function(){
  const HEX   = window.HEX || {};
  const STATE = HEX.STATE || {
    size: 40,
    view: { scale: 1, offX: 0, offY: 0 },
    hexes: new Map(),
    selection: new Set(),
    groups: [],            // <<< NEW: группы
    mode: 'select',
    hexAlpha: 0.85
  };
  HEX.STATE = STATE; window.HEX = HEX;

  const FRAME  = document.getElementById('hexFrame');
  const UI     = document.getElementById('hexTools');
  const canvas = document.getElementById('hexCanvas');
  const ctx    = canvas.getContext('2d');
  HEX.FRAME = FRAME; HEX.UI = UI; HEX.canvas = canvas; HEX.ctx = ctx;

  function fitCanvas(){
    const W = FRAME.clientWidth, H = FRAME.clientHeight;
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    canvas.width  = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    canvas.style.width  = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(1,0,0,1,0,0);
    ctx.scale(dpr, dpr);
  }
  fitCanvas();
  window.addEventListener('resize', ()=>{ fitCanvas(); render(); });

  STATE.view.offX = FRAME.clientWidth  / 2;
  STATE.view.offY = FRAME.clientHeight / 2;

  function axialToPixel(q, r, size){
    const x = Math.sqrt(3) * size * (q + r/2);
    const y = 1.5 * size * r;
    return [x, y];
  }
  function pixelToAxial(x, y, size){
    const q = (Math.sqrt(3)/3 * x - 1/3 * y) / size;
    const r = (2/3 * y) / size;
    return { q, r };
  }
  function axialRound(q, r){
    let x=q, z=r, y=-x-z;
    let rx=Math.round(x), ry=Math.round(y), rz=Math.round(z);
    const xd=Math.abs(rx-x), yd=Math.abs(ry-y), zd=Math.abs(rz-z);
    if (xd>yd && xd>zd) rx=-ry-rz;
    else if (yd>zd)     ry=-rx-rz;
    else                rz=-rx-ry;
    return { q: rx, r: rz };
  }
  const hexKey = (q,r)=>`${q},${r}`;
  HEX.axialToPixel = axialToPixel;

  function ensureHex(q,r){
    const key = hexKey(q,r);
    if (!STATE.hexes.has(key)){
      STATE.hexes.set(key, { q, r, econ:{
        terrain:'равнина', pop:0, industries:{}, consumers:{}, stock:{}
      }});
    }
    return STATE.hexes.get(key);
  }
  function hasHex(q,r){ return STATE.hexes.has(hexKey(q,r)); }
  function deleteSelected(){
    [...STATE.selection].forEach(k => STATE.hexes.delete(k));
    STATE.selection.clear();
    render();
  }

  function drawHex(x, y, size, fill, stroke, lineW=1, alpha=1){
    const a = Math.PI/3;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    for(let i=0;i<6;i++){
      const px = x + size * Math.cos(a*i + Math.PI/6);
      const py = y + size * Math.sin(a*i + Math.PI/6);
      (i===0) ? ctx.moveTo(px,py) : ctx.lineTo(px,py);
    }
    ctx.closePath();
    if (fill)   { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.lineWidth = lineW; ctx.strokeStyle = stroke; ctx.stroke(); }
    ctx.restore();
  }
  HEX.drawHex = drawHex;

  function render(){
    const { scale, offX, offY } = STATE.view;
    const { size, hexAlpha } = STATE;

    ctx.fillStyle = '#0e141c';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    if (typeof HEX.drawBackground === 'function') HEX.drawBackground(ctx, canvas);

    ctx.save();
    ctx.translate(offX, offY);
    ctx.scale(scale, scale);

    const terrFill = (t)=>({
      'лес':'#0f2a1f','горы':'#2b2b33','степь':'#1d2a1a','побережье':'#122431',
      'река':'#0f1f2a','вода':'#0b1a26','город':'#2a1f2c','равнина':'#161f2a'
    }[t] || '#161f2a');

    if (typeof HEX.beforeHexes === 'function') HEX.beforeHexes(ctx);

    STATE.hexes.forEach(h=>{
      const [x, y] = axialToPixel(h.q, h.r, size);
      const key = hexKey(h.q,h.r);
      const selected = STATE.selection.has(key);
      const baseFill = terrFill(h?.econ?.terrain || 'равнина');
      const fill = selected ? '#23354b' : baseFill;

      drawHex(x, y, size, fill, '#2a3648', 1, hexAlpha);
      if (selected) drawHex(x, y, size, null, '#7bd389', 2, 1);

      ctx.fillStyle = '#c8d2db';
      ctx.font = '12px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(key, x, y + 4);
    });

    if (typeof HEX.afterHexes === 'function') HEX.afterHexes(ctx);

    ctx.restore();
    updateToolbarStatus();
  }
  HEX.render = render;

  function getCanvasPoint(e){
    const rect = canvas.getBoundingClientRect();
    return { sx: e.clientX - rect.left, sy: e.clientY - rect.top };
  }
  function screenToWorld(sx, sy){
    const { scale, offX, offY } = STATE.view;
    return { x: (sx - offX) / scale, y: (sy - offY) / scale };
  }
  HEX.screenToWorld = screenToWorld;

  function pickHexAtCanvasPoint(sx, sy){
    const w = screenToWorld(sx, sy);
    const ax = pixelToAxial(w.x, w.y, STATE.size);
    const rnd = axialRound(ax.q, ax.r);
    return hasHex(rnd.q, rnd.r) ? { q:rnd.q, r:rnd.r } : null;
  }
  function addHexAtCanvasPoint(sx, sy){
    const w = screenToWorld(sx, sy);
    const ax = pixelToAxial(w.x, w.y, STATE.size);
    const rnd = axialRound(ax.q, ax.r);
    if (!hasHex(rnd.q, rnd.r)){
      ensureHex(rnd.q, rnd.r);
      STATE.selection.clear();
      STATE.selection.add(hexKey(rnd.q,rnd.r));
      render();
    }
  }
  function deleteHexAtCanvasPoint(sx, sy){
    const hit = pickHexAtCanvasPoint(sx, sy);
    if (hit){
      const k = hexKey(hit.q, hit.r);
      STATE.hexes.delete(k);
      STATE.selection.delete(k);
      render();
    }
  }

  canvas.addEventListener('wheel', (e)=>{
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
  }, {passive:false});

  let dragging=false, dragStartX=0, dragStartY=0, startOffX=0, startOffY=0, startScale=1;
  canvas.addEventListener('mousedown', (e)=>{
    if (STATE.mode === 'pan'){
      dragging=true;
      dragStartX=e.clientX; dragStartY=e.clientY;
      startOffX=STATE.view.offX; startOffY=STATE.view.offY;
      e.preventDefault();
    } else if (STATE.mode === 'zoom'){
      dragging=true;
      dragStartY=e.clientY; startScale=STATE.view.scale;
      e.preventDefault();
    }
  });
  window.addEventListener('mousemove', (e)=>{
    if (!dragging) return;
    if (STATE.mode === 'pan'){
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;
      STATE.view.offX = startOffX + dx;
      STATE.view.offY = startOffY + dy;
      render();
    } else if (STATE.mode === 'zoom'){
      const dy = e.clientY - dragStartY;
      const factor = Math.pow(1.0015, -dy);
      STATE.view.scale = clamp(startScale * factor, 0.25, 6);
      render();
    }
  });
  window.addEventListener('mouseup', ()=>{ dragging=false; });

  canvas.addEventListener('click', (e)=>{
    const { sx, sy } = getCanvasPoint(e);
    if (STATE.mode === 'add')    return addHexAtCanvasPoint(sx, sy);
    if (STATE.mode === 'delete') return deleteHexAtCanvasPoint(sx, sy);
    if (STATE.mode === 'select'){
      const hit = pickHexAtCanvasPoint(sx, sy);
      if (!hit) return;
      const k = `${hit.q},${hit.r}`;
      if (e.shiftKey) (STATE.selection.has(k) ? STATE.selection.delete(k) : STATE.selection.add(k));
      else { STATE.selection.clear(); STATE.selection.add(k); }
      render();
    }
  });

  // двойной клик — экономическая карточка
  canvas.addEventListener('dblclick', (e)=>{
    const { sx, sy } = getCanvasPoint(e);
    const hit = pickHexAtCanvasPoint(sx, sy);
    if (!hit) return;
    const k = `${hit.q},${hit.r}`;
    STATE.selection.clear(); STATE.selection.add(k);
    render();
    if (window.HEX.openEconPanel) window.HEX.openEconPanel();
  });

  function toolBtn(id,label){ return `<button id="tool-${id}" class="pill" style="padding:6px 10px;cursor:pointer">${label}</button>`; }
  UI.innerHTML = `
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
      <strong>Инструменты:</strong>
      ${toolBtn('select','Выделение')}
      ${toolBtn('pan','Перемещение')}
      ${toolBtn('zoom','Зум')}
      ${toolBtn('add','Добавить')}
      ${toolBtn('delete','Удалить')}
      <span id="hexStatus" style="margin-left:8px;color:#9aa4ad"></span>
    </div>
    <div id="hexToolsRow2" style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">
      <button id="btnDeleteSelected" class="pill">Удалить выбранные</button>
      <label style="display:flex;gap:6px;align-items:center">
        Размер гекса
        <input id="hexSizeSlider" type="range" min="20" max="90" step="1" value="${STATE.size}">
      </label>
      <label style="display:flex;gap:6px;align-items:center">
        Прозрачность
        <input id="hexAlphaSlider" type="range" min="0.2" max="1" step="0.01" value="${STATE.hexAlpha}">
      </label>
      <!-- сюда расширения добавят свои контролы -->
    </div>
    <div class="small-hint" style="margin-top:4px">Двойной щелчок по гексу — открыть «Экономику».</div>
  `;
  function highlightMode(){
    (UI.querySelectorAll('.pill')||[]).forEach(b=>b.classList.remove('active'));
    const btn = UI.querySelector(`#tool-${STATE.mode}`); if (btn) btn.classList.add('active');
  }
  function updateToolbarStatus(){
    const st = UI.querySelector('#hexStatus');
    if (st) st.textContent = `режим: ${STATE.mode} | выделено: ${STATE.selection.size} | масштаб: ${STATE.view.scale.toFixed(2)}`;
  }
  ['select','pan','zoom','add','delete'].forEach(m=>{
    UI.querySelector(`#tool-${m}`).onclick = ()=>{ STATE.mode=m; highlightMode(); };
  });
  UI.querySelector('#btnDeleteSelected').onclick = deleteSelected;
  UI.querySelector('#hexSizeSlider').oninput  = e => { STATE.size    = +e.target.value || STATE.size; render(); };
  UI.querySelector('#hexAlphaSlider').oninput = e => { STATE.hexAlpha= +e.target.value || STATE.hexAlpha; render(); };
  highlightMode(); updateToolbarStatus();

  const clamp = (x,a,b)=>Math.max(a,Math.min(b,x));

  if (STATE.hexes.size===0){
    (function seed(radius=4){
      for (let q=-radius; q<=radius; q++){
        const r1 = Math.max(-radius, -q - radius);
        const r2 = Math.min( radius, -q + radius);
        for (let r=r1; r<=r2; r++){
          const k = `${q},${r}`;
          if (!STATE.hexes.has(k)) ensureHex(q, r);
        }
      }
    })();
  }
  render();

  HEX.ensureHex = ensureHex;
  HEX.render    = render;
})();
