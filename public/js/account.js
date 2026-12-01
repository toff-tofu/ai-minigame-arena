import { readSave, setProgressBackup, suspendSaves, useAccountSave } from './store.js';

const signIn = document.getElementById('google-signin');
const signOut = document.getElementById('google-signout');
const summary = document.getElementById('account-summary');
const status = document.getElementById('account-status');
const dialog = document.getElementById('save-conflict');
const PROGRESS_URL = '/api/account/progress';

function showStatus(message) {
  status.textContent = message;
  status.hidden = !message;
}

function describeSave(save) {
  const slots = Array.isArray(save.slots) ? save.slots : [save];
  const vessel = slots[save.activeSlot ?? 0]?.vessel?.name || 'Vessel';
  const xp = Number(save.progress?.xp) || 0;
  const rounds = slots.reduce((total, slot) => total + (Number(slot?.mind?.rounds) || 0), 0);
  const combat = slots.reduce((total, slot) => total + (Number(slot?.mind?.combat) || 0), 0);
  const lessons = combat ? ` · ${combat.toLocaleString()} combat ${combat === 1 ? 'lesson' : 'lessons'}` : '';
  return `${vessel} · ${slots.length} ${slots.length === 1 ? 'vessel' : 'vessels'} · ${xp.toLocaleString()} XP · ${rounds.toLocaleString()} training rounds${lessons}`;
}

function chooseSave(local, remote) {
  dialog.querySelector('[data-save-device]').textContent = describeSave(local);
  dialog.querySelector('[data-save-account]').textContent = describeSave(remote);
  dialog.returnValue = 'later';
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue), { once: true });
  });
}

async function fingerprint(save) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(save));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function restoreProgress(account) {
  const key = useAccountSave(account);
  const baselineKey = key + '.synced';
  let pending;
  let revision;
  let synced;
  let saving = false;
  let retry;

  const device = readSave(key) ?? readSave();
  if (device && !device.pristine) {
    pending = JSON.stringify(device);
    // Keep the imported guest copy available through offline play and reloads.
    try { localStorage.setItem(key, pending); } catch { /* the guest copy is still available */ }
  }

  async function readRemote() {
    const response = await fetch(PROGRESS_URL, {
      headers: { 'X-Relay-Save-Account': account }, signal: AbortSignal.timeout(4000),
    });
    if (response.status === 401 || response.status === 412) {
      stopSync();
      return null;
    }
    if (!response.ok) throw new Error('Could not load account save');
    return response.json();
  }

  async function remember(save, nextRevision) {
    revision = nextRevision;
    synced = save;
    const hash = await fingerprint(save);
    try { localStorage.setItem(baselineKey, hash); } catch { /* storage unavailable */ }
  }

  function stopSync() {
    ended = true;
    setProgressBackup(null);
    showStatus('Sign in again to resume syncing progress.');
  }

  async function upload(save) {
    const headers = { 'Content-Type': 'application/json', 'X-Relay-Save-Account': account };
    if (revision) headers['X-Relay-Save-Revision'] = revision;
    const result = await fetch(PROGRESS_URL, {
      method: 'PUT', headers, body: save, signal: AbortSignal.timeout(8000),
      keepalive: new Blob([save]).size <= 60_000,
    });
    if (result.status === 409) return false;
    if (result.status === 401 || result.status === 412) {
      stopSync();
      return true;
    }
    if (!result.ok) throw new Error('Could not sync progress');
    await remember(save, (await result.json()).revision);
    return true;
  }

  async function reconcile(inGame) {
    const remote = await readRemote();
    if (!remote) return false;
    if (!remote.save) {
      revision = remote.revision;
      return true;
    }
    const cloud = JSON.stringify(remote.save);
    if (pending === cloud) {
      await remember(cloud, remote.revision);
      return true;
    }
    let previous;
    try { previous = localStorage.getItem(baselineKey); } catch { /* storage unavailable */ }
    let deviceSave;
    let changed;
    do {
      deviceSave = pending;
      changed = deviceSave && await fingerprint(deviceSave) !== previous;
    } while (deviceSave !== pending);
    if (changed && deviceSave !== cloud) {
      const choice = await chooseSave(JSON.parse(deviceSave), remote.save);
      if (choice === 'device') {
        revision = remote.revision;
        return true;
      }
      if (choice !== 'account') return false;
    }
    localStorage.setItem(key, cloud);
    if (inGame) suspendSaves();
    pending = cloud;
    await remember(cloud, remote.revision);
    if (inGame) location.reload();
    return true;
  }

  let paused = false;
  let ended = false;
  async function sync(inGame = true) {
    if (saving || paused || ended) return;
    saving = true;
    clearTimeout(retry);
    try {
      if (revision === undefined) paused = !await reconcile(inGame);
      while (!paused && !ended && pending && pending !== synced) {
        if (await upload(pending)) continue;
        // Review the new revision before attempting another write.
        revision = undefined;
        synced = undefined;
        paused = !await reconcile(inGame);
      }
      if (ended) return;
      if (paused) showStatus('Sync paused. Reload this page when you’re ready to choose a save.');
      else if (pending) showStatus('');
    } catch {
      showStatus('Progress could not sync. Skirry will try again.');
      retry = setTimeout(sync, 15_000);
    } finally {
      saving = false;
    }
  }

  setProgressBackup((save) => {
    pending = save;
    void sync();
  });
  window.addEventListener('online', () => void sync());
  await sync(false);
}

export async function initAccount() {
  const page = new URL(location.href);
  if (page.searchParams.get('signin') === 'failed') {
    showStatus('Google sign-in failed. Please try again.');
    page.searchParams.delete('signin');
    history.replaceState(history.state, '', page);
  }

  let session;
  try {
    const response = await fetch('/api/account', { signal: AbortSignal.timeout(2000) });
    if (!response.ok) throw new Error('Could not check account status');
    session = await response.json();
  } catch {
    summary.textContent = 'Could not check sign-in. Reload to try again.';
    return false;
  }

  const { enabled, signedIn, account } = session;
  signIn.hidden = signedIn;
  signOut.hidden = !signedIn;
  if (signedIn) {
    summary.textContent = 'You’re signed in with Google.';
    if (account) await restoreProgress(account);
  } else if (enabled) {
    signIn.href = '/auth/google';
    signIn.removeAttribute('aria-disabled');
  } else {
    summary.textContent = 'Google sign-in is unavailable.';
  }
  return signedIn;
}

signOut.addEventListener('click', async () => {
  signOut.disabled = true;
  try {
    const response = await fetch('/api/account/logout', { method: 'POST' });
    if (!response.ok) throw new Error('Sign-out failed');
    location.reload();
  } catch {
    showStatus('Could not sign out. Please try again.');
    signOut.disabled = false;
  }
});
