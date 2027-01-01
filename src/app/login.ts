import { useEditor } from '../state/editorStore';
import { logOut } from '../storage/login';
import { flush } from '../storage/session';

/** Logs out, once everything is saved. */
export async function leave(): Promise<void> {
  await flush();
  try {
    await logOut();
  } catch {
    useEditor.getState().notify('You are still logged in: the server cannot be reached.');
    return;
  }
  location.reload();
}
