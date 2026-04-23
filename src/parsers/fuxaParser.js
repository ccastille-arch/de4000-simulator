'use strict';

function parseFuxaConfig(jsonString) {
  const raw = typeof jsonString === 'string' ? JSON.parse(jsonString) : jsonString;

  const rawTags = {};
  for (const dev of Object.values(raw.devices || {})) {
    for (const tag of Object.values(dev.tags || {})) {
      if (tag.name) rawTags[tag.name.trim()] = tag;
    }
  }

  const wellheads = [];
  for (let i = 1; i <= 10; i++) {
    wellheads.push({
      id: i,
      tags: {
        flow:       rawTags[`wh${i}_flow`]         || null,
        flow_scale: rawTags[`wh${i}_flow_scale`]   || null,
        gasp:       rawTags[`wh${i}_gasp`]         || null,
        oilp:       rawTags[`wh${i}_oilp`]         || null,
        unitID:     rawTags[`wh${i}_unitID`]       || null,
        node:       rawTags[`wh${i}_node`]         || null,
        complete:   rawTags[`wh${i}_complete`]     || null,
        step:       rawTags[`wh${i}_step`]         || null,
        gp_input:   rawTags[`wh${i}_gp_input`]    || null,
        op_input:   rawTags[`wh${i}_op_input`]    || null,
        man_auto:   rawTags[`${i === 1 ? '1st' : i === 2 ? '2nd' : i === 3 ? '3rd' : `${i}th`}_wellhead_man_auto`] || null,
      },
    });
  }

  const compressors = [];
  for (let i = 1; i <= 4; i++) {
    compressors.push({
      id: i,
      tags: {
        status:      rawTags[`comp${i}_status`]    || null,
        Aflow:       rawTags[`comp${i}_Aflow`]     || null,
        Mflow:       rawTags[`comp${i}_Mflow`]     || null,
        flowSP:      rawTags[`Comp${i}_Flow_SP`]   || null,
        currentFlow: rawTags[`Compressor${i}_current_flow_rate`] || null,
        panelStatus: rawTags[`Compressor #${i} Panel Status`]    || null,
      },
    });
  }

  const controlTags = {
    compPercent:   rawTags['Comp_percent']   || null,
    compPercent2:  rawTags['Comp_percent2']  || null,
    totalCompFlow: rawTags['totalcompFLOW']  || null,
    totalWhFlow:   rawTags['totalwhFLOW']    || null,
    screenControl: rawTags['screen_control'] || null,
    compCount:     rawTags['compressor_count'] || null,
    maxComp:       rawTags['max_comp']       || null,
  };

  const viewNames = Object.values(raw.views || {}).map(v => v.name).filter(Boolean);

  return { wellheads, compressors, controlTags, viewNames, rawTags };
}

module.exports = { parseFuxaConfig };
