import { useEffect, useState } from 'react';
import { saveProjectFile } from '../app/files';
import { showWorkspace } from '../app/routes';
import { useUpdate } from '../app/updates';
import { visibleBodies } from '../document/features';
import type { Project } from '../document/types';
import { thumbnail } from '../editor/thumbnail';
import { Field, Icon, IconButton, UI } from '../kit/react/kit';
import { newProject } from '../state/documentStore';
import { deleteProject, listProjects, saveProject } from '../storage/projectDatabase';
import { flush } from '../storage/session';
import { showSettings } from './Settings';
import { OpenButton } from './Toolbar';
import { offerUpdate } from './UpdateDialog';
import { UserMenu } from './UserMenu';

function Preview({ project }: { project: Project }) {
  const [image, setImage] = useState<string>();
  const [failed, setFailed] = useState(false);
  const isEmpty = !visibleBodies(project.doc).length;

  useEffect(() => {
    if (isEmpty) return;
    let current = true;
    thumbnail(project.id, project.updatedAt, project.doc).then(
      (url) => current && setImage(url),
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [project.id, project.updatedAt]);

  if (image) return <img src={image} alt={`Preview of ${project.name}`} />;
  return <span className="hint">{isEmpty ? 'Empty' : failed ? 'No preview' : 'Loading preview…'}</span>;
}

function Card({ project, onRename, onDelete }: {
  project: Project;
  onRename(name: string): void;
  onDelete(): void;
}) {
  const [isRenaming, setRenaming] = useState(false);
  const { name } = project;
  const count = visibleBodies(project.doc).length;

  return (
    <li className="ui-card ts-card">
      <button className="ts-preview" aria-label={`Open ${name}`} onClick={() => showWorkspace(project.id)}>
        <Preview project={project} />
      </button>
      <div className="ts-row">
        <div className="ts-about">
          {isRenaming ? (
            <Field
              autoFocus
              label="Name"
              value={name}
              onCommit={(v) => v.trim() && onRename(v.trim())}
              onDone={() => setRenaming(false)}
            />
          ) : (
            <h2>{name}</h2>
          )}
          <span className="hint">
            {count} object{count === 1 ? '' : 's'} · {new Date(project.updatedAt).toLocaleString()}
          </span>
        </div>
        <IconButton icon="download" label={`Save ${name} as a file`} onClick={() => saveProjectFile(project)} />
        <IconButton icon="edit" label={`Rename ${name}`} onClick={() => setRenaming(true)} />
        <IconButton icon="trash" label={`Delete ${name}`} onClick={onDelete} />
      </div>
    </li>
  );
}

export function LandingPage() {
  const [projects, setProjects] = useState<Project[]>();
  const [error, setError] = useState('');

  const report = (cause: Error) => setError(`The designs cannot be read or saved: ${cause.message}`);
  // A change made just before leaving the editor may still be waiting to be saved.
  const refresh = () => flush().then(listProjects).then(setProjects).catch(report);

  useEffect(() => {
    void refresh();
  }, []);

  // Only here, where nothing is being worked on.
  const isNews = useUpdate((s) => s.isNews);
  useEffect(offerUpdate, [isNews]);

  const create = async () => {
    const project = newProject();
    await saveProject(project).then(() => showWorkspace(project.id), report);
  };

  const rename = (project: Project, name: string) =>
    void saveProject({ ...project, name }).then(refresh, report);

  const remove = async (project: Project) => {
    const text = 'It is deleted for good. Save it as a file first if you may want it back.';
    if (await UI.ask(`Delete "${project.name}"?`, text, 'Delete')) {
      await deleteProject(project.id).then(refresh, report);
    }
  };

  return (
    <div className="ui-window ts-home-page">
      <header className="ui-top ts-top">
        <h1>Your designs</h1>
        <span className="ts-spring" />
        <div className="ts-tools">
          <button className="primary" onClick={() => void create()}>
            <Icon name="plus" />
            New design
          </button>
          <OpenButton label="Open a design file" accept={['.json']} />
          <IconButton icon="cog" label="Settings" onClick={() => void showSettings()} />
          <UserMenu />
        </div>
      </header>
      <main className="ui-content">
        <div className="ui-fade ts-page">
          {error && <p role="alert" className="ts-problem">{error}</p>}
          {projects?.length === 0 && <p className="hint">No designs yet. Create one to start modelling.</p>}
          <ul className="ts-cards">
            {projects?.map((project) => (
              <Card
                key={project.id}
                project={project}
                onRename={(name) => rename(project, name)}
                onDelete={() => void remove(project)}
              />
            ))}
          </ul>
        </div>
      </main>
    </div>
  );
}
