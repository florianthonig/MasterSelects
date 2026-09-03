// Project-level tools: list and open whole projects, not compositions inside one.
//
// The editor's own "New Project" / "Open Existing" buttons call showDirectoryPicker(),
// which browsers only allow inside a real user gesture - a bridge call cannot supply
// one. These tools work off the projects folder the user already granted once: the
// handle is persisted in IndexedDB, so resolving a child project by name needs no
// picker. Projects can be laid out on disk beforehand with scripts/create-project.mjs.

import { projectDB } from '../../projectDB';
import { projectFileService } from '../../project/ProjectFileService';
import { loadProjectToStores } from '../../project/projectLoad';
import type { ToolResult } from '../types';

const PROJECT_FILE_NAME = 'project.json';

const NO_GRANTED_FOLDER = 'No projects folder has been granted yet. Open or create a project once '
  + 'through the editor UI (the folder picker needs a user gesture); afterwards this tool can open '
  + 'projects in that folder without prompting.';

// `queryPermission` and `entries` are File System Access API members that lib.dom
// does not declare yet; `entries` is typed the same way as in media/dropImport.ts.
type DirectoryHandleLike = FileSystemDirectoryHandle & {
  entries?: () => AsyncIterable<[string, FileSystemHandle]>;
  queryPermission?: (descriptor: { mode: string }) => Promise<PermissionState>;
};

/**
 * The projects folder handle stored when the user last picked one, but only if the
 * grant still holds. Chrome can downgrade a persisted handle to `prompt` after a
 * restart, and re-requesting it needs a user gesture we do not have here.
 */
async function grantedProjectsFolder(): Promise<DirectoryHandleLike | null> {
  const handle = await projectDB.getStoredHandle('projectsFolder');
  if (!handle || handle.kind !== 'directory') return null;
  const directory = handle as DirectoryHandleLike;
  if (typeof directory.queryPermission !== 'function') return directory;
  const permission = await directory.queryPermission({ mode: 'readwrite' });
  return permission === 'granted' ? directory : null;
}

async function isProjectFolder(handle: FileSystemDirectoryHandle): Promise<boolean> {
  try {
    await handle.getFileHandle(PROJECT_FILE_NAME);
    return true;
  } catch {
    return false;
  }
}

async function listProjectNames(folder: DirectoryHandleLike): Promise<string[]> {
  if (typeof folder.entries !== 'function') return [];
  const names: string[] = [];
  for await (const [name, entry] of folder.entries()) {
    if (entry.kind !== 'directory') continue;
    if (await isProjectFolder(entry as FileSystemDirectoryHandle)) names.push(name);
  }
  return names.sort((left, right) => left.localeCompare(right));
}

export async function handleListProjects(): Promise<ToolResult> {
  try {
    const folder = await grantedProjectsFolder();
    if (!folder) return { success: false, error: NO_GRANTED_FOLDER };

    const projects = await listProjectNames(folder);
    return {
      success: true,
      data: {
        projectsFolder: folder.name,
        projects,
        count: projects.length,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to list projects.',
    };
  }
}

export async function handleOpenProject(args: Record<string, unknown>): Promise<ToolResult> {
  const name = typeof args.name === 'string' ? args.name.trim() : '';
  const path = typeof args.path === 'string' ? args.path.trim() : '';

  if (!name && !path) {
    return { success: false, error: 'Provide either "name" (inside the granted projects folder) or "path" (Native Helper only).' };
  }

  try {
    // An absolute path only works through the Native Helper, which owns real
    // filesystem access; the FSA backend can only ever act on granted handles.
    if (path) {
      const loaded = await projectFileService.loadProject(path);
      if (!loaded) {
        return { success: false, error: `Could not open "${path}". Opening by absolute path needs the Native Helper to be running.` };
      }
      // loadProject only opens the file and stores the handle; the timeline and
      // media stores stay on the previous project until they are hydrated.
      await loadProjectToStores();
      return { success: true, data: { opened: path, backend: 'native' } };
    }

    const folder = await grantedProjectsFolder();
    if (!folder) return { success: false, error: NO_GRANTED_FOLDER };

    let projectHandle: FileSystemDirectoryHandle;
    try {
      projectHandle = await folder.getDirectoryHandle(name);
    } catch {
      const available = await listProjectNames(folder);
      return {
        success: false,
        error: `No project named "${name}" in ${folder.name}. Available: ${available.join(', ') || 'none'}`,
      };
    }

    if (!(await isProjectFolder(projectHandle))) {
      return { success: false, error: `"${name}" exists but has no ${PROJECT_FILE_NAME}, so it is not a project folder.` };
    }

    const loaded = await projectFileService.loadProject(projectHandle);
    if (!loaded) return { success: false, error: `Failed to load project "${name}".` };
    await loadProjectToStores();

    const projectData = projectFileService.getProjectData();
    return {
      success: true,
      data: {
        opened: name,
        backend: 'fsa',
        projectName: projectData?.name ?? name,
        activeCompositionId: projectData?.activeCompositionId ?? null,
        settings: projectData?.settings ?? null,
      },
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to open project.',
    };
  }
}
