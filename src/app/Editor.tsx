import { useEffect, useState } from 'react';
import { FeatureDialog } from '../components/FeatureDialog';
import { FeatureList } from '../components/FeatureList';
import { Inspector, SelectionTitle } from '../components/Inspector';
import { ShapeLibrary } from '../components/ShapeLibrary';
import { StatusBar } from '../components/StatusBar';
import { Toolbar } from '../components/Toolbar';
import { Viewport } from '../editor/Viewport';
import { useEditor } from '../state/editorStore';
import { useLook } from '../state/lookStore';
import { loadProject } from '../storage/session';
import { showWorkspaces } from './routes';
import { handleKey } from './shortcuts';

export function Editor({ id }: { id: string }) {
  const [loaded, setLoaded] = useState(false);
  const { advanced, sidebar } = useLook();
  const hasSelection = useEditor((s) => s.selection.length > 0);

  useEffect(() => {
    let current = true;
    loadProject(id).then(
      (found) => {
        if (!current) return;
        if (found) setLoaded(true);
        else showWorkspaces();
      },
      // The landing page reports why storage cannot be read.
      () => current && showWorkspaces(),
    );
    return () => {
      current = false;
    };
  }, [id]);

  useEffect(() => {
    if (!loaded) return;
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [loaded]);

  // Nothing is shown until the design has loaded, so nothing can be edited and then overwritten.
  if (!loaded) return null;

  const layout = ['ui-window ts-editor', advanced && 'ts-advanced', !sidebar && 'ts-no-left'];
  return (
    <div className={layout.filter(Boolean).join(' ')}>
      <Toolbar />
      {sidebar && (
        <aside className="ui-side ts-side" aria-label={advanced ? 'Features and parts' : 'Shapes'}>
          <div className="ui-fade ts-scroll">{advanced ? <FeatureList /> : <ShapeLibrary />}</div>
        </aside>
      )}
      <Viewport>{advanced && <FeatureDialog />}</Viewport>
      {!advanced && (
        <aside className="ui-side right ts-side" data-testid="inspector" aria-label="Properties">
          <div className="ui-fade ts-scroll">
            {hasSelection && <SelectionTitle />}
            <Inspector />
          </div>
        </aside>
      )}
      <StatusBar />
    </div>
  );
}
