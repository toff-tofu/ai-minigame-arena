import { SAVE_KEY, setAccountSave, setGuestSave, suspendSaves } from './store.js';
import { openAccountCache } from './account-cache.js';
import { openGuestSave, readGuestSave } from './guest-save.js';
import { normalizeSaveXp, saveSlots, wouldLoseProgress } from './save-progress.js';

const signIn = document.getElementById('google-signin');
const signOut = document.getElementById('google-signout');
const summary = document.getElementById('account-summary');
const status = document.getElementById('account-status');
const dialog = document.getElementById('save-conflict');
const syncStatus = document.getElementById('progress-sync-status');
const syncButton = document.getElementById('progress-sync');
const PROGRESS_URL = '/api/account/progress';
const CHECK_INTERVAL = 30_000;
// Training changes the save every few seconds, and each upload carries every
// mind in it. This device keeps each change at once. The account gets the
// latest one this often, and whenever the page is hidden.
const UPLOAD_GAP = 120_000;
const SESSION_TIMEOUT = 10_000;
const SESSION_RETRIES = [1000, 3000];

function showStatus(message) {
  status.textContent = message;
  status.hidden = !message;
}

function describeSave(save) {
  const slots = saveSlots(save);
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
  const key = `${SAVE_KEY}.${account}`;
  const baselineKey = key + '.synced';
  const parentKey = key + '.parent';
  const cache = await openAccountCache();
  let cached;
  let localWrite;
  let pending;
  let revision;
  let synced;
  let running;
  let retry;
  let waiting = 0;
  let uploadedAt = -Infinity;
  let urgent = false;
  // The account save that this page's progress continues from, as a fingerprint.
  let parent = null;
  let paused = false;
  let ended = false;
  let flushGame;
  let applyLevel40;
  let level40GrantAvailable = false;
  let canReload;
  let checking = false;

  function cacheSave(save) {
    if (cached === save) return localWrite;
    cached = save;
    localWrite = cache.write(key, save).then(() => true, () => {
      if (cached === save) cached = undefined;
      return false;
    });
    void noteParent(save);
    return localWrite;
  }

  // Naming the save as well means another tab's save can't borrow this parent.
  async function noteParent(save) {
    const from = parent;
    if (!from) return;
    try {
      const hash = await fingerprint(save);
      if (cached === save && parent === from) await cache.write(parentKey, JSON.stringify({ save: hash, parent: from }));
    } catch { /* storage unavailable */ }
  }

  let device;
  try { device = JSON.parse(await cache.read(key)); } catch { /* unreadable copy */ }
  let hasAccountCopy = Boolean(device);
  device ??= await readGuestSave(cache);
  if (hasAccountCopy) {
    try {
      const noted = JSON.parse(await cache.read(parentKey));
      if (noted && noted.save === await fingerprint(JSON.stringify(device))) parent = noted.parent;
    } catch { /* no parent on record */ }
  }
  let startingSave = normalizeSaveXp(device);
  const normalizedDevice = device && startingSave !== device ? JSON.stringify(startingSave) : null;
  if (startingSave && !startingSave.pristine) {
    pending = normalizedDevice ?? JSON.stringify(startingSave);
    if (hasAccountCopy && startingSave !== device) {
      void cacheSave(pending);
    } else {
      cached = pending;
      localWrite = hasAccountCopy
        ? Promise.resolve(true)
        : cache.write(key, pending, { ifMissing: true }).then(() => true, () => false);
    }
  }

  async function readRemote() {
    const response = await fetch(PROGRESS_URL, {
      headers: { 'X-Relay-Save-Account': account }, signal: AbortSignal.timeout(30_000),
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
    hasAccountCopy = true;
    const hash = await fingerprint(save);
    parent = hash;
    try { await cache.write(baselineKey, hash); } catch { /* storage unavailable */ }
    if (cached && cached !== save) void noteParent(cached);
  }

  function stopSync() {
    ended = true;
    showStatus('Sign in again to resume syncing progress.');
    syncStatus.textContent = 'Sign in again to sync.';
    syncButton.disabled = true;
  }

  async function upload(save) {
    const headers = { 'Content-Type': 'application/json', 'X-Relay-Save-Account': account };
    if (revision) headers['X-Relay-Save-Revision'] = revision;
    const result = await fetch(PROGRESS_URL, {
      method: 'PUT', headers, body: save, signal: AbortSignal.timeout(60_000),
      keepalive: save.length <= 60_000 && new Blob([save]).size <= 60_000,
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
    level40GrantAvailable = remote.level40GrantAvailable === true;
    if (!remote.save) {
      revision = remote.revision;
      if (inGame && level40GrantAvailable) applyLevel40?.();
      return true;
    }
    const cloud = JSON.stringify(remote.save);
    const previous = await cache.read(baselineKey);
    for (;;) {
      if (inGame) flushGame?.();
      const deviceSave = pending;
      if (deviceSave === cloud) {
        await remember(cloud, remote.revision);
        return true;
      }
      const local = deviceSave && JSON.parse(deviceSave);
      // Recover progress still on the original device if a less advanced
      // copy was already synced to the account.
      if (hasAccountCopy && wouldLoseProgress(remote.save, local)) {
        revision = remote.revision;
        return true;
      }
      // Lowering legacy XP is a migration, even when the cached save was already synced.
      const comparedSave = deviceSave === normalizedDevice && device ? JSON.stringify(device) : deviceSave;
      const changed = local && !wouldLoseProgress(local, remote.save) && await fingerprint(comparedSave) !== previous;
      if (deviceSave !== pending) continue;
      // Nobody has touched the account save since this device's progress
      // continued from it, so there is nothing to choose between.
      if (changed && parent && parent === await fingerprint(cloud)) {
        revision = remote.revision;
        return true;
      }
      if (changed) {
        const choice = await chooseSave(local, remote.save);
        if (choice !== 'device' && choice !== 'account') return false;
        if (deviceSave !== pending) continue;
        if (choice === 'device') {
          revision = remote.revision;
          return true;
        }
      }
      const stored = await cacheSave(cloud);
      if (deviceSave !== pending) continue;
      if (inGame && !stored) throw new Error('Could not store the account save on this device');
      if (inGame) suspendSaves();
      else startingSave = remote.save;
      pending = cloud;
      await remember(cloud, remote.revision);
      if (inGame) location.reload();
      return true;
    }
  }

  async function runSync(inGame) {
    if (revision !== undefined && pending === synced) return;
    clearTimeout(retry);
    clearTimeout(waiting);
    waiting = 0;
    syncStatus.textContent = 'Syncing progress…';
    try {
      if (revision === undefined) paused = !await reconcile(inGame);
      while (!paused && !ended && pending && pending !== synced) {
        uploadedAt = Date.now();
        urgent = false;
        if (await upload(pending)) {
          if (urgent) continue;
          break;
        }
        // Review the new revision before attempting another write.
        revision = undefined;
        synced = undefined;
        paused = !await reconcile(inGame);
      }
      if (ended) return;
      if (paused) {
        syncStatus.textContent = 'Sync paused. Select Sync now to choose a save.';
        showStatus('Progress sync is paused. You can resume it from the Account tab.');
      } else {
        if (pending !== synced) {
          syncLater();
          syncStatus.textContent = 'Progress saved on this device. It syncs to your Google account every two minutes, and when you leave the page.';
        } else syncStatus.textContent = synced ? 'Progress synced to your Google account.' : 'Your progress will sync here as you play.';
        showStatus('');
      }
    } catch {
      syncStatus.textContent = 'Sync failed. Skirry will try again.';
      showStatus('Progress could not sync. Skirry will try again.');
      retry = setTimeout(sync, 15_000);
    }
  }

  function syncLater() {
    if (waiting) return;
    waiting = setTimeout(() => { waiting = 0; void sync(); }, Math.max(0, uploadedAt + UPLOAD_GAP - Date.now()));
  }

  // Uploads the latest save without waiting, even if an older one is on its way.
  function syncNow() {
    urgent = true;
    return sync();
  }

  function sync(inGame = true) {
    if (!running && !paused && !ended) {
      running = Promise.resolve().then(() => runSync(inGame)).finally(() => { running = null; });
    }
    return running;
  }

  async function checkForUpdates() {
    if (checking || running || ended || paused || revision === undefined || pending !== synced || !canReload?.()) return;
    const currentRevision = revision;
    checking = true;
    try {
      const response = await fetch(PROGRESS_URL, {
        method: 'HEAD', headers: { 'X-Relay-Save-Account': account }, signal: AbortSignal.timeout(4000),
      });
      if (response.status === 401 || response.status === 412) {
        stopSync();
        return;
      }
      const latest = response.headers.get('X-Relay-Save-Revision');
      if (!response.ok || !latest || latest === currentRevision) return;
      if (running || ended || paused || revision !== currentRevision || !canReload()) return;
      // Capture changes that haven't reached the debounced save yet. If there
      // are any, let the normal revision check handle the two versions.
      flushGame();
      if (pending !== synced) return;
      suspendSaves();
      location.reload();
    } catch {
      // The next focus or periodic check can try again.
    } finally {
      checking = false;
    }
  }

  setAccountSave((save, pristine) => {
    if (pristine) {
      // A tab with a starter must leave another tab's progress cache intact.
      void cache.write(key, save, { ifMissing: true }).catch(() => {});
      return;
    }
    void cacheSave(save);
    if (save !== pending) {
      pending = save;
      if (running) return;
      if (Date.now() - uploadedAt >= UPLOAD_GAP) void sync();
      else syncLater();
    }
  });
  window.addEventListener('online', async () => {
    await syncNow();
    void checkForUpdates();
  });
  await sync(false);
  return {
    save: startingSave,
    level40GrantAvailable,
    refresh: checkForUpdates,
    connect(flush, canRefresh, grantLevel40) {
      flushGame = flush;
      applyLevel40 = grantLevel40;
      canReload = () => !document.hidden && canRefresh() && !signOut.disabled;
      window.addEventListener('focus', checkForUpdates);
      document.addEventListener('visibilitychange', checkForUpdates);
      setInterval(checkForUpdates, CHECK_INTERVAL);
      const leaving = () => { flush(); void syncNow(); };
      window.addEventListener('pagehide', leaving);
      document.addEventListener('visibilitychange', () => { if (document.hidden) leaving(); });
      syncButton.hidden = false;
      syncButton.addEventListener('click', async () => {
        syncButton.disabled = true;
        await running;
        if (ended) return;
        revision = undefined;
        paused = false;
        flush();
        await syncNow();
        syncButton.disabled = ended;
      });

      signOut.addEventListener('click', async () => {
        signOut.disabled = true;
        try {
          flush();
          await syncNow();
          if (!await localWrite && pending && pending !== synced) {
            showStatus('Your latest progress could not be saved. Try syncing again before logging out.');
            return;
          }
          const response = await fetch('/api/account/logout', { method: 'POST', signal: AbortSignal.timeout(4000) });
          if (!response.ok) throw new Error('Sign-out failed');
          location.reload();
        } catch {
          showStatus('Could not sign out. Please try again.');
        } finally {
          signOut.disabled = false;
        }
      });
    },
  };
}

// Shown while sign-in or the account save is slow to load, so a signed-in
// player never lands in an empty guest game by accident.
const waiting = {
  panel: document.getElementById('account-check'),
  text: document.getElementById('account-check-text'),
  choices: document.getElementById('account-check-choices'),
  start(message, delay = 500) {
    clearTimeout(this.timer);
    this.text.textContent = message;
    this.choices.hidden = true;
    this.timer = setTimeout(() => { this.panel.hidden = false; }, delay);
  },
  stop() {
    clearTimeout(this.timer);
    this.panel.hidden = true;
  },
  ask(message) {
    clearTimeout(this.timer);
    this.text.textContent = message;
    this.panel.hidden = false;
    this.choices.hidden = false;
    return new Promise((resolve) => {
      document.getElementById('account-check-retry').onclick = () => resolve('retry');
      document.getElementById('account-check-guest').onclick = () => resolve('guest');
    });
  },
};

async function readSession() {
  const response = await fetch('/api/account', { signal: AbortSignal.timeout(SESSION_TIMEOUT) });
  if (!response.ok) throw new Error('Could not check account status');
  return response.json();
}

// Null means the player chose to carry on as a guest.
async function checkSession() {
  for (;;) {
    waiting.start('Checking your account…');
    for (let attempt = 0; ; attempt++) {
      try { return await readSession(); }
      catch {
        if (attempt >= SESSION_RETRIES.length) break;
        await new Promise((resolve) => { setTimeout(resolve, SESSION_RETRIES[attempt]); });
      }
    }
    const choice = await waiting.ask('Skirry could not check your sign-in. Your account progress is safe.');
    if (choice === 'guest') return null;
  }
}

let guestKept = true;

async function guestSession() {
  const guest = await openGuestSave((kept) => {
    if (kept === guestKept) return;
    guestKept = kept;
    showStatus(kept ? '' : 'Your progress is not being saved. This browser is out of storage space or blocks it. Free some space, or sign in with Google to keep your progress.');
  });
  setGuestSave(guest.write);
  return { session: null, progress: { save: guest.save, refresh() {} } };
}

export async function initAccount() {
  try { return await openSession(); }
  finally { waiting.stop(); }
}

async function openSession() {
  const page = new URL(location.href);
  if (page.searchParams.get('signin') === 'failed') {
    showStatus('Google sign-in failed. Please try again.');
    page.searchParams.delete('signin');
    history.replaceState(history.state, '', page);
  }

  const session = await checkSession();
  if (!session) {
    summary.textContent = 'Could not check sign-in. Reload to try again.';
    return guestSession();
  }

  const { enabled, signedIn, account } = session;
  signIn.hidden = signedIn;
  signOut.hidden = !signedIn;
  if (signedIn) {
    summary.textContent = 'You’re signed in with Google.';
    waiting.start('Loading your progress…');
    return { session, progress: await restoreProgress(account) };
  } else if (enabled) {
    signIn.href = '/auth/google';
    signIn.removeAttribute('aria-disabled');
  } else {
    summary.textContent = 'Google sign-in is unavailable.';
  }
  return guestSession();
}

// Fills the Account form and returns the save it uses, which answers with what
// went wrong, or nothing.
export function initUsernameForm(account, onSaved) {
  const form = document.getElementById('username-form');
  const input = document.getElementById('account-username');
  const save = form.querySelector('button');
  const feedback = document.getElementById('username-status');
  // A copy of the chosen name on this device. If the server ever comes back
  // without one (lost data, a fresh deploy), the copy is sent again.
  const backupKey = `skirry.username.${account.account}`;
  const remember = (name) => { try { localStorage.setItem(backupKey, name); } catch { /* storage unavailable */ } };
  const put = (username) => fetch('/api/account/username', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-Skirry-Account': account.account },
    body: JSON.stringify({ username }),
    signal: AbortSignal.timeout(4000),
  });
  const applied = (username) => {
    account.username = username;
    account.usernameSet = true;
    input.value = username;
    remember(username);
  };

  input.value = account.username;
  form.hidden = false;
  if (account.usernameSet) remember(account.username);
  else {
    let backup = null;
    try { backup = localStorage.getItem(backupKey); } catch { /* storage unavailable */ }
    if (backup) {
      put(backup).then(async (response) => {
        if (!response.ok) return;
        applied((await response.json()).username);
        onSaved();
      }).catch(() => { /* the form still works; the next reload tries again */ });
    }
  }

  const submit = async (name) => {
    try {
      const response = await put(name);
      if (response.ok) {
        applied((await response.json()).username);
        onSaved();
        return '';
      }
      if (response.status === 400) return 'Use up to 18 letters, numbers, spaces, hyphens, or underscores, including at least one letter or number.';
      if (response.status === 409) return 'Another player has that name, or one very close to it. Please pick another.';
      if (response.status === 401 || response.status === 412) return 'Reload the page to check your sign-in.';
    } catch { /* offline, or the server is restarting */ }
    return 'Could not save your username. Please try again.';
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (save.disabled) return;
    save.disabled = true;
    input.readOnly = true;
    feedback.hidden = true;
    feedback.textContent = await submit(input.value) || 'Username saved.';
    feedback.hidden = false;
    input.readOnly = false;
    save.disabled = false;
  });
  return submit;
}
