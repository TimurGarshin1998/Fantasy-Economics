;(() => {
  const HexMap = window.HexMap;
  const { STATE, UI, canvas, getCanvasPoint, screenToWorld, pixelToAxial, axialRound, hexKey,
          hasHex, ensureHex, deleteSelected, clamp, render } = HexMap;

  // подсветка активного инструмента
  function highlightMode(){
    (UI.querySelectorAll('.pill') || []).forEach(b => b.classList.remove('active'));
    const btn = UI.querySelector(`#tool-${STATE.mode}`);
    if (btn) btn.classList.add('active');
  }

  // wiring тулбара
  ;['select','pan','zoom','add','delete'].forEach(m=>{
    UI.querySelector(`#tool-${m}`).onclick = () => { STATE.mode = m; highlightMode(); };
  });
  UI.querySelector('#btnDeleteSelected').onclick = deleteSelected;
  UI.querySelector('#hexSizeSlider').oninput  = (e)=>{ STATE.size    = +e.target.value || STATE.size; render(); };
  UI.querySelector('#hexAlphaSlider').oninput = (e)=>{ STATE.hexAlpha= +e.target.value || STATE.hexAlpha; render(); };
  highlightMode();

  // --- wheel: zoom about cursor ---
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

  // --- drag: pan / drag-zoom ---
  let dragging=false, dragStartX=0, dragStartY=0, startOffX=0, startOffY=0, startScale=1;
  canvas.addEventListener('mousedown', (e)=>{
    if (STATE.mode === 'pan'){
      dragging=true; dragStartX=e.clientX; dragStartY=e.clientY;
      startOffX=STATE.view.offX; startOffY=STATE.view.offY;
      e.preventDefault();
    } else if (STATE.mode === 'zoom'){
      dragging=true; dragStartY=e.clientY; startScale=STATE.view.scale; e.preventDefault();
    }
  });
  window.addEventListener('mousemove', (e)=>{
    if (!dragging) return;
    if (STATE.mode === 'pan'){
      const dx=e.clientX-dragStartX, dy=e.clientY-dragStartY;
      STATE.view.offX = startOffX + dx;
      STATE.view.offY = startOffY + dy;
      render();
    } else if (STATE.mode === 'zoom'){
      const dy=e.clientY-dragStartY;
      const factor = Math.pow(1.0015, -dy);
      STATE.view.scale = clamp(startScale * factor, 0.25, 6);
      render();
    }
  });
  window.addEventListener('mouseup', ()=>{ dragging=false; });

  // --- click: by mode ---
  function pickHexAtCanvasPoint(sx, sy){
    const w = screenToWorld(sx, sy);
    const ax = pixelToAxial(w.x, w.y, STATE.size);
    const rnd= axialRound(ax.q, ax.r);
    return hasHex(rnd.q, rnd.r) ? { q:rnd.q, r:rnd.r } : null;
  }
  function addHexAtCanvasPoint(sx, sy){
    const w = screenToWorld(sx, sy);
    const ax = pixelToAxial(w.x, w.y, STATE.size);
    const rnd= axialRound(ax.q, ax.r);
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

  canvas.addEventListener('click', (e)=>{
    const { sx, sy } = getCanvasPoint(e);
    if (STATE.mode === 'add')    return addHexAtCanvasPoint(sx, sy);
    if (STATE.mode === 'delete') return deleteHexAtCanvasPoint(sx, sy);
    if (STATE.mode === 'select'){
      const hit = pickHexAtCanvasPoint(sx, sy);
      if (!hit) return;
      const k = hexKey(hit.q, hit.r);
      if (e.shiftKey) (STATE.selection.has(k) ? STATE.selection.delete(k) : STATE.selection.add(k));
      else { STATE.selection.clear(); STATE.selection.add(k); }
      render();
    }
  });
})();
