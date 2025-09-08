/***********************
 * HEX MAP — clean build
 * - pointy-top axial grid (row-offset), без ступенчатых сдвигов
 * - большой фрейм + адаптация к размеру окна
 * - инструменты: select | pan | zoom | add | delete
 * - панорамирование (перемещение) и зум вокруг курсора
 * - добавление гекса по клику только в пустое место
 ***********************/
(function(){
  // ---------- Канва и состояние ----------
  const canvas = document.getElementById('hexCanvas') || createCanvas();
  const ctx    = canvas.getContext('2d');

  const STATE = {
    size: 40,                       // радиус гекса в px
    view: { scale: 1, offX: 0, offY: 0 }, // трансформация «мир → экран»
    hexes: new Map(),               // key "q,r" -> {q,r}
    selection: new Set(),           // множество "q,r"
    mode: 'select',                 // select | pan | zoom | add | delete
    hexAlpha: 0.85,
  };

  // стартовый крупный фрейм
  function fitCanvas(){
    // большой минимум и адаптация к окну
    const W = Math.max(1400, window.innerWidth  - 40);
    const H = Math.max(900,  window.innerHeight - 80);
    canvas.width  = W;
    canvas.height = H;
  }
  fitCanvas();
  window.addEventListener('resize', ()=>{ fitCanvas(); render(); });

  // начальная трансформация — центр в середине канвы
  STATE.view.offX = canvas.width  / 2;
  STATE.view.offY = canvas.height / 2;

  // ---------- Геометрия гекса ----------
  // pointy-top axial: x = √3 * s * (q + r/2), y = 1.5 * s * r
  function axialToPixel(q, r, size){
    const x = Math.sqrt(3) * size * (q + r/2);
    const y = 1.5 * size * r;
    return [x, y];
  }
  // инверсия (pixel -> axial, до округления)
  function pixelToAxial(x, y, size){
    const q = (Math.sqrt(3)/3 * x - 1/3 * y) / size;
    const r = (2/3 * y) / size;
    return { q, r };
  }
  // округление axial до центра ближайшего гекса
  function axialRound(q, r){
    let x = q, z = r, y = -x - z;
    let rx = Math.round(x), ry = Math.round(y), rz = Math.round(z);
    const x_diff = Math.abs(rx - x), y_diff = Math.abs(ry - y), z_diff = Math.abs(rz - z);
    if (x_diff > y_diff && x_diff > z_diff) rx = -ry - rz;
    else if (y_diff > z_diff) ry = -rx - rz;
    else rz = -rx - ry;
    return { q: rx, r: rz };
  }
  function hexKey(q,r){ return `${q},${r}`; }

  // ---------- Рисование ----------
  function drawHex(x, y, size, fill, stroke, lineW=1, alpha=1){
    const a = Math.PI/3; // 60°
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    for(let i=0;i<6;i++){
      const px = x + size * Math.cos(a*i + Math.PI/6);
      const py = y + size * Math.sin(a*i + Math.PI/6);
      (i===0) ? ctx.moveTo(px,py) : ctx.lineTo(px,py);
    }
    ctx.closePath();
    if (fill){ ctx.fillStyle = fill; ctx.fill(); }
    if (stroke){ ctx.lineWidth = lineW; ctx.strokeStyle = stroke; ctx.stroke(); }
    ctx.restore();
  }

  function render(){
    const { scale, offX, offY } = STATE.view;
    const { size, hexAlpha } = STATE;

    // фон
    ctx.fillStyle = '#0e141c';
    ctx.fillRect(0,0,canvas.width,canvas.height);

    ctx.save();
    ctx.translate(offX, offY);
    ctx.scale(scale, scale);

    // рисуем все гексы
    STATE.hexes.forEach(h=>{
      const [x,y] = axialToPixel(h.q, h.r, size);
      const k = hexKey(h.q,h.r);
      const selected = STATE.selection.has(k);

      const fill = selected ? '#23354b' : '#1a2532';
      drawHex(x, y, size, fill, '#2a3648', 1, hexAlpha);

      if (selected) drawHex(x,y,size, null, '#7bd389', 2, 1);

      // подпись координат
      ctx.fillStyle = '#c8d2db';
      ctx.font = '12px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(k, x, y+4);
    });

    ctx.restore();

    updateToolbarStatus();
  }

  // ---------- Базовые операции с картой ----------
  function ensureHex(q,r){
    STATE.hexes.set(hexKey(q,r), {q, r});
  }
  function hasHex(q,r){ return STATE.hexes.has(hexKey(q,r)); }
  function addHexAtScreen(xScr, yScr){
    const world = screenToWorld(xScr, yScr);
    const ax    = pixelToAxial(world.x, world.y, STATE.size);
    const rnd   = axialRound(ax.q, ax.r);
    if (!hasHex(rnd.q, rnd.r)){
      ensureHex(rnd.q, rnd.r);
      STATE.selection.clear();
      STATE.selection.add(hexKey(rnd.q,rnd.r));
      render();
    } else {
      // место занято — ничего не делаем
    }
  }
  function deleteHexAtScreen(xScr, yScr){
    const hit = pickHex(xScr, yScr);
    if (hit){
      STATE.hexes.delete(hexKey(hit.q, hit.r));
      STATE.selection.delete(hexKey(hit.q, hit.r));
      render();
    }
  }
  function deleteSelected(){
    [...STATE.selection].forEach(k => STATE.hexes.delete(k));
    STATE.selection.clear();
    render();
  }

  // ---------- Преобразования координат ----------
  function screenToWorld(xScr, yScr){
    const { scale, offX, offY } = STATE.view;
    return { x: (xScr - offX) / scale, y: (yScr - offY) / scale };
  }
  function worldToScreen(x, y){
    const { scale, offX, offY } = STATE.view;
    return { x: x*scale + offX, y: y*scale + offY };
  }

  // ---------- Хит-тест (подбор гекса) ----------
  function pickHex(xScr, yScr){
    const world = screenToWorld(xScr, yScr);
    const ax    = pixelToAxial(world.x, world.y, STATE.size);
    const rnd   = axialRound(ax.q, ax.r);
    return hasHex(rnd.q, rnd.r) ? { q: rnd.q, r: rnd.r } : null;
  }

  // ---------- Ввод мышью ----------
  let dragging = false;
  let dragStartX=0, dragStartY=0;
  let startOffX=0, startOffY=0;
  let startScale=1;

  canvas.addEventListener('mousedown', (e)=>{
    const { mode } = STATE;
    if (mode === 'pan'){
      dragging = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      startOffX  = STATE.view.offX;
      startOffY  = STATE.view.offY;
      e.preventDefault();
    } else if (mode === 'zoom'){
      dragging = true;
      dragStartY = e.clientY;
      startScale = STATE.view.scale;
      e.preventDefault();
    }
  });

  window.addEventListener('mousemove', (e)=>{
    if (!dragging) return;
    const { mode } = STATE;
    if (mode === 'pan'){
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;
      STATE.view.offX = startOffX + dx;
      STATE.view.offY = startOffY + dy;
      render();
    } else if (mode === 'zoom'){
      // вертикальный drag → zум
      const dy = e.clientY - dragStartY;
      const factor = Math.pow(1.0015, -dy); // мягкий множитель
      STATE.view.scale = clamp(startScale * factor, 0.25, 6);
      render();
    }
  });
  window.addEventListener('mouseup', ()=>{ dragging=false; });

  // Колёсико — зум вокруг курсора
  canvas.addEventListener('wheel', (e)=>{
    e.preventDefault();
    const factor = (e.deltaY < 0) ? 1.1 : 0.9;

    // зум вокруг курсора
    const { scale, offX, offY } = STATE.view;
    const mx = e.clientX, my = e.clientY;

    // преобразуем курсор в мировые координаты ДО зума
    const wx = (mx - offX) / scale;
    const wy = (my - offY) / scale;

    // новый масштаб
    const newScale = clamp(scale * factor, 0.25, 6);
    STATE.view.scale = newScale;

    // пересчитываем смещение, чтобы под курсором осталась та же точка
    STATE.view.offX = mx - wx * newScale;
    STATE.view.offY = my - wy * newScale;

    render();
  }, {passive:false});

  // Клик — по режимам
  canvas.addEventListener('click', (e)=>{
    const { mode } = STATE;
    if (mode === 'add'){
      addHexAtScreen(e.clientX, e.clientY);
      return;
    }
    if (mode === 'delete'){
      deleteHexAtScreen(e.clientX, e.clientY);
      return;
    }
    if (mode === 'select'){
      const hit = pickHex(e.clientX, e.clientY);
      if (!hit) return;
      const k = hexKey(hit.q, hit.r);
      if (e.shiftKey){
        // мультивыбор
        STATE.selection.has(k) ? STATE.selection.delete(k) : STATE.selection.add(k);
      } else {
        STATE.selection.clear();
        STATE.selection.add(k);
      }
      render();
      return;
    }
  });

  // ---------- Панель инструментов (генерируется автоматически) ----------
  const ui = createToolbar();
  function createToolbar(){
    const bar = document.getElementById('hexTools') || document.createElement('div');
    bar.id = 'hexTools';
    Object.assign(bar.style, {
      position:'fixed', left:'16px', top:'16px', zIndex:10,
      background:'#121821', border:'1px solid #2a3648', borderRadius:'12px',
      padding:'10px', color:'#e6e6e6', font:'13px system-ui'
    });
    bar.innerHTML = `
      <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center">
        <strong>Инструменты:</strong>
        ${toolBtn('select','Выделение')}
        ${toolBtn('pan','Перемещение')}
        ${toolBtn('zoom','Зум')}
        ${toolBtn('add','Добавить')}
        ${toolBtn('delete','Удалить')}
        <span id="hexStatus" style="margin-left:8px; color:#9aa4ad"></span>
      </div>
      <div style="margin-top:8px; display:flex; gap:8px; flex-wrap:wrap; align-items:center">
        <button id="btnDeleteSelected" class="pill">Удалить выбранные</button>
        <label style="display:flex; gap:6px; align-items:center">
          Размер гекса
          <input id="hexSizeSlider" type="range" min="20" max="90" step="1" value="${STATE.size}">
        </label>
        <label style="display:flex; gap:6px; align-items:center">
          Прозрачность
          <input id="hexAlphaSlider" type="range" min="0.2" max="1" step="0.01" value="${STATE.hexAlpha}">
        </label>
      </div>
      <div style="margin-top:4px; color:#9aa4ad">Колесо мыши — зум вокруг курсора. В режиме «Зум» можно тянуть мышью вверх/вниз.</div>
    `;
    if (!bar.parentNode) document.body.appendChild(bar);

    // обработчики
    ['select','pan','zoom','add','delete'].forEach(m=>{
      const el = bar.querySelector(`#tool-${m}`);
      el.onclick = ()=>{ STATE.mode = m; highlightMode(); };
    });
    bar.querySelector('#btnDeleteSelected').onclick = deleteSelected;
    bar.querySelector('#hexSizeSlider').oninput = (e)=>{
      STATE.size = +e.target.value || STATE.size;
      render();
    };
    bar.querySelector('#hexAlphaSlider').oninput = (e)=>{
      STATE.hexAlpha = +e.target.value || STATE.hexAlpha;
      render();
    };

    highlightMode();
    updateToolbarStatus();
    return bar;
  }
  function toolBtn(id, label){
    return `<button id="tool-${id}" class="pill" style="padding:6px 10px; cursor:pointer">${label}</button>`;
  }
  function highlightMode(){
    (ui.querySelectorAll('.pill')||[]).forEach(b=>b.classList.remove('active'));
    const btn = ui.querySelector(`#tool-${STATE.mode}`);
    if (btn) btn.classList.add('active');
  }
  function updateToolbarStatus(){
    const st = ui.querySelector('#hexStatus');
    if (!st) return;
    st.textContent = `режим: ${STATE.mode} | выделено: ${STATE.selection.size} | масштаб: ${STATE.view.scale.toFixed(2)}`;
  }

  // ---------- Утилиты ----------
  function clamp(x, a, b){ return Math.max(a, Math.min(b, x)); }

  // ---------- Стартовая генерация (радиусная «шапка» вокруг (0,0)) ----------
  function seed(radius=4){
    for (let q=-radius; q<=radius; q++){
      const r1 = Math.max(-radius, -q - radius);
      const r2 = Math.min( radius, -q + radius);
      for (let r=r1; r<=r2; r++){
        ensureHex(q, r);
      }
    }
  }

  // если канва не найдена — создадим
  function createCanvas(){
    const c = document.createElement('canvas');
    c.id = 'hexCanvas';
    Object.assign(c.style, {
      display:'block', margin:'0 auto', border:'1px solid #2a3648', background:'#0e141c'
    });
    document.body.appendChild(c);
    return c;
  }

  // ---------- Инициализация ----------
  seed(4);   // стартовый «остров» гексов
  render();
})();
