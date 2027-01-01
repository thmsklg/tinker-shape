import fontUrl from 'dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf?url';
import Manifold from 'manifold-3d';
import manifoldUrl from 'manifold-3d/manifold.wasm?url';
import { OcctKernel } from 'occt-wasm';
import occtUrl from 'occt-wasm/dist/occt-wasm.wasm?url';
import { parse } from 'opentype.js';
import { Evaluator, type Kernels } from './evaluate';
import { textAspect } from './exact/text';
import type { Request, Response } from './protocol';

async function load(): Promise<{ kernels: Kernels; evaluator: Evaluator }> {
  const [occt, manifold, font] = await Promise.all([
    OcctKernel.init({ wasm: new URL(occtUrl, self.location.href) }),
    Manifold({ locateFile: () => manifoldUrl }),
    fetch(fontUrl).then(async (response) => parse(await response.arrayBuffer())),
  ]);
  manifold.setup();
  const kernels = { occt, manifold, font };
  return { kernels, evaluator: new Evaluator(kernels) };
}

const ready = load();

async function handle(request: Request): Promise<unknown> {
  const { kernels, evaluator } = await ready;
  switch (request.type) {
    case 'mesh':
      return evaluator.mesh(request.recipe, request.assets);
    case 'bounds':
      return evaluator.bounds(request.recipe, request.assets);
    case 'box':
      return evaluator.box(request.recipe, request.assets);
    case 'face':
      return evaluator.face(request.recipe, request.face, request.assets);
    case 'edge':
      return evaluator.edge(request.recipe, request.edge, request.assets);
    case 'step':
      return evaluator.step(request.bodies, request.assets);
    case 'textAspect':
      return textAspect(kernels.font, request.text);
    case 'isWatertight':
      return evaluator.isWatertight(request.asset);
  }
}

self.onmessage = async (event: MessageEvent<Request>) => {
  const { id } = event.data;
  let response: Response;
  try {
    response = { id, result: await handle(event.data) };
  } catch (error) {
    response = { id, error: error instanceof Error ? error.message : String(error) };
  }
  self.postMessage(response);
};
