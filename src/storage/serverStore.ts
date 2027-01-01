import { deserialize, serialize } from '../document/serializer';
import type { Project } from '../document/types';
import { waitForLogin } from './login';

/** Storage in files on the server that delivers the app (the Docker image). */

/** Browsers only let requests up to 64 KB outlive the page. */
const KEEPALIVE_LIMIT = 60_000;

async function request(path: string, method = 'GET', body?: string): Promise<Response> {
  const response = await fetch(`/api/${path}`, {
    method,
    body,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    keepalive: body !== undefined && new Blob([body]).size < KEEPALIVE_LIMIT,
  });
  if (response.status === 401) {
    // The login has run out. What was asked for waits and is then done, so a change is not lost.
    await waitForLogin();
    return request(path, method, body);
  }
  if (!response.ok && response.status !== 404) {
    throw new Error(`the server answered ${response.status}`);
  }
  return response;
}

function toProject(data: { id: string; updatedAt: number }): Project {
  const { name, doc } = deserialize(JSON.stringify(data));
  return { id: data.id, updatedAt: data.updatedAt, name, doc };
}

export async function saveProject({ id, name, doc, updatedAt }: Project): Promise<void> {
  // The same format as a shared project file, so the files in the volume can be imported as-is.
  const response = await request(
    `workspaces/${id}`,
    'PUT',
    serialize(name, doc, { id, updatedAt }),
  );
  if (!response.ok) throw new Error(`the server answered ${response.status}`);
}

export const deleteProject = async (id: string): Promise<void> => {
  await request(`workspaces/${id}`, 'DELETE');
};

export async function getProject(id: string): Promise<Project | undefined> {
  const response = await request(`workspaces/${encodeURIComponent(id)}`);
  return response.ok ? toProject(await response.json()) : undefined;
}

export async function listProjects(): Promise<Project[]> {
  const data = await (await request('workspaces')).json();
  return (data as Parameters<typeof toProject>[0][])
    .map(toProject)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export const loadSettings = async (): Promise<unknown> => (await request('settings')).json();
export const saveSettings = async (settings: object): Promise<void> => {
  await request('settings', 'PUT', JSON.stringify(settings));
};
