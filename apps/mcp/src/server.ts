import express from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { env } from './env.js';
import { registerReadTools } from './tools/read.js';
import { registerWriteTools } from './tools/write.js';

/**
 * Coach tools MCP server (stateless Streamable HTTP).
 * Connect it in Claude as a custom connector:  https://<host>/mcp/<MCP_SECRET>
 *
 * Security note: the secret path is a stopgap for a single-user deployment.
 * Replace it with OAuth before anyone else uses the app (docs/roadmap.md).
 */

export function buildServer(): McpServer {
  const server = new McpServer(
    { name: 'steady-coach-tools', version: '0.1.0' },
    {
      instructions:
        'Coach tools for the Steady personal training app. Follow the steady-coach skill. Start with get_athlete_overview. ' +
        'Never invent numbers: use calculate_nutrition_targets and suggest_progression. Every write needs a one-line why and plain-language science. ' +
        'If any red flag appears, call flag_concern before anything else.',
    },
  );
  registerReadTools(server);
  registerWriteTools(server);
  return server;
}

const app = express();
app.use(express.json({ limit: '1mb' }));

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

app.post('/mcp/:secret', async (req, res) => {
  if (req.params.secret !== env.secret) {
    res.status(404).end();
    return;
  }
  const server = buildServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on('close', () => {
    void transport.close();
    void server.close();
  });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error('MCP request failed', err);
    if (!res.headersSent) {
      res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal server error' }, id: null });
    }
  }
});

// Stateless mode: GET/DELETE are not supported.
app.all('/mcp/:secret', (_req, res) => {
  res.status(405).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null });
});

app.listen(env.port, () => {
  console.log(`steady coach tools listening on :${env.port}  (POST /mcp/<secret>)`);
});
