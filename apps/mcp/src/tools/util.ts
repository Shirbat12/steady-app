import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

export function ok(data: unknown): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
}

export function fail(message: string, data?: unknown): CallToolResult {
  return {
    isError: true,
    content: [{ type: 'text', text: data === undefined ? message : `${message}\n${JSON.stringify(data, null, 2)}` }],
  };
}

/** Wrap a handler so thrown errors become tool errors the coach can read and act on. */
export function safe<A>(fn: (args: A) => Promise<CallToolResult>): (args: A) => Promise<CallToolResult> {
  return async (args: A) => {
    try {
      return await fn(args);
    } catch (e) {
      return fail(e instanceof Error ? e.message : String(e));
    }
  };
}
