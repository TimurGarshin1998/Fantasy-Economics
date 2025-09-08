/************************
 * HEX MAP — groups & terrain presets
 * - сохранить выделение как группу (с именем)
 * - выбрать группу
 * - применить «местность» (terrain) к выделению или к выбранной группе
 ************************/
(function(){
  const HEX   = window.HEX || {};
  const STATE = HEX.STATE;
  const UI    = HEX.UI;

  // панель групп внизу тулбара
  const host = document.createElement('div');
  host.style.marginTop = '8px';
  host.style.display = 'grid';
  host.style.gap = '8px';
  host.style.alignItems = 'center';
  host.style.gridTemplateColumns = 'repeat(auto-fit,minmax(220px,1fr))';

  host.innerHTML = `
    <div>
      <label style="display:flex;gap:6px;align-items:center">
        Имя группы
        <input id="grpName" type="text" placeholder="например, Северный лес" style="flex:1;min-width:140px;padding:6px 8px;background:#0f151d;border:1px solid #273243;border-radius:8px;color:#dbe6ef">
      </label>
      <div style="margin-top:6px">
        <button id="btnSaveGroup"  class="pill">Сохранить выделение как группу</button>
        <button id="btnClearSel"   class="pill">Снять выделение</button>
      </div>
    </div>

    <div>
      <label style="display:flex;gap:6px;align-items:center">
        Группа
        <select id="grpSelect" style="flex:1;min-width:140px;padding:6px 8px;background:#0f151d;border:1px solid #273243;border-radius:8px;color:#dbe6ef"></select>
      </label>
      <div style="margin-top:6px">
        <button id="btnSelectGroup" class="pill">Выделить группу</button>
      </div>
    </div>

    <div>
      <label style="display:flex;gap:6px;align-items:center">
        Местность
        <select id="terrainPreset" style="flex:1;min-width:140px;padding:6px 8px;background:#0f151d;border:1px solid #273243;border-radius:8px;color:#dbe6ef">
          <option>город</option>
          <option>горы</option>
          <option selected>равнина</option>
          <option>лес</option>
          <option>река</option>
          <option>вода</option>
        </select>
      </label>
      <div style="margin-top:6px">
        <button id="btnApplyTerrainSel"   class="pill">Применить к выделению</button>
        <button id="btnApplyTerrainGroup" class="pill">Применить к выбранной группе</button>
      </div>
    </div>
  `;
  UI.querySelector('#hexToolsRow2').after(host);

  const el = {
    grpName:  host.querySelector('#grpName'),
    grpSel:   host.querySelector('#grpSelect'),
    btnSave:  host.querySelector('#btnSaveGroup'),
    btnClear: host.querySelector('#btnClearSel'),
    btnPick:  host.querySelector('#btnSelectGroup'),
    terr:     host.querySelector('#terrainPreset'),
    btnApplySel:  host.querySelector('#btnApplyTerrainSel'),
    btnApplyGrp:  host.querySelector('#btnApplyTerrainGroup'),
  };

  function refreshGroups(){
    const cur = el.grpSel.value;
    el.grpSel.innerHTML = '';
    STATE.groups.forEach((g, i)=>{
      const o = document.createElement('option');
      o.value = String(i);
      o.textContent = g.name;
      el.grpSel.appendChild(o);
    });
    if (STATE.groups.length){
      const idx = +cur;
      if (Number.isFinite(idx) && STATE.groups[idx]) el.grpSel.value = cur;
      else el.grpSel.value = '0';
    }
  }
  refreshGroups();

  function addGroupFromSelection(name){
    const members = [...STATE.selection].map(k => {
      const [q,r] = k.split(',').map(Number);
      return { q, r };
    });
    STATE.groups.push({ name, members });
    refreshGroups();
  }

  function selectGroup(idx){
    const g = STATE.groups[idx]; if (!g) return;
    STATE.selection.clear();
    g.members.forEach(m=>STATE.selection.add(`${m.q},${m.r}`));
    HEX.render?.();
  }

  function applyTerrainToSelection(terrain){
    STATE.selection.forEach(k=>{
      const h = STATE.hexes.get(k);
      if (h){
        h.econ ||= { terrain:'равнина', pop:0, industries:{}, consumers:{}, stock:{} };
        h.econ.terrain = terrain;
      }
    });
    HEX.render?.();
  }

  function applyTerrainToGroup(idx, terrain){
    const g = STATE.groups[idx]; if (!g) return;
    g.members.forEach(m=>{
      const key = `${m.q},${m.r}`;
      const h = STATE.hexes.get(key);
      if (h){
        h.econ ||= { terrain:'равнина', pop:0, industries:{}, consumers:{}, stock:{} };
        h.econ.terrain = terrain;
      }
    });
    HEX.render?.();
  }

  // handlers
  el.btnSave.onclick = ()=>{
    if (!STATE.selection.size) return alert('Сначала выделите гексы (Shift+клик для мультивыбора).');
    const name = (el.grpName.value||'').trim();
    if (!name) return alert('Введите имя группы.');
    addGroupFromSelection(name);
    el.grpName.value='';
  };
  el.btnClear.onclick = ()=>{
    STATE.selection.clear();
    HEX.render?.();
  };
  el.btnPick.onclick = ()=>{
    const idx = +el.grpSel.value;
    if (!Number.isFinite(idx)) return;
    selectGroup(idx);
  };
  el.btnApplySel.onclick = ()=>{
    const t = el.terr.value;
    if (!STATE.selection.size) return alert('Нет выделенных гексов.');
    applyTerrainToSelection(t);
  };
  el.btnApplyGrp.onclick = ()=>{
    const idx = +el.grpSel.value;
    if (!Number.isFinite(idx)) return;
    const t = el.terr.value;
    applyTerrainToGroup(idx, t);
  };

  // экспорт на всякий
  window.HEX.applyTerrainToSelection = applyTerrainToSelection;
})();
