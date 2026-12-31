import { useEffect, useRef, type ReactNode } from 'react';
import { IconButton } from '../kit/react/kit';
import { SceneController } from './SceneController';

/** The 3D view, with `children` floating over it. */
export function Viewport({ children }: { children?: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const views = useRef<HTMLDivElement>(null);
  const controller = useRef<SceneController>(null);

  useEffect(() => {
    const scene = new SceneController(host.current!, views.current!);
    controller.current = scene;
    return () => scene.dispose();
  }, []);

  return (
    <main className="ui-content ts-viewport">
      <div ref={host} data-testid="viewport" className="ts-canvas" />
      <div className="ts-views">
        <div ref={views} className="ts-cube-place" />
        <div className="ts-tools">
          <IconButton icon="home" label="Home" onClick={() => controller.current?.setView('home')} />
          <IconButton icon="full" label="Fit" onClick={() => controller.current?.setView('fit')} />
        </div>
      </div>
      {children}
    </main>
  );
}
