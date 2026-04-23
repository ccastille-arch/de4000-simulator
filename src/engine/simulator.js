'use strict';
// DE-4000 Wellhead Panel Simulation Engine
// Ported from FUXA-Simulator/lib/simulator.ts
// SOO operating states: 0=Ready, 1-7=Startup, 8=Running, 9=Advanced Run
// Priority modes: 0=Gas, 1=Oil (switches when runningWells >= WellHead_Priority_Release)

const { v4: uuid } = require('uuid');

const SOO_PARAMS = {
  WellHead_Priority_Release: 4,
  Flow_Offset_SP: 0.001,
  Flow_Offset_SP_Max_Offset: 0.05,
  Compressor_DSCH_Prs_SP: 800,
  Compressor_DSCH_Prs_Deadband: 3,
  WellHead_PID_Min: 50,
  WellHead_PID_Flow_Release: 0.1,
  Flow_Status_Percent_Deadband: 3,
  Comms_Lose_Preset_Percent: 50,
  Suction_Header_Target_Pressure: 20,
};

const STATE_NAMES = {
  0: 'Ready to Start', 1: 'Pre-Start', 2: 'Startup', 3: 'Warm-up',
  4: 'Load', 5: 'Stabilize', 6: 'Loaded', 7: 'Run', 8: 'Running', 9: 'Advanced Run',
};

const BASE_WH = [
  { unitId: 'WH-01', flow: 487.3, gasP: 1247, oilP: 312, temp: 94, sp: 490, ydFlow: 478.2, gasPri: 1, oilPri: 1 },
  { unitId: 'WH-02', flow: 412.8, gasP: 1183, oilP: 298, temp: 91, sp: 415, ydFlow: 401.4, gasPri: 2, oilPri: 3 },
  { unitId: 'WH-03', flow: 523.1, gasP: 1318, oilP: 335, temp: 97, sp: 525, ydFlow: 511.8, gasPri: 3, oilPri: 2 },
  { unitId: 'WH-04', flow: 391.5, gasP: 1094, oilP: 281, temp: 88, sp: 395, ydFlow: 383.7, gasPri: 4, oilPri: 5 },
  { unitId: 'WH-05', flow: 456.2, gasP: 1267, oilP: 318, temp: 93, sp: 460, ydFlow: 445.9, gasPri: 5, oilPri: 4 },
  { unitId: 'WH-06', flow: 378.4, gasP: 1048, oilP: 267, temp: 86, sp: 380, ydFlow: 368.2, gasPri: 6, oilPri: 7 },
  { unitId: 'WH-07', flow: 501.7, gasP: 1302, oilP: 329, temp: 95, sp: 505, ydFlow: 492.6, gasPri: 7, oilPri: 6 },
  { unitId: 'WH-08', flow: 435.9, gasP: 1178, oilP: 294, temp: 90, sp: 440, ydFlow: 425.4, gasPri: 8, oilPri: 9 },
  { unitId: 'WH-09', flow: 468.3, gasP: 1243, oilP: 308, temp: 92, sp: 470, ydFlow: 459.8, gasPri: 9, oilPri: 8 },
  { unitId: 'WH-10', flow: 342.6, gasP: 983,  oilP: 252, temp: 84, sp: 345, ydFlow: 331.5, gasPri: 10, oilPri: 10 },
];

const BASE_COMP = [
  { unitId: 'COMP-01', sp: 1250, max: 1500, cap: 83, dschPrs: 795, suctPrs: 18 },
  { unitId: 'COMP-02', sp: 1180, max: 1500, cap: 79, dschPrs: 788, suctPrs: 19 },
  { unitId: 'COMP-03', sp: 1320, max: 1500, cap: 88, dschPrs: 802, suctPrs: 17 },
  { unitId: 'COMP-04', sp: 890,  max: 1500, cap: 59, dschPrs: 0,   suctPrs: 0  },
];

function jitter(val, pct = 0.01) {
  return val * (1 + (Math.random() - 0.5) * 2 * pct);
}

function fmt(val, digits = 1) {
  return Number(val).toFixed(digits);
}

