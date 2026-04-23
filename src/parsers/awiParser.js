'use strict';
const XLSX = require('xlsx');
const path = require('path');

const DEFAULT_AWI_PATH = process.env.AWI_REGISTERS_PATH ||
  path.join('C:\\Users\\ccastille\\Desktop\\Wellhead SCADA AWI Registers.xlsx');

function parseAwiRegisters(filePath) {
  try {
    const fp = filePath || DEFAULT_AWI_PATH;
    const wb = XLSX.readFile(fp);
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

    const registers = [];
    for (let i = 1; i < rows.length; i++) {
      const [address, name, description, type, access] = rows[i];
      if (!address && !name) continue;
      registers.push({
        address:     String(address).trim(),
        name:        String(name).trim(),
        description: String(description || '').trim(),
        type:        String(type || '').trim(),
        access:      String(access || '').trim(),
      });
    }
    return registers;
  } catch (err) {
    console.warn('[AWI Parser] Could not load registers:', err.message);
    return [];
  }
}

module.exports = { parseAwiRegisters };
