'use strict';

function parseDe4kConfig(jsonString) {
  const raw = typeof jsonString === 'string' ? JSON.parse(jsonString) : jsonString;
  const gbl = raw.gbl || {};

  const g = (key, fallback = 0) => {
    const v = gbl[key];
    return v !== undefined ? parseFloat(v) : fallback;
  };

  const wellheadPidMin         = Array.from({ length: 10 }, (_, i) => g(`p_WellHead_${i + 1}_PID_Min`, 50));
  const wellheadCommsLosePreset = Array.from({ length: 10 }, (_, i) => g(`p_WellHead_${i + 1}_Comms_Lose_Preset_Percent`, 75));
  const wellheadPidFlowRelease = Array.from({ length: 10 }, (_, i) => g(`p_WellHead_${i + 1}_PID_Flow_Release`, 0.001));
  const wellheadFlowDeadband  = Array.from({ length: 10 }, (_, i) => g(`p_WellHead_${i + 1}_FLow_Status_Percent_Deadband`, 3));

  const pids = Array.from({ length: 10 }, (_, i) => {
    const n = i + 1;
    return {
      id:       n,
      pFactor:  g(`PID${n}PFactor`, 1),
      iFactor:  g(`PID${n}IFactor`, 0),
      dFactor:  g(`PID${n}DFactor`, 0),
      deadband: g(`PID${n}Deadband`, 0.002),
      inChan:   g(`PID${n}InChan`, n),
      outChan:  g(`PID${n}OutChan`, n),
      outTerm:  g(`PID${n}OutTerm`, 1),
      sp:       g(`PID${n}Sp`, 0),
      revAct:   gbl[`PID${n}RevAct`] === '1',
      enable:   gbl[`PID${n}Enable`] !== '0',
    };
  });

  let chokeLanes = [];
  try {
    const dbCfg = JSON.parse(raw.dashboardcfg || '{}');
    const page0rows = dbCfg.pages?.[0]?.rows || [];
    chokeLanes = page0rows.slice(0, 5).map((row, i) => ({
      wellId:       i + 1,
      manualPosTag: row[0]?.id?.replace('sgbl:', '') || `WellHead Choke Ctrl ${i + 1}_Manual_POS`,
      modeTag:      row[1]?.id?.replace('sgbl:', '') || `WellHead Choke Ctrl ${i + 1}_Mode`,
      aoTag:        row[2]?.id || `t${i < 4 ? 1 : 2}:ao${i < 4 ? i + 1 : 1}`,
      pidSpTag:     row[3]?.id?.replace('sgbl:', '') || `PID${i + 1}Sp`,
    }));
  } catch (_) {}

  return {
    params: {
      wellheadPidMin,
      wellheadCommsLosePreset,
      wellheadPidFlowRelease,
      wellheadFlowDeadband,
      flowOffsetSP:            g('p_Flow_Offset_SP', 0.5),
      flowOffsetMaxOffset:     g('p_Flow_Offset_SP_Max_Offset', 0.05),
      compDschPrsSP:           g('p_Compressor_DSCH_Prs_SP', 800),
      compDschPrsDeadband:     g('p_Compressor_DSCH_Prs_Deadband', 3),
      wellheadPriorityRelease: g('p_WellHead_Priority_Release', 4),
      suctionHeaderTargetPrs:  g('p_Suction_Header_Target_Setpoint_Prs', 100),
      pids,
      chokeLanes,
      networkAddr: gbl['NetworkAddr'] || '',
      modbusAddr:  gbl['ModbusAddr'] || '1',
      ctlVer: gbl['ctlVer'] || '',
      t1Ver:  gbl['t1Ver'] || '',
    },
    rawGbl: gbl,
  };
}

module.exports = { parseDe4kConfig };