function initState(config) {
  const pidMin = config?.wellheadPidMin ?? [];
  const compDschSP = config?.compDschPrsSP ?? SOO_PARAMS.Compressor_DSCH_Prs_SP;

  const wellheads = BASE_WH.map((b, i) => ({
    id: i + 1,
    unitId: b.unitId,
    localFlow: b.flow,
    actualFlow: b.flow * 0.988,
    controlledFlow: b.sp,
    gasPress: b.gasP,
    oilPress: b.oilP,
    temp: b.temp,
    plcSetpoint: b.sp,
    yesterdayFlow: b.ydFlow,
    manAuto: 0,
    status: i < 9 ? 'online' : 'comms_fault',
    flowStatus: i < 9 ? 'GOOD' : 'UNKNOWN',
    gasPriority: b.gasPri,
    oilPriority: b.oilPri,
    pidOutput: 72 + Math.random() * 20,
    choke: 72 + Math.random() * 20,
    enabled: i < 9,
    commLoss: i === 9,
    operatingState: i < 9 ? 8 : 0,
  }));

  const compressors = BASE_COMP.map((b, i) => ({
    id: i + 1,
    unitId: b.unitId,
    desiredFlow: b.sp,
    actualFlow: i < 3 ? b.sp * 0.97 : 0,
    maxFlow: b.max,
    capacity: i < 3 ? b.cap : 0,
    dischargePressure: i < 3 ? b.dschPrs : 0,
    suctionPressure: i < 3 ? b.suctPrs : 0,
    status: i < 3 ? 'running' : 'stopped',
    panelStatus: i < 3 ? 8 : 0,
    flowSP: b.sp,
    autoStartAllowed: i < 3,
  }));

  const totalCompFlow = compressors.reduce((s, c) => s + c.actualFlow, 0);
  const totalWhFlow = wellheads.filter(w => w.enabled).reduce((s, w) => s + w.actualFlow, 0);
  const maxCap = compressors.filter(c => c.status === 'running').reduce((s, c) => s + c.maxFlow, 0);

  return {
    wellheads,
    compressors,
    totalCompFlow,
    totalWhFlow,
    compWithOffset: totalCompFlow * 1.018,
    flowOffset: totalCompFlow * 0.018,
    whFlowPercent: maxCap > 0 ? Math.min((totalWhFlow / maxCap) * 100, 100) : 0,
    compCapacityPercent: compressors[0]?.capacity ?? 0,
    compCapacityPercent2: compressors[1]?.capacity ?? 0,
    priorityMode: 0,
    systemState: 8,
    dischargePressureOverride: false,
    commLossOverride: false,
    timestamp: new Date(),
    panelStatus: 'RUNNING',
    alarms: [],
    suctionHeaderPressure: 19.2,
    staggeringActive: false,
    remoteFlowControl: true,
    customerRemote: false,
    equivalenceFault: false,
    localEstop: false,
  };
}

