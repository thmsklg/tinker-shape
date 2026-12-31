import { findBody, findFeature } from '../document/features';
import { IconButton } from '../kit/react/kit';
import { useDocument } from '../state/documentStore';
import { useEditor } from '../state/editorStore';
import { EdgeFeatureSettings, EdgePicking } from './EdgeSettings';
import { Inspector, SelectionTitle } from './Inspector';

/** What the dialog is about right now, if anything. */
function useContent() {
  const doc = useDocument((s) => s.doc);
  const { mode, selection, openEdges } = useEditor();
  if (mode === 'edges') return { title: <h2>Round edges</h2>, content: <EdgePicking /> };
  const edges = openEdges ? findFeature(doc, openEdges) : undefined;
  const target = edges?.kind === 'edges' ? findBody(doc, edges.target) : undefined;
  if (edges?.kind === 'edges' && target) {
    return { title: <h2>{edges.name}</h2>, content: <EdgeFeatureSettings feature={edges} body={target} /> };
  }
  const bodies = selection.flatMap((id) => findBody(doc, id) ?? []);
  if (!bodies.length) return undefined;
  return { title: <SelectionTitle />, content: <Inspector /> };
}

/** The settings of the open feature, floating over the view. Changes apply straight away. */
export function FeatureDialog() {
  const shown = useContent();
  if (!shown) return null;
  const close = () => {
    const { select, set } = useEditor.getState();
    set({ mode: 'select' });
    select([]);
  };
  return (
    <section className="ts-dialog" data-testid="inspector" aria-label="Feature settings">
      <header className="ts-row">
        {shown.title}
        <IconButton icon="check" label="Done" onClick={close} />
      </header>
      <div className="ts-scroll">{shown.content}</div>
    </section>
  );
}
