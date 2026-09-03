import { getToolPolicy } from '../aiTools/policy';
import { ATOMIC_EDITOR_TOOL_DEFINITIONS } from '../aiTools/editorToolCatalog';

export const MAX_KERNEL_TOOL_CALLS_PER_ROUND = 256 as const;

export type KernelEditorToolRisk = 'destructive' | 'mutating' | 'read-only';

export interface KernelEditorToolRequest {
  args: Record<string, unknown>;
  toolName: string;
}

function riskForTool(toolName: string): KernelEditorToolRisk | undefined {
  const policy = getToolPolicy(toolName);
  if (
    !policy
    || !policy.allowedCallers.includes('chat')
    || policy.localFileAccess
    || policy.sensitiveDataAccess
  ) return undefined;
  if (policy.readOnly) return 'read-only';
  return policy.riskLevel === 'high' ? 'destructive' : 'mutating';
}

let dispatchableToolNames: Set<string> | null = null;

function knownToolNames(): Set<string> {
  if (!dispatchableToolNames) {
    dispatchableToolNames = new Set(
      ATOMIC_EDITOR_TOOL_DEFINITIONS
        .map((tool) => tool.function.name)
        .filter((name) => riskForTool(name) !== undefined),
    );
  }
  return dispatchableToolNames;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseKernelEditorToolRequest(value: unknown): KernelEditorToolRequest | null {
  if (!isRecord(value) || !Object.hasOwn(value, 'toolName') || !Object.hasOwn(value, 'args')) {
    return null;
  }
  if (
    Object.keys(value).some((key) => key !== 'toolName' && key !== 'args')
    || typeof value.toolName !== 'string'
    || !isRecord(value.args)
  ) {
    return null;
  }
  return knownToolNames().has(value.toolName)
    ? { args: value.args, toolName: value.toolName }
    : null;
}

export function parseKernelEditorToolBatch(value: unknown): KernelEditorToolRequest[] | null {
  if (
    !isRecord(value)
    || Object.keys(value).length !== 1
    || !Object.hasOwn(value, 'requests')
    || !Array.isArray(value.requests)
    || value.requests.length === 0
    || value.requests.length > MAX_KERNEL_TOOL_CALLS_PER_ROUND
  ) return null;
  const parsed = value.requests.map(parseKernelEditorToolRequest);
  return parsed.every((request): request is KernelEditorToolRequest => request !== null)
    ? parsed
    : null;
}

export function getKernelEditorToolRisk(toolName: string): KernelEditorToolRisk | undefined {
  return riskForTool(toolName);
}
