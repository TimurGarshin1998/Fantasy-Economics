// ;(() => {
//   const HexMap = (window.HexMap = window.HexMap || {});

//   // ---------- STATE ----------
//   const STATE = {
//     size: 40,                               // радиус гекса (px)
//     view: { scale: 1, offX: 0, offY: 0 },   // мир → экран
//     hexes: new Map(),                       // "q,r" -> { q, r, econ? }
//     selection: new Set(),                   // выбранные ключи "q,r"
//     mode: 'select',                         // select | pan | zoom | add | delete
//     hexAlpha: 0.85
//   };
//   HexMap.STATE = STATE;

//   // ---------- frame + toolbar + canvas ----------
//   function toolBtn(id, label) {
//     return `<button id="tool-${id}" class="pill" style="padding:6px 10px;cursor:pointer">${label}</button>`;
//   }

//   function createFrame() {
//     const wrap = document.createElement('div');
//     wrap.id = 'hexFrame';
//     Object.assign(wrap.style, {
//       position: 'relative',
//       margin: '12px auto',
//       width: 'min(1600px, 95vw)',
//       height: 'min(950px, 80vh)',
//       background: '#0e141c',
//       border: '1px solid #2a3648',
//       borderRadius: '12px',
//       overflow: 'hidden'
//     });

//     const bar = document.createElement('div');
//     bar.id = 'hexTools';
//     Object.assign(bar.style, {
//       position: 'absolute', left: '12px', top: '12px', zIndex: 2,
//       background: '#121821', border: '1px solid #2a3648', borderRadius: '12px',
//       padding: '10px', color: '#e6e6e6', font: '13px system-ui',
//       boxShadow: '0 6px 14px rgba(0,0,0,0.35)'
//     });
//     //${toolBtn('zoom','Зум')}
//     bar.innerHTML = `
//       <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
//         <strong>Инструменты:</strong>
//         ${toolBtn('select','Выделение')}
//         ${toolBtn('pan','Перемещение')}
        
//         ${toolBtn('add','Добавить')}
//         ${toolBtn('delete','Удалить')}
//         <button id="btnHexEcon" class="pill" style="margin-left:6px">Экономика</button>
//         <span id="hexStatus" style="margin-left:8px;color:#9aa4ad"></span>
//       </div>
//       <div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">
//         <button id="btnDeleteSelected" class="pill">Удалить выбранные</button>
//         <label style="display:flex;gap:6px;align-items:center">
//           Размер гекса
//           <input id="hexSizeSlider" type="range" min="20" max="90" step="1" value="${STATE.size}">
//         </label>
//         <label style="display:flex;gap:6px;align-items:center">
//           Прозрачность
//           <input id="hexAlphaSlider" type="range" min="0.2" max="1" step="0.01" value="${STATE.hexAlpha}">
//         </label>
//       </div>
//       <div style="margin-top:4px;color:#9aa4ad">
//         Колесо мыши — зум вокруг курсора. В режиме «Зум» тяните мышь вверх/вниз.
//       </div>
//     `;

//     const canvas = document.createElement('canvas');
//     canvas.id = 'hexCanvas';
//     Object.assign(canvas.style, {
//       position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block'
//     });

//     wrap.appendChild(canvas);
//     wrap.appendChild(bar);
//     document.body.appendChild(wrap);

//     HexMap.FRAME = wrap;
//     HexMap.UI = bar;
//     HexMap.canvas = canvas;
//     HexMap.ctx = canvas.getContext('2d');
//   }

//   // ---------- DPI-aware sizing ----------
//   function fitCanvas() {
//     const { FRAME, canvas } = HexMap;
//     const ctx = HexMap.ctx;
//     const W = FRAME.clientWidth;
//     const H = FRAME.clientHeight;
//     const dpr = Math.max(1, window.devicePixelRatio || 1);
//     canvas.width = Math.floor(W * dpr);
//     canvas.height = Math.floor(H * dpr);
//     canvas.style.width = W + 'px';
//     canvas.style.height = H + 'px';
//     ctx.setTransform(1, 0, 0, 1, 0, 0);
//     ctx.scale(dpr, dpr);
//   }
//   HexMap.fitCanvas = fitCanvas;

//   // ---------- Geometry ----------
//   function axialToPixel(q, r, size) {
//     const x = Math.sqrt(3) * size * (q + r / 2);
//     const y = 1.5 * size * r;
//     return [x, y];
//   }
//   function pixelToAxial(x, y, size) {
//     const q = (Math.sqrt(3) / 3 * x - 1 / 3 * y) / size;
//     const r = (2 / 3 * y) / size;
//     return { q, r };
//   }
//   function axialRound(q, r) {
//     let x = q, z = r, y = -x - z;
//     let rx = Math.round(x), ry = Math.round(y), rz = Math.round(z);
//     const xd = Math.abs(rx - x), yd = Math.abs(ry - y), zd = Math.abs(rz - z);
//     if (xd > yd && xd > zd) rx = -ry - rz;
//     else if (yd > zd) ry = -rx - rz;
//     else rz = -rx - ry;
//     return { q: rx, r: rz };
//   }
//   const hexKey = (q, r) => `${q},${r}`;
//   HexMap.axialToPixel = axialToPixel;
//   HexMap.pixelToAxial = pixelToAxial;
//   HexMap.axialRound   = axialRound;
//   HexMap.hexKey       = hexKey;

