import { create } from 'zustand';

/** What the server says about itself, and its login if it has a password. */

export interface Health {
  app?: string;
  /** Only there if the server has a password. */
  login?: 'needed' | 'done';
  /** Only there if it is Knubbel.exe, not a server that somebody else may look after. */
  windowsApp?: boolean;
}

/** Asks the server what it is. Other servers answer with an error page or with index.html. */
export async function askHealth(): Promise<Health | undefined> {
  const response = await fetch('/api/health');
  // A failing server must not be mistaken for none, or work would be saved in the wrong place.
  if (response.status >= 500) throw new Error(`the server answered ${response.status}`);
  const health: Health | undefined = await response.json().catch(() => undefined);
  if (health?.login) useLogin.setState({ hasLogin: true });
  if (health?.windowsApp) stayConnected();
  return health;
}

export const useServer = create(() => ({ isWindowsApp: false }));

/** Knubbel.exe ends once none of its windows is connected any more. */
function stayConnected(): void {
  if (useServer.getState().isWindowsApp) return;
  useServer.setState({ isWindowsApp: true });
  new EventSource('/api/window');
}

/** Whether the server has a login at all. */
export const useLogin = create(() => ({ hasLogin: false }));

const post = (path: string, body: object) =>
  fetch(`/api/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

/** Logs in, or resolves to what to tell the user. */
export async function logIn(password: string): Promise<string | undefined> {
  const response = await post('login', { password });
  if (response.ok) return undefined;
  if (response.status === 403) return 'That is not the password.';
  if (response.status === 429) {
    const wait = Number(response.headers.get('Retry-After'));
    return `Too many wrong tries. Try again in ${wait} second${wait === 1 ? '' : 's'}.`;
  }
  return `The server answered ${response.status}.`;
}

export const logOut = () => post('logout', {});

let show: () => Promise<void> = () => Promise.reject(new Error('you are not logged in'));
/** Sets what asks for the password; it resolves once the user is logged in. */
export const onLoginNeeded = (ask: () => Promise<void>) => void (show = ask);

let asking: Promise<void> | undefined;

/** Resolves once the user is logged in. All that wait for it share one question. */
export function waitForLogin(): Promise<void> {
  asking ??= askHealth()
    // An answer from before may arrive after the user has logged in.
    .then((health) => (health?.login === 'needed' ? show() : undefined))
    .finally(() => (asking = undefined));
  return asking;
}
