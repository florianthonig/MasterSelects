// Project Tool Definitions
//
// Whole projects, not compositions inside one. Creating a project still needs the
// editor UI (the folder picker requires a user gesture) or scripts/create-project.mjs,
// but once a projects folder has been granted these open it without prompting.

import type { ToolDefinition } from '../types';

export const projectToolDefinitions: ToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'listProjects',
      description: 'List the projects in the granted projects folder. Use this before openProject to discover valid names. Fails with guidance if no projects folder has been granted yet.',
      parameters: {
        type: 'object',
        properties: {},
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'openProject',
      description: 'Open a project by name from the granted projects folder, replacing whatever is currently open. Unsaved changes in the current project are lost, so save first. A project can be laid out on disk beforehand with scripts/create-project.mjs and then opened here.',
      parameters: {
        type: 'object',
        properties: {
          name: {
            type: 'string',
            description: 'Project folder name inside the granted projects folder, as returned by listProjects.',
          },
          path: {
            type: 'string',
            description: 'Absolute path to a project folder. Requires the Native Helper to be running; prefer name.',
          },
        },
        required: [],
      },
    },
  },
];