//   // ---------- Map ops ----------
//   function ensureHex(q, r) {
//     const key = hexKey(q, r);
//     if (!STATE.hexes.has(key)) {
//       STATE.hexes.set(key, {
//         q, r,
//         econ: { pop: 0, industries: {}, consumers: {}, stock: {} } // базовая заготовка экономики
//       });
//     }
//     return STATE.hexes.get(key);
//   }
//   function hasHex(q, r) { return STATE.hexes.has(hexKey(q, r)); }
//   function deleteSelected() { [...STATE.selection].forEach(k => STATE.hexes.delete(k)); STATE.selection.clear(); HexMap.render(); }

//   HexMap.ensureHex = ensureHex;
//   HexMap.hasHex    = hasHex;
//   HexMap.deleteSelected = deleteSelected;

//   // ---------- Utils ----------
//   const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
//   HexMap.clamp = clamp;

//   function getCanvasPoint(e) {
//     const rect = HexMap.canvas.getBoundingClientRect();
//     return { sx: e.clientX - rect.left, sy: e.clientY - rect.top };
//   }
//   function screenToWorld(sx, sy) {
//     const { scale, offX, offY } = STATE.view;
//     return { x: (sx - offX) / scale, y: (sy - offY) / scale };
//   }
//   HexMap.getCanvasPoint = getCanvasPoint;
//   HexMap.screenToWorld  = screenToWorld;

//   // ---------- Seed ----------
//   function seed(radius = 4) {
//     for (let q = -radius; q <= radius; q++) {
//       const r1 = Math.max(-radius, -q - radius);
//       const r2 = Math.min(radius, -q + radius);
//       for (let r = r1; r <= r2; r++) ensureHex(q, r);
//     }
//   }
//   HexMap.seed = seed;

//   // ---------- init ----------
//   HexMap.init = function init() {
//     createFrame();
//     fitCanvas();

//     // старт: центрируем вид
//     STATE.view.offX = HexMap.FRAME.clientWidth / 2;
//     STATE.view.offY = HexMap.FRAME.clientHeight / 2;

//     window.addEventListener('resize', () => { fitCanvas(); HexMap.render(); });

//     seed(4); // первичный «остров»
//   };
// })();

;(() => {
  const HexMap = (window.HexMap = window.HexMap || {});

  // ---------- STATE ----------
  const STATE = {
    size: 40,                               // радиус гекса (px)
    view: { scale: 1, offX: 0, offY: 0 },   // мир → экран
    hexes: new Map(),                       // "q,r" -> { q, r, econ? }
    selection: new Set(),                   // выбранные ключи "q,r"
    mode: 'select',                         // select | pan | zoom | add | delete
    hexAlpha: 0.85
  };
  HexMap.STATE = STATE;

  // ---------- frame + toolbar + canvas ----------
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
        Колесо мыши — зум вокруг курсора. В режиме «Зум» тяните мышь вверх/вниз.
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

    HexMap.FRAME = wrap;
    HexMap.UI = bar;
    HexMap.canvas = canvas;
    HexMap.ctx = canvas.getContext('2d');
  }

  // ---------- DPI-aware sizing ----------
  function fitCanvas() {
    const { FRAME, canvas } = HexMap;
    const ctx = HexMap.ctx;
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
  HexMap.fitCanvas = fitCanvas;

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
  HexMap.axialToPixel = axialToPixel;
  HexMap.pixelToAxial = pixelToAxial;
  HexMap.axialRound   = axialRound;
  HexMap.hexKey       = hexKey;

  // ---------- Map ops ----------
  function ensureHex(q, r) {
    const key = hexKey(q, r);
    if (!STATE.hexes.has(key)) {
      STATE.hexes.set(key, {
        q, r,
        econ: { pop: 0, industries: {}, consumers: {}, stock: {} } // базовая заготовка экономики
      });
    }
    return STATE.hexes.get(key);
  }
  function hasHex(q, r) { return STATE.hexes.has(hexKey(q, r)); }
  function deleteSelected() { [...STATE.selection].forEach(k => STATE.hexes.delete(k)); STATE.selection.clear(); HexMap.render(); }

  HexMap.ensureHex = ensureHex;
  HexMap.hasHex    = hasHex;
  HexMap.deleteSelected = deleteSelected;

  // ---------- Utils ----------
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  HexMap.clamp = clamp;

  function getCanvasPoint(e) {
    const rect = HexMap.canvas.getBoundingClientRect();
    return { sx: e.clientX - rect.left, sy: e.clientY - rect.top };
  }
  function screenToWorld(sx, sy) {
    const { scale, offX, offY } = STATE.view;
    return { x: (sx - offX) / scale, y: (sy - offY) / scale };
  }
  HexMap.getCanvasPoint = getCanvasPoint;
  HexMap.screenToWorld  = screenToWorld;

  // ---------- Seed ----------
  function seed(radius = 4) {
    for (let q = -radius; q <= radius; q++) {
      const r1 = Math.max(-radius, -q - radius);
      const r2 = Math.min(radius, -q + radius);
      for (let r = r1; r <= r2; r++) ensureHex(q, r);
    }
  }
  HexMap.seed = seed;

  // ---------- init ----------
  HexMap.init = function init() {
    createFrame();
    fitCanvas();

    // старт: центрируем вид
    STATE.view.offX = HexMap.FRAME.clientWidth / 2;
    STATE.view.offY = HexMap.FRAME.clientHeight / 2;

    window.addEventListener('resize', () => { fitCanvas(); HexMap.render(); });

    seed(4); // первичный «остров»
  };
})();
