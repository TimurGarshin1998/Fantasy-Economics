;(() => {
  const { STATE, canvas, ctx, axialToPixel, hexKey } = window.HexMap;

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
    if (fill)   { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.lineWidth = lineW; ctx.strokeStyle = stroke; ctx.stroke(); }
    ctx.restore();
  }

  function updateToolbarStatus(){
    const st = document.querySelector('#hexStatus');
    if (st) st.textContent = `режим: ${STATE.mode} | выделено: ${STATE.selection.size} | масштаб: ${STATE.view.scale.toFixed(2)}`;
  }

  function render(){
    const { scale, offX, offY } = STATE.view;
    const { size, hexAlpha }   = STATE;

    // фон
    ctx.fillStyle = '#0e141c';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.translate(offX, offY);
    ctx.scale(scale, scale);

    // цвет под террейн (если есть econ.terrain)
    const terrFill = (t) => ({
      'лес':'#0f2a1f','горы':'#2b2b33','степь':'#1d2a1a','побережье':'#122431','город':'#2a1f2c','равнина':'#161f2a'
    }[t] || '#161f2a');

    const SHOW_HINT = ['зерно','древесина'];

    STATE.hexes.forEach(h => {
      const [x, y] = axialToPixel(h.q, h.r, size);
      const k = hexKey(h.q, h.r);
      const selected = STATE.selection.has(k);

      const baseFill = h.econ?.terrain ? terrFill(h.econ.terrain) : '#161f2a';
      const fill     = selected ? '#23354b' : baseFill;

      drawHex(x, y, size, fill, '#2a3648', 1, hexAlpha);
      if (selected) drawHex(x, y, size, null, '#7bd389', 2, 1);

      // подписи
      ctx.fillStyle = '#c8d2db';
      ctx.font = '12px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(k, x, y + 4);

      // мини-экономика под подписью (если есть локальная цена)
      if (h.econ && typeof window.HexMap.localPrice === 'function'){
        const lines = [];
        SHOW_HINT.forEach(r => {
          const p = window.HexMap.localPrice(h, r);
          const prod = +h.econ.productions?.[r]  || 0;
          const cons = +h.econ.consumptions?.[r] || 0;
          const d = prod - cons;
          const pStr = Number.isFinite(p) ? ` (${p.toFixed(2)})` : '';
          lines.push(`${r[0]}:${d>=0?'+':''}${d.toFixed(1)}${pStr}`);
        });
        if (lines.length){
          ctx.fillStyle = '#9aa4ad';
          ctx.font = '11px system-ui';
          ctx.fillText(lines.join('  '), x, y + size - 10);
        }
      }
    });

    ctx.restore();
    updateToolbarStatus();
  }

  window.HexMap.render = render;
  window.HexMap.drawHex = drawHex;
  window.HexMap.updateToolbarStatus = updateToolbarStatus;
})();
