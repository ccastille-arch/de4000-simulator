'use strict';

const socket = io();
window.socket = socket;

const statusBar   = document.getElementById('statusBar');
const statusLabel = document.getElementById('statusLabel');
const statusWells = document.getElementById('statusWells');
const topbarMode  = document.getElementById('topbarMode');

const PANEL_STATUS_NAMES = {
  'RUNNING': 'RUNNING', 'IDLE': 'IDLE', 'ALARM': 'ALARM', 'COMM FAULT': 'COMM FAULT', 'STARTUP': 'STARTUP'
};

socket.on('tick', ({ state, events }) => {
  if (!state) return;

  // ── Status bar ──────────────────────────────────────────────────────
  const ps = state.panelStatus || 'RUNNING';
  if (statusLabel) statusLabel.textContent = ps;
  if (statusBar) {
    statusBar.className = 'status-bar' +
      (ps === 'ALARM' ? ' alarm' : ps === 'COMM FAULT' ? ' fault' : ps === 'IDLE' ? ' idle' : '');
  }

  const runningWHs = (state.wellheads || [])
    .filter(w => w.enabled && w.status === 'online')
    .map(w => `W${w.id}`);
  const mode = state.priorityMode === 0 ? 'Gas' : 'Oil';
  if (statusWells) {
    statusWells.textContent = runningWHs.length
      ? `Running: ${runningWHs.join(', ')} : ${mode}`
      : 'No Wells Running';
  }
  if (topbarMode) {
    topbarMode.textContent = mode.toUpperCase() + ' PRIORITY';
    topbarMode.className = 'pill pill-' + (state.priorityMode === 0 ? 'online' : 'fault');
  }

  // ── System-wide LEDs ────────────────────────────────────────────────
  setLed('ledRFC', state.remoteFlowControl);
  setLed('ledCR',  state.customerRemote);
  setLed('ledEF',  state.equivalenceFault, true);
  setLed('ledES',  state.localEstop, true);

  // ── System totals ───────────────────────────────────────────────────
  setTxt('totalWhFlow',   state.totalWhFlow?.toFixed(0));
  setTxt('totalCompFlow', state.totalCompFlow?.toFixed(0));
  setTxt('suctPrs',       state.suctionHeaderPressure?.toFixed(1));

  // ── Update all wellhead elements by data-wh-id ─────────────────────
  for (const wh of (state.wellheads || [])) {
    const rows = document.querySelectorAll(`[data-wh-id="${wh.id}"]`);
    rows.forEach(row => {
      setTxtIn(row, '.wh-id',     wh.unitId);
      setTxtIn(row, '.wh-choke',  wh.choke?.toFixed(1));
      setTxtIn(row, '.wh-actual', wh.actualFlow?.toFixed(1));
      setTxtIn(row, '.wh-local',  wh.localFlow?.toFixed(1));
      setTxtIn(row, '.wh-ctrl',   wh.controlledFlow?.toFixed(1));
      setTxtIn(row, '.wh-sp',     wh.plcSetpoint?.toFixed(1));
      setTxtIn(row, '.wh-gasp',   wh.gasPress?.toFixed(0));
      setTxtIn(row, '.wh-oilp',   wh.oilPress?.toFixed(0));
      setTxtIn(row, '.wh-temp',   wh.temp?.toFixed(1));
      setTxtIn(row, '.wh-pid',    wh.pidOutput?.toFixed(1));
      setTxtIn(row, '.wh-mode',   wh.manAuto === 1 ? 'MANUAL' : 'AUTO');

      // Choke fill bar
      const fill = row.querySelector('.choke-fill');
      if (fill) fill.style.width = (wh.choke || 0).toFixed(1) + '%';

      // Status pill
      const pill = row.querySelector('.status-pill');
      if (pill) {
        const s = wh.status;
        pill.textContent = s === 'online' ? 'OPEN' : s === 'comms_fault' ? 'COMMS' : s === 'alarm' ? 'ALARM' : 'CLOSED';
        pill.className = 'pill pill-' + (s === 'online' ? 'open' : s === 'comms_fault' ? 'fault' : s === 'alarm' ? 'alarm' : 'closed') + ' status-pill';
      }

      // Flow status pill
      const fp = row.querySelector('.wh-flowpill');
      if (fp) {
        fp.textContent = wh.flowStatus;
        fp.className = 'pill pill-' + wh.flowStatus.toLowerCase() + ' wh-flowpill';
      }

      // Well card border class
      if (row.classList.contains('well-card')) {
        row.className = 'well-card ' + wh.status;
      }
    });
  }

  // ── Update all compressor elements by data-comp-id ─────────────────
  for (const c of (state.compressors || [])) {
    const rows = document.querySelectorAll(`[data-comp-id="${c.id}"]`);
    rows.forEach(row => {
      setTxtIn(row, '.comp-flow', c.actualFlow?.toFixed(0));
      setTxtIn(row, '.comp-cap',  c.capacity?.toFixed(0) + '%');
      setTxtIn(row, '.comp-dsch', c.dischargePressure?.toFixed(0) + ' PSI');

      const pill = row.querySelector('.comp-status-pill');
      if (pill) {
        pill.textContent = c.status.toUpperCase();
        pill.className = 'pill pill-' + (c.status === 'running' ? 'online' : c.status === 'alarm' ? 'alarm' : c.status === 'comms_fault' ? 'fault' : 'offline') + ' comp-status-pill';
      }

      if (row.classList.contains('comp-card')) {
        row.className = 'comp-card ' + c.status;
      }
    });
  }

  // ── Events table (Screen 4 only) ─────────────────────────────────
  const evBody = document.getElementById('eventsBody');
  if (evBody && events?.length) {
    for (const e of events.slice(0, 5)) {
      if (document.querySelector(`[data-ev-id="${e.id}"]`)) continue;
      const tr = document.createElement('tr');
      const catPill = e.category === 'warning' ? 'alarm' : e.category === 'info' ? 'good' : 'offline';
      const sPill = e.state === 'RUNNING' ? 'online' : e.state === 'ALARM' ? 'alarm' : e.state === 'COMM FAULT' ? 'fault' : 'offline';
      tr.className = `ev-row ev-${e.category}`;
      tr.setAttribute('data-ev-id', e.id);
      tr.innerHTML = `
        <td style="font-family:var(--mono);font-size:.78rem">${new Date(e.timestamp).toLocaleString()}</td>
        <td><span class="pill pill-${sPill}" style="font-size:.68rem">${e.state}</span></td>
        <td><span class="pill pill-${catPill}" style="font-size:.68rem">${e.category.toUpperCase()}</span></td>
        <td style="font-size:.82rem">${e.detail}</td>`;
      evBody.prepend(tr);
    }
    while (evBody.children.length > 200) evBody.lastChild.remove();
    if (typeof applyFilter === 'function') applyFilter();
  }
});

// ── Helpers ─────────────────────────────────────────────────────────────
function setTxt(id, val) {
  const el = document.getElementById(id);
  if (el && val !== undefined) el.textContent = val;
}
function setTxtIn(parent, sel, val) {
  const el = parent?.querySelector(sel);
  if (el && val !== undefined) el.textContent = val;
}
function setLed(id, on, danger = false) {
  const el = document.getElementById(id);
  if (!el) return;
  el.className = 'led ' + (on ? (danger ? 'led-red' : 'led-green') : 'led-gray');
}