function tickState(prev, config) {
  const now = new Date();
  const alarms = [];
  const pidMinArr = config?.wellheadPidMin ?? [];
  const compDschSP = config?.compDschPrsSP ?? SOO_PARAMS.Compressor_DSCH_Prs_SP;
  const compDschDB = config?.compDschPrsDeadband ?? SOO_PARAMS.Compressor_DSCH_Prs_Deadband;
  const priorityRelease = config?.wellheadPriorityRelease ?? SOO_PARAMS.WellHead_Priority_Release;

  const wellheads = prev.wellheads.map((w, i) => {
    const b = BASE_WH[i];
    const online = w.status === 'online';
    const pidMin = pidMinArr[i] ?? SOO_PARAMS.WellHead_PID_Min;

    const minFlow = w.plcSetpoint * (1 - SOO_PARAMS.Flow_Status_Percent_Deadband / 100);
    const actualFlow = online ? Math.max(0, jitter(b.flow * 0.988, 0.015)) : 0;
    const flowStatus = online ? (actualFlow >= minFlow ? 'GOOD' : 'BAD') : 'UNKNOWN';

    if (flowStatus === 'BAD' && online) {
      alarms.push({
        id: `flow_bad_${i}_${now.getTime()}`,
        severity: 'warning',
        message: `${w.unitId}: Flow BAD (${fmt(actualFlow)} < ${fmt(minFlow)} MSCFD)`,
        timestamp: now,
        active: true,
      });
    }

    const pidOutput = online
      ? Math.min(100, Math.max(pidMin, jitter(72 + i * 2, 0.02)))
      : 0;
    const choke = w.manAuto === 1 ? w.choke : pidOutput;

    return {
      ...w,
      localFlow: online ? Math.max(0, jitter(b.flow, 0.012)) : 0,
      actualFlow,
      controlledFlow: online ? Math.max(0, jitter(b.sp, 0.005)) : 0,
      gasPress: online ? Math.max(0, jitter(b.gasP, 0.01)) : 0,
      oilPress: online ? Math.max(0, jitter(b.oilP, 0.01)) : 0,
      temp: online ? Math.max(60, jitter(b.temp, 0.008)) : 0,
      pidOutput,
      choke,
      flowStatus,
    };
  });

  const compressors = prev.compressors.map((c, i) => {
    const b = BASE_COMP[i];
    const running = c.status === 'running';

    const dischargePressure = running ? Math.max(0, jitter(b.dschPrs, 0.02)) : 0;
    const suctionPressure = running ? Math.max(0, jitter(b.suctPrs, 0.03)) : 0;

    if (running && dischargePressure > compDschSP * (1 + compDschDB / 100)) {
      alarms.push({
        id: `dsch_${i}_${now.getTime()}`,
        severity: 'warning',
        message: `${c.unitId}: High Discharge Pressure (${fmt(dischargePressure, 0)} PSI)`,
        timestamp: now,
        active: true,
      });
    }

    return {
      ...c,
      actualFlow: running ? Math.max(0, jitter(b.sp * 0.97, 0.02)) : 0,
      capacity: running ? Math.min(100, jitter(b.cap, 0.02)) : 0,
      dischargePressure,
      suctionPressure,
    };
  });

  const runningWells = wellheads.filter(w => w.enabled && w.status === 'online').length;
  const priorityMode = runningWells >= priorityRelease ? 1 : 0;

  const totalCompFlow = compressors.reduce((s, c) => s + c.actualFlow, 0);
  const totalWhFlow = wellheads.filter(w => w.enabled).reduce((s, w) => s + w.actualFlow, 0);
  const maxCap = compressors.filter(c => c.status === 'running').reduce((s, c) => s + c.maxFlow, 0);

  let flowOffset = prev.flowOffset;
  const flowDiff = totalWhFlow - totalCompFlow;
  if (Math.abs(flowDiff) > totalCompFlow * SOO_PARAMS.Flow_Offset_SP) {
    const adj = flowDiff > 0 ? SOO_PARAMS.Flow_Offset_SP : -SOO_PARAMS.Flow_Offset_SP;
    const maxOff = totalCompFlow * SOO_PARAMS.Flow_Offset_SP_Max_Offset;
    flowOffset = Math.max(-maxOff, Math.min(maxOff, flowOffset + adj));
  }

  const suctionHeaderPressure = Math.max(0, jitter(SOO_PARAMS.Suction_Header_Target_Pressure, 0.05));
  const dischargePressureOverride = compressors.some(c => c.status === 'running' && c.dischargePressure > compDschSP * 1.03);
  const commLossOverride = wellheads.some(w => w.commLoss && w.enabled);

  const panelStatus = commLossOverride ? 'COMM FAULT' : alarms.length > 0 ? 'ALARM' : 'RUNNING';

  return {
    wellheads,
    compressors,
    totalCompFlow,
    totalWhFlow,
    compWithOffset: totalCompFlow + flowOffset,
    flowOffset,
    whFlowPercent: maxCap > 0 ? Math.min((totalWhFlow / maxCap) * 100, 100) : 0,
    compCapacityPercent: compressors[0]?.capacity ?? 0,
    compCapacityPercent2: compressors[1]?.capacity ?? 0,
    priorityMode,
    systemState: prev.systemState,
    dischargePressureOverride,
    commLossOverride,
    timestamp: now,
    panelStatus,
    alarms,
    suctionHeaderPressure,
    staggeringActive: false,
    remoteFlowControl: prev.remoteFlowControl,
    customerRemote: prev.customerRemote,
    equivalenceFault: dischargePressureOverride,
    localEstop: prev.localEstop,
  };
}

module.exports = { initState, tickState, STATE_NAMES, fmt, SOO_PARAMS };
