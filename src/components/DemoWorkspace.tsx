import {useEffect, useState, type ReactNode} from 'react';
import {FlaskConical, Trash2} from 'lucide-react';
import {browserDb} from '../lib/db';
import {localDb} from '../lib/local/db';
import {forgetLocalSession, getLocalUser, loginLocal} from '../lib/local/auth';
import {getLocalWorkspaceInfo, initializeLocalWorkspace} from '../lib/local/seed';
import {flushBeforeAppUpdate} from '../lib/update-safety';
import {demoStorageKey, isDemoWorkspace} from '../lib/demo-mode';
import {Modal, Spinner} from './ui';
import '../styles/demo-workspace.css';

const samplePin = '1234';
const deletionSignal = 'tech-practice-deleted';
let initialized: Promise<void> | undefined;

function prepareDemo(): Promise<void> {
  return initialized ??= (async () => {
    if (!await getLocalWorkspaceInfo()) {
      try {
        await initializeLocalWorkspace({businessName: 'DEMO TECH · Practice', ownerName: 'Demo operator', pin: samplePin, demo: true});
      } catch (error) {
        if (!await getLocalWorkspaceInfo()) throw error;
      }
    }
    if (!await getLocalUser()) await loginLocal(samplePin);
  })().catch(error => {initialized = undefined; throw error;});
}

export function DemoLink() {
  if (isDemoWorkspace) return null;
  return <a className="button button-ghost demo-entry-link" href="/?demo=1#pos"><FlaskConical size={16} /> Open demo</a>;
}

export function DemoEntry({children}: {children: ReactNode}) {
  const [ready, setReady] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const reset = (event: StorageEvent) => {
      if (event.key === deletionSignal) {
        localDb.close();
        browserDb.close();
        location.replace('/');
      }
    };
    window.addEventListener('storage', reset);
    void prepareDemo().then(() => {if (active) setReady(true);})
      .catch(cause => {if (active) setError((cause as Error).message);});
    return () => {active = false; window.removeEventListener('storage', reset);};
  }, [attempt]);
  if (error) return <div className="boot-error panel"><h2>Demo workspace unavailable</h2>
    <p role="alert">{error}</p>
    <button className="button button-primary" onClick={() => {setError(''); setAttempt(value => value + 1);}}>Try again</button>
    <a className="button button-ghost" href="/">Open shop</a></div>;
  return ready ? children : <Spinner label="Preparing demo workspace"/>;
}

export function DemoNotice() {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!isDemoWorkspace) return null;
  const removeDemo = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await flushBeforeAppUpdate();
      if (!localDb.name.endsWith('-practice') || !browserDb.name.endsWith('-practice')) {
        throw new Error('Open the demo workspace to delete its data.');
      }
      forgetLocalSession(localDb);
      try { localStorage.setItem(deletionSignal, String(Date.now())); } catch { /* The current tab can still remove its demo. */ }
      await Promise.all([localDb.delete(), browserDb.delete()]);
      try {
        const prefix = demoStorageKey('');
        for (const key of Object.keys(localStorage)) {
          if (key.startsWith(prefix)) localStorage.removeItem(key);
        }
      } catch { /* The demo database has already been deleted. */ }
      location.replace('/');
    } catch (cause) {
      setError((cause as Error).message);
      setBusy(false);
    }
  };
  return <div className="notice-banner demo-workspace-notice">
    <span><img src="/icon.svg" width="24" height="24" alt="" /> Demo workspace <small>Sample data on this device</small></span>
    <div><a className="button button-small button-ghost" href="/">Open shop</a>
      <button type="button" className="button button-small" onClick={() => {setError(''); setConfirm(true);}}>
        <Trash2 size={14} /> Delete demo data
      </button></div>
    {confirm && <Modal title="Delete demo data" subtitle="Delete this demo’s products, bills, and drafts from this device."
      onClose={() => {if (!busy) setConfirm(false);}}>
      {error && <div role="alert" className="error-message">{error}</div>}
      <div className="form-actions">
        <button className="button button-ghost" type="button" disabled={busy} onClick={() => setConfirm(false)}>Cancel</button>
        <button className="button button-primary" type="button" disabled={busy} onClick={() => void removeDemo()}>
          {busy ? 'Deleting…' : 'Delete demo data'}
        </button>
      </div>
    </Modal>}
  </div>;
}
