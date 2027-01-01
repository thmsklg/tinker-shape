import { finishSketch } from '../app/sketching';
import { findBody, findFeature, isChange, isMade } from '../document/features';
import { IconButton } from '../kit/react/kit';
import { useDocument } from '../state/documentStore';
import { useEditor } from '../state/editorStore';
import { EdgeFeatureSettings, EdgePicking } from './EdgeSettings';
import { Inspector, SelectionTitle } from './Inspector';
import { MadeSettings } from './MadeSettings';
import { FaceFeatureSettings, FacePicking, PatternSettings } from './ShapeChangeSettings';
import { SketchSettings, useOpenSketch } from './SketchSettings';
import { TransformSettings } from './TransformSettings';

/** What the dialog is about right now, if anything. */
function useContent() {
  const doc = useDocument((s) => s.doc);
  const { mode, selection, openFeature } = useEditor();
  const sketch = useOpenSketch();
  if (sketch) return { title: <h2>{sketch.name}</h2>, content: <SketchSettings sketch={sketch} /> };
  if (mode === 'edges') return { title: <h2>Round edges</h2>, content: <EdgePicking /> };
  if (mode === 'shell' || mode === 'draft') {
    return { title: <h2>{mode === 'shell' ? 'Shell' : 'Draft'}</h2>, content: <FacePicking kind={mode} /> };
  }
  const change = openFeature ? findFeature(doc, openFeature) : undefined;
  const target = change && isChange(change) ? findBody(doc, change.target) : undefined;
  if (target && change?.kind === 'edges') {
    return { title: <h2>{change.name}</h2>, content: <EdgeFeatureSettings feature={change} body={target} /> };
  }
  if (target && change?.kind === 'transform') {
    return { title: <h2>{change.name}</h2>, content: <TransformSettings feature={change} body={target} /> };
  }
  if (target && (change?.kind === 'shell' || change?.kind === 'draft')) {
    return { title: <h2>{change.name}</h2>, content: <FaceFeatureSettings feature={change} body={target} /> };
  }
  const bodies = selection.flatMap((id) => findBody(doc, id) ?? []);
  if (!bodies.length) return undefined;
  const [first, ...others] = bodies;
  return {
    title: <SelectionTitle />,
    content: (
      <>
        {isMade(first) && !others.length && <MadeSettings doc={doc} body={first} />}
        {first.kind === 'group' && first.repeat && !others.length && <PatternSettings doc={doc} body={first} />}
        <Inspector />
      </>
    ),
  };
}

/** The settings of the open feature, floating over the view. Changes apply straight away. */
export function FeatureDialog() {
  const shown = useContent();
  if (!shown) return null;
  const close = () => {
    const { select, set } = useEditor.getState();
    finishSketch();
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
