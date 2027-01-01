import { useRef, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { logIn } from '../storage/login';

function LoginScreen({ onDone }: { onDone(): void }) {
  const field = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState('');
  const [isBusy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const found = await logIn(field.current!.value).catch(() => 'The server cannot be reached.');
    setBusy(false);
    if (!found) return onDone();
    setProblem(found);
    field.current!.select();
  };

  return (
    <form className="ui-card" onSubmit={submit}>
      <img src="./icon.svg" alt="" />
      <h1>TinkerShape</h1>
      <p className="hint">{location.host}</p>
      <label htmlFor="ts-password">Password</label>
      <input ref={field} id="ts-password" type="password" autoComplete="current-password" autoFocus />
      <p role="alert" className="ts-problem">{problem}</p>
      <button type="submit" className="primary" disabled={isBusy}>Log in</button>
    </form>
  );
}

/**
 * Covers everything until the user has logged in. What is behind stays as it is, out of sight and out of reach, so a
 * change that is not saved yet is not lost.
 */
export function showLoginScreen(): Promise<void> {
  const host = document.createElement('main');
  host.className = 'ts-login';
  const behind = [...document.body.children].filter((el): el is HTMLElement => el instanceof HTMLElement && !el.inert);
  // Shortcuts listen to the whole window, where a key would still change the design behind.
  const keepKeys = (event: KeyboardEvent) => {
    if (!host.contains(event.target as Node)) event.stopImmediatePropagation();
  };
  const stopKeys = (event: Event) => event.stopPropagation();

  for (const el of behind) el.inert = true;
  document.body.appendChild(host);
  addEventListener('keydown', keepKeys, true);
  host.addEventListener('keydown', stopKeys);
  const root = createRoot(host);

  return new Promise((resolve) => {
    root.render(
      <LoginScreen
        onDone={() => {
          root.unmount();
          host.remove();
          removeEventListener('keydown', keepKeys, true);
          for (const el of behind) el.inert = false;
          resolve();
        }}
      />,
    );
  });
}
