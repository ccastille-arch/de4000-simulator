'use strict';

// Timestamp updater
function updateTimestamp() {
  const el = document.getElementById('topbarTs');
  if (el) el.textContent = new Date().toLocaleTimeString();
}
setInterval(updateTimestamp, 1000);
updateTimestamp();

// Emit socket command
function simCmd(cmd) {
  if (window.socket) window.socket.emit('cmd:' + cmd);
}

// Auto-dismiss flash after 5s
(function () {
  const flash = document.getElementById('flashMsg');
  if (flash) setTimeout(() => flash.remove(), 5000);
})();
