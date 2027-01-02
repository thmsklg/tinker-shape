import { useEffect, useLayoutEffect, useState } from 'react';
import { FeatureDialog } from '../components/FeatureDialog';
import { FeatureList } from '../components/FeatureList';
import { Inspector, SelectionTitle } from '../components/Inspector';
import { ShapeLibrary } from '../components/ShapeLibrary';
import { ShapeSketch } from '../components/ShapeSketch';
import { StatusBar } from '../components/StatusBar';
import { Toolbar } from '../components/Toolbar';
import { VariableTable } from '../components/VariableTable';
import { Viewport } from '../editor/Viewport';
import { useDocument } from '../state/documentStore';
import { useEditor } from '../state/editorStore';
import { useLook } from '../state/lookStore';
import { loadProject } from '../storage/session';
import { settleLoaded } from './commit';
import { showWorkspaces } from './routes';
import { startShortcuts } from './shortcuts';
import { useWindowTitle } from './windowTitle';

export function Editor({ id }: { id: string }) {
  const [loaded, setLoaded] = useState(false);
  const { advanced, sidebar, properties, variables } = useLook();
  const name = useDocument((s) => s.name);
  useWindowTitle(loaded ? name : undefined);
  const hasSelection = useEditor((s) => s.selection.length > 0);
  const isDrawingShape = useEditor((s) => s.shapeSketch !== undefined);

  useEffect(() => {
    let current = true;
    loadProject(id).then(
      (found) => {
        if (!current) return;
        if (found) {
          settleLoaded();
          setLoaded(true);
        }
        else showWorkspaces();
      },
      // The landing page reports why storage cannot be read.
      () => current && showWorkspaces(),
    );
    return () => {
      current = false;
    };
  }, [id]);

  // Before the editor is seen, so that no key is lost that is pressed straight away.
  useLayoutEffect(() => {
    if (!loaded) return;
    const stop = startShortcuts();
    return () => {
      stop();
      useEditor.getState().set({ customising: false });
    };
  }, [loaded]);

  // Nothing is shown until the design has loaded, so nothing can be edited and then overwritten.
  if (!loaded) return null;

  return (
    <div className="ui-window ts-editor">
      <Toolbar />
      {sidebar && (
        <aside className="ui-side ts-side" aria-label={advanced ? 'Features and parts' : 'Shapes'}>
          {advanced ? <FeatureList /> : <div className="ui-fade ts-scroll"><ShapeLibrary /></div>}
        </aside>
      )}
      <Viewport>{isDrawingShape ? <ShapeSketch /> : advanced && <FeatureDialog />}</Viewport>
      {!advanced && properties && (
        <aside className="ui-side right ts-side" data-testid="inspector" aria-label="Properties">
          <div className="ui-fade ts-scroll">
            {hasSelection && <SelectionTitle />}
            <Inspector />
          </div>
        </aside>
      )}
      {advanced && variables && (
        <aside className="ui-side right ts-side ts-table" aria-label="Variable table">
          <div className="ui-fade ts-scroll">
            <VariableTable />
          </div>
        </aside>
      )}
      <StatusBar />
    </div>
  );
}
