/************************
 * HEX MAP — background image module
 * - draws image behind hexes
 * - controls inside toolbar: load, alpha, zoom reset, clear
 ************************/
(function(){
  const HEX = window.HEX || {};
  const { UI, canvas } = HEX;
  if (!HEX || !UI) return;

  let bgImage = null;
  const VIEW = { zoom: 1, offX: 0, offY: 0, alpha: 0.55 };

  // inject controls into toolbar
  const panel = document.createElement('div');
  panel.style.marginTop = '8px';
  panel.innerHTML = `
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
      <label class="small-hint">Подложка:</label>
      <button id="bgLoad" class="pill">Загрузить изображение</button>
      <button id="bgReset" class="pill">Сброс вида</button>
      <button id="bgClear" class="pill">Очистить</button>
      <label style="display:flex;gap:6px;align-items:center">
        Прозрачность
        <input id="bgAlpha" type="range" min="0" max="1" step="0.01" value="${VIEW.alpha}">
      </label>
      <input id="bgFile" type="file" accept="image/*" style="display:none">
    </div>`;
  UI.appendChild(panel);

  // handlers
  panel.querySelector('#bgLoad').onclick = ()=> panel.querySelector('#bgFile').click();
  panel.querySelector('#bgFile').addEventListener('change', (e)=>{
    const f = e.target.files?.[0]; if (!f) return;
    const r = new FileReader();
    r.onload = ()=>{
      bgImage = new Image();
      bgImage.onload = ()=> HEX.render?.();
      bgImage.src = r.result;
    };
    r.readAsDataURL(f);
    e.target.value = '';
  });
  panel.querySelector('#bgReset').onclick = ()=>{ VIEW.zoom=1; VIEW.offX=0; VIEW.offY=0; HEX.render?.(); };
  panel.querySelector('#bgClear').onclick = ()=>{ bgImage=null; HEX.render?.(); };
  panel.querySelector('#bgAlpha').oninput = (e)=>{ VIEW.alpha = Number(e.target.value||0.5); HEX.render?.(); };

  // draw hook (called from core before hexes)
  HEX.drawBackground = function(ctx, cvs){
    if (!bgImage) return;
    const w = cvs.width  / (window.devicePixelRatio||1);
    const h = cvs.height / (window.devicePixelRatio||1);
    const iw = bgImage.naturalWidth || bgImage.width;
    const ih = bgImage.naturalHeight || bgImage.height;

    ctx.save();
    ctx.globalAlpha = VIEW.alpha;

    // центр + пользовательский сдвиг (в px)
    ctx.translate(w/2 + VIEW.offX, h/2 + VIEW.offY);
    ctx.scale(VIEW.zoom, VIEW.zoom);

    const k = Math.min(w/iw, h/ih);
    const dw = iw * k, dh = ih * k;
    ctx.drawImage(bgImage, -dw/2, -dh/2, dw, dh);

    ctx.restore();
  };

  // panning/zoom for background with Space + drag (independent from hex modes)
  let panning=false, lastX=0, lastY=0;
  canvas.addEventListener('mousedown', (e)=>{
    if (e.getModifierState && e.getModifierState(' ') && e.button===0){ // Space + LMB
      panning = true; lastX = e.clientX; lastY = e.clientY; e.preventDefault();
    }
  });
  window.addEventListener('mousemove', (e)=>{
    if (!panning) return;
    VIEW.offX += (e.clientX - lastX);
    VIEW.offY += (e.clientY - lastY);
    lastX = e.clientX; lastY = e.clientY;
    HEX.render?.();
  });
  window.addEventListener('mouseup', ()=>{ panning=false; });
  canvas.addEventListener('wheel', (e)=>{
    if (!bgImage) return; // прокрутка для фона работает всегда
    if (e.ctrlKey) return; // не вмешиваемся, если браузерный зум
    e.preventDefault();

    const factor = (e.deltaY < 0) ? 1.1 : 0.9;

    // зум вокруг курсора
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
    const dpr = Math.max(1, window.devicePixelRatio||1);
    const w = canvas.width/dpr, h = canvas.height/dpr;

    const beforeX = (sx - w/2 - VIEW.offX) / VIEW.zoom;
    const beforeY = (sy - h/2 - VIEW.offY) / VIEW.zoom;

    VIEW.zoom = Math.max(0.25, Math.min(4, VIEW.zoom*factor));

    const afterX = beforeX * VIEW.zoom;
    const afterY = beforeY * VIEW.zoom;
    VIEW.offX += (afterX - (sx - w/2 - VIEW.offX));
    VIEW.offY += (afterY - (sy - h/2 - VIEW.offY));

    HEX.render?.();
  }, {passive:false});
})();
