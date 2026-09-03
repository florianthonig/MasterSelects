import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getStoredHandle = vi.fn();
const loadProject = vi.fn();
const getProjectData = vi.fn();
const loadProjectToStores = vi.fn();

vi.mock('../../src/services/projectDB', () => ({
  projectDB: { getStoredHandle: (key: string) => getStoredHandle(key) },
}));
vi.mock('../../src/services/project/ProjectFileService', () => ({
  projectFileService: {
    loadProject: (target: unknown) => loadProject(target),
    getProjectData: () => getProjectData(),
  },
}));
vi.mock('../../src/services/project/projectLoad', () => ({
  loadProjectToStores: () => loadProjectToStores(),
}));

const { handleListProjects, handleOpenProject } = await import(
  '../../src/services/aiTools/handlers/project'
);

/** A directory handle whose children are named by whether they hold a project.json. */
function directoryHandle(options: {
  name: string;
  permission?: PermissionState;
  children?: Record<string, { isProject: boolean }>;
}) {
  const children = options.children ?? {};
  const child = (childName: string) => ({
    kind: 'directory' as const,
    name: childName,
    getFileHandle: async (file: string) => {
      if (file === 'project.json' && children[childName]?.isProject) return {};
      throw new Error('NotFoundError');
    },
  });
  return {
    kind: 'directory' as const,
    name: options.name,
    queryPermission: async () => options.permission ?? 'granted',
    entries: async function* entries() {
      for (const childName of Object.keys(children)) {
        yield [childName, child(childName)] as [string, unknown];
      }
    },
    getDirectoryHandle: async (childName: string) => {
      if (!(childName in children)) throw new Error('NotFoundError');
      return child(childName);
    },
  };
}

describe('AI tool project handlers', () => {
  beforeEach(() => {
    loadProject.mockResolvedValue(true);
    getProjectData.mockReturnValue({ name: 'Demo', activeCompositionId: 'comp-1', settings: {} });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('lists only directories that actually contain a project.json', async () => {
    getStoredHandle.mockResolvedValue(directoryHandle({
      name: 'MasterSelects',
      children: {
        Demo: { isProject: true },
        Archive: { isProject: true },
        NotAProject: { isProject: false },
      },
    }));

    const result = await handleListProjects();

    expect(result.success).toBe(true);
    expect(result.data).toMatchObject({ projectsFolder: 'MasterSelects', count: 2 });
    expect((result.data as { projects: string[] }).projects).toEqual(['Archive', 'Demo']);
  });

  it('reports missing access instead of prompting when the folder grant lapsed', async () => {
    // Chrome downgrades a persisted handle to `prompt` after a restart, and
    // re-requesting it needs a user gesture the bridge cannot produce.
    getStoredHandle.mockResolvedValue(directoryHandle({ name: 'MasterSelects', permission: 'prompt' }));

    const listed = await handleListProjects();
    const opened = await handleOpenProject({ name: 'Demo' });

    expect(listed.success).toBe(false);
    expect(listed.error).toMatch(/no projects folder has been granted/i);
    expect(opened.success).toBe(false);
    expect(loadProject).not.toHaveBeenCalled();
  });

  it('hydrates the stores after loading, so the timeline stops showing the previous project', async () => {
    getStoredHandle.mockResolvedValue(directoryHandle({
      name: 'MasterSelects',
      children: { Demo: { isProject: true } },
    }));

    const result = await handleOpenProject({ name: 'Demo' });

    expect(result.success).toBe(true);
    expect(loadProject).toHaveBeenCalledTimes(1);
    expect(loadProjectToStores).toHaveBeenCalledTimes(1);
    expect(result.data).toMatchObject({ opened: 'Demo', backend: 'fsa', projectName: 'Demo' });
  });

  it('names the available projects when the requested one is missing', async () => {
    getStoredHandle.mockResolvedValue(directoryHandle({
      name: 'MasterSelects',
      children: { Demo: { isProject: true } },
    }));

    const result = await handleOpenProject({ name: 'Nope' });

    expect(result.success).toBe(false);
    expect(result.error).toContain('Demo');
    expect(loadProjectToStores).not.toHaveBeenCalled();
  });

  it('rejects a folder without a project.json rather than loading it', async () => {
    getStoredHandle.mockResolvedValue(directoryHandle({
      name: 'MasterSelects',
      children: { Empty: { isProject: false } },
    }));

    const result = await handleOpenProject({ name: 'Empty' });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/no project\.json/i);
    expect(loadProject).not.toHaveBeenCalled();
  });

  it('requires either a name or a path', async () => {
    const result = await handleOpenProject({});

    expect(result.success).toBe(false);
    expect(getStoredHandle).not.toHaveBeenCalled();
  });
});
