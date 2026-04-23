'use strict';

const CHART_OPTS = {
  responsive: true, maintainAspectRatio: false, animation: false,
  plugins: { legend: { labels: { color: '#888', font: { size: 10 }, boxWidth: 10 } } },
  scales: {
    x: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#666', maxTicksLimit: 6 } },
    y: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#666' } },
  },
};

const MAX = 30;
const history = { whFlow: [], compFlow: [], alarms: [], ts: [] };

let chartFlow, chartCapacity, chartStatus, chartAlarms;

function makeChart(id, cfg) {
  const ctx = document.getElementById(id);
  if (!ctx) return null;
  return new Chart(ctx, cfg);
}

function initAnalytics() {
  chartFlow = makeChart('chartFlow', {
    type: 'line', data: {
      datasets: [
        { label: 'WH Flow', data: [], borderColor: '#00b050', borderWidth: 1.5, pointRadius: 0, tension: 0.3 },
        { label: 'Comp Flow', data: [], borderColor: '#4488ff', borderWidth: 1.5, pointRadius: 0, tension: 0.3 },
      ],
    }, options: { ...CHART_OPTS, scales: { ...CHART_OPTS.scales, x: { ...CHART_OPTS.scales.x, type: 'time', time: { unit: 'second', displayFormats: { second: 'HH:mm:ss' } } } } }
  });

  chartCapacity = makeChart('chartCapacity', {
    type: 'bar', data: {
      labels: ['COMP-01','COMP-02','COMP-03','COMP-04'],
      datasets: [{ label: 'Capacity %', data: [0,0,0,0], backgroundColor: ['#00b050','#4488ff','#ffaa00','#cc4444'], borderWidth: 0 }],
    }, options: { ...CHART_OPTS, scales: { ...CHART_OPTS.scales, x: { ticks: { color: '#888' } }, y: { ...CHART_OPTS.scales.y, max: 100 } } }
  });

  chartStatus = makeChart('chartStatus', {
    type: 'doughnut', data: {
      labels: ['Online','Alarm','Comms Fault','Offline'],
      datasets: [{ data: [0,0,0,0], backgroundColor: ['#00b050','#cc0000','#ffaa00','#444'], borderWidth: 0 }],
    }, options: { responsive: true, maintainAspectRatio: false, animation: false, plugins: { legend: { labels: { color: '#888', font: { size: 10 } } } } }
  });

  chartAlarms = makeChart('chartAlarms', {
    type: 'line', data: {
      datasets: [{ label: 'Active Alarms', data: [], borderColor: '#cc0000', borderWidth: 1.5, pointRadius: 0, fill: true, backgroundColor: 'rgba(204,0,0,0.1)', tension: 0.3 }],
    }, options: { ...CHART_OPTS, scales: { ...CHART_OPTS.scales, x: { ...CHART_OPTS.scales.x, type: 'time', time: { unit: 'second', displayFormats: { second: 'HH:mm:ss' } } } } }
  });
}

const socket = io();
window.socket = socket;

socket.on('tick', ({ state, events }) => {
  if (!state) return;
  const now = new Date();

  if (chartFlow) {
    const add = (ds, x, y) => { ds.data.push({ x, y }); if (ds.data.length > MAX) ds.data.shift(); };
    add(chartFlow.data.datasets[0], now, state.totalWhFlow);
    add(chartFlow.data.datasets[1], now, state.totalCompFlow);
    chartFlow.update('quiet');
  }

  if (chartCapacity && state.compressors) {
    chartCapacity.data.datasets[0].data = state.compressors.map(c => c.capacity.toFixed(1));
    chartCapacity.update('quiet');
  }

  if (chartStatus && state.wellheads) {
    const counts = { online: 0, alarm: 0, comms_fault: 0, offline: 0 };
    state.wellheads.forEach(w => { if (counts[w.status] !== undefined) counts[w.status]++; });
    chartStatus.data.datasets[0].data = [counts.online, counts.alarm, counts.comms_fault, counts.offline];
    chartStatus.update('quiet');
  }

  if (chartAlarms) {
    const ds = chartAlarms.data.datasets[0];
    ds.data.push({ x: now, y: (state.alarms || []).length });
    if (ds.data.length > MAX) ds.data.shift();
    chartAlarms.update('quiet');
  }
});

document.addEventListener('DOMContentLoaded', initAnalytics);
