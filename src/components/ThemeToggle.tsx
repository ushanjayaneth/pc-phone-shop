import {useSyncExternalStore} from 'react';
import {Moon, Sun} from 'lucide-react';

const key = 'tech-color-theme';
const signal = 'tech-color-theme-change';

function getTheme(): 'light' | 'dark' {
  return document.documentElement.dataset.techTheme === 'light' ? 'light' : 'dark';
}

function applyTheme(theme: 'light' | 'dark') {
  document.documentElement.dataset.techTheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#eeeafd' : '#091423');
}

try { applyTheme(localStorage.getItem(key) === 'light' ? 'light' : 'dark'); } catch { applyTheme('dark'); }

function subscribe(listener: () => void) {
  const remoteChange = (event: StorageEvent) => {
    if (event.key !== key) return;
    applyTheme(event.newValue === 'light' ? 'light' : 'dark');
    listener();
  };
  window.addEventListener(signal, listener);
  window.addEventListener('storage', remoteChange);
  return () => {
    window.removeEventListener(signal, listener);
    window.removeEventListener('storage', remoteChange);
  };
}

export default function ThemeToggle({className = ''}: {className?: string}) {
  const theme = useSyncExternalStore(subscribe, getTheme);
  const light = theme === 'light';
  const label = light ? 'Dark mode' : 'Light mode';
  return <button type="button" className={'icon-button tech-theme-switch ' + className}
    aria-label={label} title={label} onClick={() => {
      const next = light ? 'dark' : 'light';
      applyTheme(next);
      try { localStorage.setItem(key, next); } catch { /* The current page still uses the selected theme. */ }
      window.dispatchEvent(new Event(signal));
    }}>
    {light ? <Moon size={17} aria-hidden="true" /> : <Sun size={17} aria-hidden="true" />}
  </button>;
}
