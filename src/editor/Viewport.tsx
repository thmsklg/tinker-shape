import { useEffect, useRef, type ReactNode } from 'react';
import { withKeys } from '../app/shortcuts';
import { ViewMenu } from '../components/ViewMenu';
import { IconButton } from '../kit/react/kit';
import { useEditor } from '../state/editorStore';
import { SceneController } from './SceneController';

/** The 3D view, with `children` floating over it. */
export function Viewport({ children }: { children?: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const views = useRef<HTMLDivElement>(null);
  const view = useEditor((s) => s.view);

  useEffect(() => {
    const scene = new SceneController(host.current!, views.current!);
    const { set } = useEditor.getState();
    set({ view: scene });
    return () => {
      scene.dispose();
      set({ view: undefined });
    };
  }, []);

  return (
    <main className="ui-content ts-viewport">
      <div ref={host} data-testid="viewport" className="ts-canvas" />
      <div className="ts-views">
        <div ref={views} className="ts-cube-place" />
        <div className="ts-tools">
          <IconButton icon="home" label="Home" onClick={() => view?.setView('home')} />
          <IconButton icon="full" label={withKeys('Fit', 'fit')} onClick={() => view?.setView('fit')} />
          <ViewMenu />
        </div>
      </div>
      {children}
    </main>
  );
}
