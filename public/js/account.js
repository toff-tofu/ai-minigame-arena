import { SAVE_KEY, setProgressBackup } from './store.js';

const signIn = document.getElementById('google-signin');
const signOut = document.getElementById('google-signout');
const status = document.getElementById('account-status');
const PROGRESS_URL = '/api/account/progress';
const REVISION_KEY = 'relay.backup.revision';

function showStatus(message) {
  status.textContent = message;
  status.hidden = false;
}

function readLocal(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function writeLocal(key, value) {
  try { localStorage.setItem(key, value); } catch { /* private mode */ }
}

async function restoreProgress() {
  const response = await fetch(PROGRESS_URL, { signal: AbortSignal.timeout(4000) });
  if (!response.ok) throw new Error('Could not load account backup');
  const remote = await response.json();
  let revision = remote.revision;
  let lastBackup = remote.save ? JSON.stringify(remote.save) : null;
  const local = readLocal(SAVE_KEY);
  const conflict = () => showStatus('Your browser save and account backup differ. Both are safe, and backups are paused here.');

  if (lastBackup && !local) writeLocal(SAVE_KEY, lastBackup);
  else if (lastBackup && local !== lastBackup && readLocal(REVISION_KEY) !== revision) {
    conflict();
    return;
  }
  if (revision) writeLocal(REVISION_KEY, revision);

  let pending;
  let saving = false;
  let paused = false;
  async function backup() {
    if (saving || paused || !pending || pending === lastBackup) return;
    saving = true;
    const save = pending;
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (revision) headers['X-Relay-Save-Revision'] = revision;
      const result = await fetch(PROGRESS_URL, {
        method: 'PUT', headers, body: save, signal: AbortSignal.timeout(8000),
      });
      if (result.status === 409) {
        paused = true;
        conflict();
      } else {
        if (!result.ok) throw new Error('Could not back up progress');
        ({ revision } = await result.json());
        writeLocal(REVISION_KEY, revision);
        lastBackup = save;
      }
    } catch {
      showStatus('Progress is saved on this browser. The account backup could not be updated.');
    } finally {
      saving = false;
      if (pending !== save) void backup();
    }
  }

  const queueBackup = (save) => {
    pending = save;
    void backup();
  };
  setProgressBackup(queueBackup);
  if (local) queueBackup(local);
}

export async function initAccount() {
  const page = new URL(location.href);
  if (page.searchParams.get('signin') === 'failed') {
    showStatus('Google sign-in failed. Please try again.');
    page.searchParams.delete('signin');
    history.replaceState(history.state, '', page);
  }

  try {
    const response = await fetch('/api/account', { signal: AbortSignal.timeout(2000) });
    if (!response.ok) return;
    const { enabled, signedIn } = await response.json();
    signIn.hidden = !enabled || signedIn;
    signOut.hidden = !signedIn;
    if (signedIn) {
      try { await restoreProgress(); }
      catch { showStatus('Could not load your account backup. You can still play using this browser.'); }
    }
  } catch {
    // The game can still run when the account endpoint is unreachable.
  }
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
