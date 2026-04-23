'use strict';

const MAX_POINTS = 150;
const allDatasets = {};
let chart;
let darkMode = true;

const SERIES_DEFS = {
  wellheads: [
    { key: 'actualFlow', label: 'Actual Flow (MSCFD)', colors: ['#00b050','#00cc60','#00e070','#009040','#007030','#00b05088','#00cc6088','#00e07088','#00904088','#00703088'] },
    { key: 'gasPress',   label: 'Gas Pressure (PSI)',  colors: ['#4488ff','#5599ff','#66aaff','#3377ff','#2266ff','#4488ff88','#5599ff88','#66aaff88','#3377ff88','#2266ff88'] },
    { key: 'choke',      label: 'Choke Output (%)',    colors: ['#ffaa00','#ffbb00','#ffcc00','#ff9900','#ff8800','#ffaa0088','#ffbb0088','#ffcc0088','#ff990088','#ff880088'] },
    { key: 'oilPress',   label: 'Oil Pressure (PSI)',  colors: ['#cc4444','#dd5555','#ee6666','#bb3333','#aa2222','#cc444488','#dd555588','#ee666688','#bb333388','#aa222288'] },
    { key: 'temp',       label: 'Temperature (°F)',    colors: ['#aa44cc','#bb55dd','#cc66ee','#9933bb','#882299','#aa44cc88','#bb55dd88','#cc66ee88','#9933bb88','#88229988'] },
  ],
  compressors: [
    { key: 'actualFlow',        label: 'Actual Flow (MSCFD)',    colors: ['#00b050','#00cc60','#009040','#007030'] },
    { key: 'dischargePressure', label: 'Discharge Pressure (PSI)', colors: ['#cc4444','#dd5555','#bb3333','#aa2222'] },
    { key: 'capacity',          label: 'Capacity (%)',           colors: ['#4488ff','#5599ff','#3377ff','#2266ff'] },
  ],
};

function initChart() {
  const ctx = document.getElementById('trendsChart');
  if (!ctx) return;
  chart = new Chart(ctx, {
    type: 'line',
    data: { datasets: [] },
    options: {
      animation: false,
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: {
          type: 'time',
          time: { unit: 'second', displayFormats: { second: 'HH:mm:ss' }, tooltipFormat: 'HH:mm:ss' },
          grid: { color: 'rgba(255,255,255,0.05)' },
          ticks: { color: '#666', maxTicksLimit: 8 },
        },
        y: {
          grid: { color: 'rgba(255,255,255,0.05)' },
          ticks: { color: '#666' },
        },
      },
      plugins: {
        legend: { labels: { color: '#ccc', boxWidth: 12, font: { size: 11 } }, position: 'top' },
        tooltip: { mode: 'index', intersect: false },
      },
      elements: { point: { radius: 0 }, line: { tension: 0.3, borderWidth: 1.5 } },
    },
  });
  updateSeriesOptions();
}

function updateSeriesOptions() {
  const device = document.getElementById('deviceSel')?.value || 'wellheads';
  const seriesSel = document.getElementById('seriesSel');
  const instanceSel = document.getElementById('instanceSel');
  if (!seriesSel || !instanceSel) return;

  seriesSel.innerHTML = '';
  const defs = SERIES_DEFS[device] || [];
  defs.forEach((d, i) => {
    const opt = new Option(d.label, d.key);
    if (i === 0) opt.selected = true;
    seriesSel.appendChild(opt);
  });

  instanceSel.innerHTML = '';
  const count = device === 'wellheads' ? 10 : 4;
  const prefix = device === 'wellheads' ? 'WH-' : 'COMP-';
  for (let i = 1; i <= count; i++) {
    const opt = new Option(`${prefix}${String(i).padStart(2,'0')}`, String(i));
    if (i <= 3) opt.selected = true;
    instanceSel.appendChild(opt);
  }
  updateActiveDatasets();
}

