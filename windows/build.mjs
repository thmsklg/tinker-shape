// Packs Node, the server and the built app into dist-windows/TinkerShape.exe. Run `npm run build:windows` on Windows.
import { execFileSync } from 'node:child_process';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import * as ResEdit from 'resedit';
import { rolldown } from 'rolldown';

const OUT = 'dist-windows';
const APP = 'dist';
const NAME = 'TinkerShape';
/** Node looks for the packed program under this name, and only if the marker in its own file is switched on. */
const PROGRAM = 'NODE_SEA_BLOB';
const MARKER = 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2:';
const RAW_DATA = 10;
const ENGLISH = { lang: 1033, codepage: 1200 };
/** Without it, Windows would open a console beside the window. */
const WINDOW_PROGRAM = 2;

if (process.platform !== 'win32') throw new Error('The Windows app can only be built on Windows.');

async function filesIn(folder) {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  return entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
}

/** The licences of everything in the file: TinkerShape, its packages, and Node. */
async function licences() {
  const { dependencies } = JSON.parse(await readFile('package.json', 'utf8'));
  const texts = [[NAME, await readFile('LICENSE', 'utf8')]];
  for (const name of Object.keys(dependencies)) {
    const folder = join('node_modules', name);
    for (const file of (await readdir(folder)).filter((file) => /^licen[sc]e/i.test(file))) {
      texts.push([name, await readFile(join(folder, file), 'utf8')]);
    }
  }
  const response = await fetch(`https://raw.githubusercontent.com/nodejs/node/${process.version}/LICENSE`);
  if (!response.ok) throw new Error(`No licence for Node ${process.version}: ${response.status}`);
  texts.push(['Node.js', await response.text()]);
  return texts.map(([name, text]) => `${'='.repeat(80)}\n${name}\n${'='.repeat(80)}\n\n${text.trim()}\n`).join('\n\n');
}

/** Node's own program with ours inside, and our name, icon and version on the outside. */
async function pack(program) {
  const node = await readFile(process.execPath);
  const marker = node.indexOf(`${MARKER}0`);
  if (marker < 0) throw new Error(`Node ${process.version} cannot hold a packed program.`);
  node[marker + MARKER.length] = '1'.charCodeAt(0);

  // The signature is Node's and would not fit the changed file.
  const exe = ResEdit.NtExecutable.from(node, { ignoreCert: true });
  exe.newHeader.optionalHeader.subsystem = WINDOW_PROGRAM;
  const resources = ResEdit.NtExecutableResource.from(exe);
  resources.entries.push({ type: RAW_DATA, id: PROGRAM, ...ENGLISH, bin: new Uint8Array(program).buffer });

  const icon = ResEdit.Data.IconFile.from(await readFile('windows/icon.ico'));
  const [group] = ResEdit.Resource.IconGroupEntry.fromEntries(resources.entries);
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
    resources.entries,
    group.id,
    group.lang,
    icon.icons.map((item) => item.data),
  );

  const version = process.env.VERSION || '0.0.0';
  const info = ResEdit.Resource.VersionInfo.createEmpty();
  info.setFileVersion(version, ENGLISH.lang);
  info.setProductVersion(version, ENGLISH.lang);
  info.setStringValues(ENGLISH, {
    ProductName: NAME,
    FileDescription: NAME,
    OriginalFilename: `${NAME}.exe`,
    FileVersion: version,
    ProductVersion: version,
  });
  resources.entries = resources.entries.filter((entry) => entry.type !== 16);
  info.outputToResourceEntries(resources.entries);

  resources.outputResource(exe);
  return Buffer.from(exe.generate());
}

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT);
const file = (name) => join(OUT, name);

const bundle = await rolldown({ input: 'windows/app.mjs', platform: 'node' });
await bundle.write({ file: file('app.cjs'), format: 'cjs' });
await writeFile(file('licences.txt'), await licences());
const assets = Object.fromEntries((await filesIn(APP)).map((path) => [relative(APP, path).split(sep).join('/'), path]));
await writeFile(
  file('sea.json'),
  JSON.stringify({
    main: file('app.cjs'),
    output: file('program.blob'),
    disableExperimentalSEAWarning: true,
    assets: { ...assets, 'licences.txt': file('licences.txt') },
  }),
);
execFileSync(process.execPath, ['--experimental-sea-config', file('sea.json')], { stdio: 'inherit' });
await writeFile(file(`${NAME}.exe`), await pack(await readFile(file('program.blob'))));
for (const name of ['app.cjs', 'licences.txt', 'sea.json', 'program.blob']) await rm(file(name));
console.log(`Built ${file(`${NAME}.exe`)}`);
