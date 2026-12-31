import { readFileSync } from 'node:fs';
import Manifold from 'manifold-3d';
import { OcctKernel } from 'occt-wasm';
import { parse } from 'opentype.js';
import type { Kernels } from '../src/geometry/evaluate';

export async function loadKernels(): Promise<Kernels> {
  const [occt, manifold] = await Promise.all([OcctKernel.init(), Manifold()]);
  manifold.setup();
  const bytes = readFileSync('node_modules/dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf');
  const font = parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  return { occt, manifold, font };
}