function updateActiveDatasets() {
  const device = document.getElementById('deviceSel')?.value || 'wellheads';
  const selectedSeries = Array.from(document.getElementById('seriesSel')?.selectedOptions || []).map(o => o.value);
  const selectedInstances = Array.from(document.getElementById('instanceSel')?.selectedOptions || []).map(o => parseInt(o.value));
  const defs = SERIES_DEFS[device] || [];

  if (!chart) return;
  chart.data.datasets = [];

  selectedInstances.forEach(instanceId => {
    selectedSeries.forEach(seriesKey => {
      const def = defs.find(d => d.key === seriesKey);
      if (!def) return;
      const dsKey = `${device}:${instanceId}:${seriesKey}`;
      if (!allDatasets[dsKey]) {
        allDatasets[dsKey] = { data: [] };
      }
      const color = def.colors[instanceId - 1] || def.colors[0];
      chart.data.datasets.push({
        label: `${device === 'wellheads' ? 'WH-' : 'COMP-'}${String(instanceId).padStart(2,'0')} ${def.label}`,
        data: allDatasets[dsKey].data,
        borderColor: color.replace(/88$/, ''),
        backgroundColor: color.endsWith('88') ? color : color + '22',
        borderWidth: 1.5,
        pointRadius: 0,
        tension: 0.3,
      });
    });
  });
  chart.update('quiet');
}

function pushPoint(device, instanceId, seriesKey, x, y) {
  const dsKey = `${device}:${instanceId}:${seriesKey}`;
  if (!allDatasets[dsKey]) allDatasets[dsKey] = { data: [] };
  allDatasets[dsKey].data.push({ x, y });
  if (allDatasets[dsKey].data.length > MAX_POINTS) allDatasets[dsKey].data.shift();
}

const socket = io();
window.socket = socket;

socket.on('tick', ({ state }) => {
  if (!state || !chart) return;
  const now = new Date();
  const defs = SERIES_DEFS;

  for (const wh of (state.wellheads || [])) {
    for (const s of defs.wellheads) {
      pushPoint('wellheads', wh.id, s.key, now, wh[s.key] ?? 0);
    }
  }
  for (const c of (state.compressors || [])) {
    for (const s of defs.compressors) {
      pushPoint('compressors', c.id, s.key, now, c[s.key] ?? 0);
    }
  }

  // Refresh active dataset data references (data arrays are shared by reference)
  chart.update('quiet');
});

function toggleDark(isDark) {
  darkMode = isDark;
  const wrap = document.getElementById('chartWrap');
  if (wrap) wrap.classList.toggle('light', !isDark);
  if (!chart) return;
  const color = isDark ? '#666' : '#999';
  const grid  = isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
  const bg    = isDark ? '#2a2a2a' : '#f5f5f5';
  chart.options.scales.x.ticks.color = color;
  chart.options.scales.y.ticks.color = color;
  chart.options.scales.x.grid.color  = grid;
  chart.options.scales.y.grid.color  = grid;
  chart.options.plugins.legend.labels.color = isDark ? '#ccc' : '#333';
  chart.canvas.style.background = bg;
  chart.update();
}

function exportCSV() {
  const rows = [['time', 'series', 'value']];
  for (const [key, ds] of Object.entries(allDatasets)) {
    for (const pt of ds.data) {
      rows.push([new Date(pt.x).toISOString(), key, pt.y]);
    }
  }
  const csv = rows.map(r => r.join(',')).join('\n');
  const a = document.createElement('a');
  a.href = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csv);
  a.download = `de4000-trends-${Date.now()}.csv`;
  a.click();
}

function exportPNG() {
  if (!chart) return;
  const a = document.createElement('a');
  a.href = chart.toBase64Image();
  a.download = `de4000-trends-${Date.now()}.png`;
  a.click();
}

function clearChart() {
  Object.keys(allDatasets).forEach(k => { allDatasets[k].data = []; });
  if (chart) chart.update('quiet');
}

document.addEventListener('DOMContentLoaded', initChart);
