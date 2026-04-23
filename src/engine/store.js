'use strict';
const { EventEmitter } = require('events');
const { initState, tickState } = require('./simulator');

class SimStore extends EventEmitter {
  constructor() {
    super();
    this.state = initState();
    this.config = null;
    this.events = [];
    this.registers = [];
    this._interval = null;
    this._running = false;
  }

  start(intervalMs = 2000) {
    if (this._interval) return;
    this._running = true;
    this._interval = setInterval(() => {
      this.state = tickState(this.state, this.config);
      for (const a of this.state.alarms) {
        if (!this.events.find(e => e.id === a.id)) {
          this.events.unshift({
            id: a.id,
            timestamp: a.timestamp.toISOString(),
            state: this.state.panelStatus,
            category: a.severity,
            detail: a.message,
          });
        }
      }
      if (this.events.length > 500) this.events.length = 500;
      this.emit('tick', this.state, this.events);
    }, intervalMs);
  }

  stop() {
    clearInterval(this._interval);
    this._interval = null;
    this._running = false;
  }

  reset() {
    this.state = initState(this.config);
    this.events = [];
  }

  isRunning() {
    return this._running;
  }

  loadConfig(fuxaParsed, de4kParsed) {
    this.config = de4kParsed?.params ?? null;
    if (fuxaParsed?.wellheads) {
      // Update unit IDs from FUXA JSON init values
      fuxaParsed.wellheads.forEach((wh, i) => {
        const unitTag = wh.tags?.unitID;
        if (unitTag?.init && this.state.wellheads[i]) {
          this.state.wellheads[i].unitId = String(unitTag.init).trim() || this.state.wellheads[i].unitId;
        }
      });
    }
    this.state = initState(this.config);
    this.events = [];
  }

  getSnapshot() {
    return {
      state: this.state,
      events: this.events.slice(0, 100),
    };
  }
}

const singleton = new SimStore();
singleton.SimStore = SimStore;

module.exports = singleton;
