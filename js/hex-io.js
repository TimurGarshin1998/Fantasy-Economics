/************************
 * HEX MAP — IO (save/export/import)
 ************************/
(function(){
  const HEX   = window.HEX || {};
  const STATE = HEX.STATE;
  const UI    = HEX.UI;

  const MAP_KEY = 'fantasy_hex_map_v4';

  function getMapSnapshot(){
    return {
      size: STATE.size,
      view: STATE.view,
      groups: STATE.groups,
      hexes: Array.from(STATE.hexes.values()).map(h=>({
        q:h.q, r:h.r,
        econ: h.econ ? JSON.parse(JSON.stringify(h.econ)) : undefined
      }))
    };
  }
  function setMapSnapshot(obj){
    if (!obj || !Array.isArray(obj.hexes)) return;
    STATE.size = +obj.size || STATE.size;
    if (obj.view && typeof obj.view==='object'){
      STATE.view.scale = +obj.view.scale || 1;
      STATE.view.offX  = +obj.view.offX  || 0;
      STATE.view.offY  = +obj.view.offY  || 0;
    }
    STATE.groups = Array.isArray(obj.groups) ? obj.groups.slice() : [];

    STATE.hexes.clear();
    obj.hexes.forEach(h=>{
      const key = `${h.q},${h.r}`;
      STATE.hexes.set(key, { q:+h.q, r:+h.r, econ: h.econ || {terrain:'равнина',pop:0,industries:{},consumers:{},stock:{}} });
    });
    HEX.render?.();
  }

  HEX.getMapSnapshot = getMapSnapshot;
  HEX.setMapSnapshot = setMapSnapshot;

  // кнопки
  const btnSave   = document.getElementById('btnSaveMap');
  const btnExport = document.getElementById('btnExportMap');
  const btnImport = document.getElementById('btnImportMap');
  const fileMap   = document.getElementById('fileMap');

  btnSave.onclick = ()=>{
    try{
      localStorage.setItem(MAP_KEY, JSON.stringify(getMapSnapshot()));
      alert('Карта сохранена локально.');
    }catch(e){ alert('Не удалось сохранить: '+e.message); }
  };

  btnExport.onclick = ()=>{
    const data = JSON.stringify(getMapSnapshot(), null, 2);
    const a = document.createElement('a');
    a.href = 'data:application/json;charset=utf-8,'+encodeURIComponent(data);
    a.download = 'fantasy_hex_map.json';
    document.body.appendChild(a); a.click(); a.remove();
  };

  btnImport.onclick = ()=> fileMap.click();
  fileMap.addEventListener('change', (e)=>{
    const f = e.target.files?.[0]; if (!f) return;
    const r = new FileReader();
    r.onload = ()=>{ try { setMapSnapshot(JSON.parse(r.result)); } catch(err){ alert('Неверный JSON: '+err.message); } };
    r.readAsText(f, 'utf-8');
    e.target.value = '';
  });

  // автозагрузка, если есть
  try{
    const t = localStorage.getItem(MAP_KEY);
    if (t) setMapSnapshot(JSON.parse(t));
  }catch(_) {}
})();
