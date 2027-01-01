import type { Project } from '../document/types';
import * as browserStore from './browserStore';
import { askHealth, waitForLogin } from './login';
import * as serverStore from './serverStore';

/**
 * Where workspaces and settings live: in files if the app is delivered by its own server (Docker),
 * otherwise in the browser.
 */

/** What both kinds of storage offer; callers ignore what saving and deleting return. */
interface Store extends Omit<typeof serverStore, 'saveProject' | 'deleteProject' | 'saveSettings'> {
  saveProject(project: Project): Promise<unknown>;
  deleteProject(id: string): Promise<unknown>;
  saveSettings(settings: object): Promise<void>;
}

let store: Promise<Store> | undefined;
let server = false;

async function detect(): Promise<Store> {
  const health = await askHealth();
  server = health?.app === 'tinker-shape';
  if (server && health?.login === 'needed') await waitForLogin();
  return server ? serverStore : browserStore;
}

function pick(): Promise<Store> {
  store ??= detect().catch((error) => {
    store = undefined;
    throw error;
  });
  return store;
}

/** Only known once something has been read or written. */
export const usesServer = () => server;

export const saveProject = async (project: Project) => void (await (await pick()).saveProject(project));
export const deleteProject = async (id: string) => void (await (await pick()).deleteProject(id));
export const getProject = async (id: string) => (await pick()).getProject(id);
export const listProjects = async () => (await pick()).listProjects();
export const loadSettings = async () => (await pick()).loadSettings();
export const saveSettings = async (settings: object) => (await pick()).saveSettings(settings);
