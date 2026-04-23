'use strict';

function renderPanel(state, suffix) {
  const whGrid   = document.getElementById('whGrid'   + suffix);
  const compGrid = document.getElementById('compGrid' + suffix);
  if (!whGrid || !compGrid || !state) return;

  // Wellheads
  whGrid.innerHTML = '';
  (state.wellheads || []).forEach(wh => {
    const s = wh.status;
    const pillCls = s === 'online' ? 'open' : s === 'comms_fault' ? 'fault' : s === 'alarm' ? 'alarm' : 'closed';
    const flowCls = wh.flowStatus?.toLowerCase() || 'unknown';
    const row = document.createElement('div');
    row.style.cssText = 'display:grid;grid-template-columns:70px 1fr 50px 80px 70px;gap:5px;align-items:center;background:var(--bg-card);border:1px solid var(--border-sub);border-radius:var(--radius);padding:.3rem .5rem;font-size:.78rem;margin-bottom:2px';
    row.innerHTML = `
      <span style="font-family:var(--mono);font-weight:700;color:var(--text-bright)">${wh.unitId}</span>
      <div style="display:flex;align-items:center;gap:4px">
        <div style="flex:1;height:5px;background:#333;border-radius:2px;overflow:hidden">
          <div style="width:${wh.choke?.toFixed(1)||0}%;height:100%;background:var(--primary);border-radius:2px;transition:width .5s"></div>
        </div>
      </div>
      <span style="font-family:var(--mono);color:var(--text)">${(wh.choke||0).toFixed(1)}%</span>
      <span class="pill pill-${pillCls}" style="font-size:.65rem;justify-self:center">${s === 'online' ? 'OPEN' : s === 'comms_fault' ? 'COMMS' : s.toUpperCase()}</span>
      <span class="pill pill-${flowCls}" style="font-size:.65rem;justify-self:center">${wh.flowStatus||'?'}</span>`;
    whGrid.appendChild(row);
  });

  // Compressors
  compGrid.innerHTML = '';
  (state.compressors || []).forEach(c => {
    const s = c.status;
    const pillCls = s === 'running' ? 'online' : s === 'alarm' ? 'alarm' : s === 'comms_fault' ? 'fault' : 'offline';
    const card = document.createElement('div');
    card.className = `comp-card ${s}`;
    card.innerHTML = `
      <div class="comp-header">
        <span class="comp-id">${c.unitId}</span>
        <span class="pill pill-${pillCls}" style="font-size:.65rem">${s.toUpperCase()}</span>
      </div>
      <div class="kv"><span class="kv-label">Flow</span><span class="kv-val">${c.actualFlow?.toFixed(0)} MSCFD</span></div>
      <div class="kv"><span class="kv-label">Cap</span><span class="kv-val">${c.capacity?.toFixed(0)}%</span></div>
      <div class="kv"><span class="kv-label">Dsch</span><span class="kv-val">${c.dischargePressure?.toFixed(0)} PSI</span></div>`;
    compGrid.appendChild(card);
  });
}

// Connect to both comparison namespaces
const sockA = io('/compare/a');
const sockB = io('/compare/b');

sockA.on('connect', () => console.log('[CompareA] connected'));
sockB.on('connect', () => console.log('[CompareB] connected'));

sockA.on('tick', ({ state }) => renderPanel(state, 'A'));
sockB.on('tick', ({ state }) => renderPanel(state, 'B'));

// Also poll REST API for initial paint (namespaces start empty until upload)
fetch('/api/state')
  .then(r => r.json())
  .then(({ state }) => {
    if (!document.getElementById('whGridA').children.length) renderPanel(state, 'A');
    if (!document.getElementById('whGridB').children.length) renderPanel(state, 'B');
  })
  .catch(() => {});
