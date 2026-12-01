import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { isEnabled, enable, disable } from '@tauri-apps/plugin-autostart';

const els = {
  dot: document.getElementById('status-dot'),
  version: document.getElementById('version-pill'),
  statusText: document.getElementById('status-text'),
  stateBadge: document.getElementById('state-badge'),
  machineName: document.getElementById('machine-name'),
  machineId: document.getElementById('machine-id'),
  errorBanner: document.getElementById('error-banner'),
  pairingCard: document.getElementById('pairing-card'),
  pairCode: document.getElementById('pair-code'),
  btnPair: document.getElementById('btn-pair'),
  btnOpenMc: document.getElementById('btn-open-mc'),
  btnOpenApp: document.getElementById('btn-open-app'),
  btnTogglePause: document.getElementById('btn-toggle-pause'),
  btnRestart: document.getElementById('btn-restart'),
  toggleAutostart: document.getElementById('toggle-autostart'),
  updateStatus: document.getElementById('update-status'),
  inputAppUrl: document.getElementById('input-app-url'),
  inputGatewayUrl: document.getElementById('input-gateway-url'),
  btnSaveConfig: document.getElementById('btn-save-config'),
  btnUnpair: document.getElementById('btn-unpair'),
};

let currentStatus = null;

function renderStatus(status) {
  currentStatus = status;
  if (!status) return;

  els.version.textContent = `v${status.agentVersion || '2.0.0'}`;
  els.machineName.textContent = status.machineName || 'This Computer';
  els.machineId.textContent = status.machineId || 'Not paired';

  if (status.appUrl && !els.inputAppUrl.matches(':focus')) {
    els.inputAppUrl.value = status.appUrl;
  }
  if (status.gatewayUrl && !els.inputGatewayUrl.matches(':focus')) {
    els.inputGatewayUrl.value = status.gatewayUrl;
  }

  const state = status.state || 'disconnected';
  els.dot.className = 'brand-dot';
  els.stateBadge.className = 'state-badge';

  if (state === 'connected') {
    els.dot.classList.add('connected');
    els.stateBadge.classList.add('connected');
    els.stateBadge.textContent = 'CONNECTED';
    els.statusText.textContent = 'Connected to Wakeup Cloud';
  } else if (state === 'connecting') {
    els.stateBadge.textContent = 'CONNECTING';
    els.statusText.textContent = 'Connecting to gateway...';
  } else if (state === 'paused') {
    els.stateBadge.textContent = 'PAUSED';
    els.statusText.textContent = 'Connection paused';
  } else if (state === 'unpaired') {
    els.stateBadge.textContent = 'NOT PAIRED';
    els.statusText.textContent = 'Pair this computer to begin';
  } else {
    els.dot.classList.add('error');
    els.stateBadge.classList.add('error');
    els.stateBadge.textContent = 'OFFLINE';
    els.statusText.textContent = 'Companion disconnected';
  }

  if (status.lastError) {
    els.errorBanner.textContent = status.lastError;
    els.errorBanner.classList.remove('hidden');
  } else {
    els.errorBanner.classList.add('hidden');
  }

  const paired = Boolean(status.paired);
  els.btnPair.classList.toggle('hidden', paired);
  els.btnOpenMc.classList.toggle('hidden', !paired);
  els.btnTogglePause.classList.toggle('hidden', !paired);
  els.btnUnpair.classList.toggle('hidden', !paired);

  if (paired) {
    els.pairingCard.classList.add('hidden');
    els.btnTogglePause.textContent = status.paused ? 'Resume Connection' : 'Pause Connection';
  }
}

async function refreshStatus() {
  try {
    const status = await invoke('get_companion_status');
    renderStatus(status);
  } catch (err) {
    els.statusText.textContent = 'Starting Wakeup Companion...';
    els.errorBanner.textContent = String(err);
    els.errorBanner.classList.remove('hidden');
  }
}

async function syncAutostartToggle() {
  try {
    els.toggleAutostart.checked = await isEnabled();
  } catch {
    els.toggleAutostart.checked = false;
  }
}

els.btnPair.addEventListener('click', async () => {
  els.btnPair.disabled = true;
  try {
    const res = await invoke('pair_computer');
    els.pairCode.textContent = res.code;
    els.pairingCard.classList.remove('hidden');
  } catch (err) {
    els.errorBanner.textContent = String(err);
    els.errorBanner.classList.remove('hidden');
  } finally {
    els.btnPair.disabled = false;
  }
});

els.btnOpenMc.addEventListener('click', () => invoke('open_machine_control'));
els.btnOpenApp.addEventListener('click', () => invoke('open_dashboard'));

els.btnTogglePause.addEventListener('click', async () => {
  if (!currentStatus) return;
  if (currentStatus.paused) {
    await invoke('resume_companion');
  } else {
    await invoke('pause_companion');
  }
  await refreshStatus();
});

els.btnRestart.addEventListener('click', async () => {
  els.btnRestart.disabled = true;
  try {
    await invoke('restart_companion');
  } finally {
    setTimeout(() => {
      els.btnRestart.disabled = false;
      refreshStatus();
    }, 1000);
  }
});

els.toggleAutostart.addEventListener('change', async () => {
  if (els.toggleAutostart.checked) {
    await enable();
  } else {
    await disable();
  }
});

els.btnSaveConfig.addEventListener('click', async () => {
  await invoke('update_companion_config', {
    appUrl: els.inputAppUrl.value.trim(),
    gatewayUrl: els.inputGatewayUrl.value.trim(),
  });
  await refreshStatus();
});

els.btnUnpair.addEventListener('click', async () => {
  await invoke('unpair_computer');
  await refreshStatus();
});

listen('companion-status', (event) => renderStatus(event.payload));

syncAutostartToggle();
refreshStatus();
setInterval(refreshStatus, 5000);
