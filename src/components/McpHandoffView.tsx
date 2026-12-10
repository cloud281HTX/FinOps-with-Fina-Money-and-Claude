import React, { useState } from 'react';

const MCP_JSON_SNIPPET = `{
  "mcpServers": {
    "finops-portal": {
      "command": "node",
      "args": ["mcp/finops-mcp-server.mjs"]
    }
  }
}`;

export const McpHandoffView: React.FC = () => {
  const [rpcOutput, setRpcOutput] = useState<string>('');
  const [isCalling, setIsCalling] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const httpEndpoint = `${origin}/api/mcp`;
  const stdioCmd = 'claude mcp add finops-portal -- node mcp/finops-mcp-server.mjs';
  const httpCmd = `claude mcp add --transport http finops-portal ${httpEndpoint}`;

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
  };

  const runMcpRpc = async (method: string, params: Record<string, unknown> = {}) => {
    setIsCalling(true);
    try {
      const res = await fetch('/api/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: Date.now(),
          method,
          params,
        }),
      });
      const json = await res.json();
      setRpcOutput(JSON.stringify(json, null, 2));
    } catch (err) {
      setRpcOutput(
        JSON.stringify(
          { error: err instanceof Error ? err.message : 'Failed to reach /api/mcp' },
          null,
          2
        )
      );
    } finally {
      setIsCalling(false);
    }
  };

  return (
    <main className="flex-1 p-4 sm:p-8 max-w-6xl w-full mx-auto flex flex-col gap-6">
      {/* Handoff Overview Cards */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-6 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                Recommended for Full Build & Edit Takeover
              </span>
              <h2 className="font-headline text-title-lg text-light-on-surface mt-2">
                1. Local Claude Code Stdio MCP (.mcp.json)
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                Includes <span className="font-mono">mcp/finops-mcp-server.mjs</span>, project <span className="font-mono">.mcp.json</span>, and <span className="font-mono">CLAUDE.md</span>. Export or clone the repository locally and launch <span className="font-mono">claude</span>—Claude Code auto-discovers the MCP tools to run builds, TypeScript checks, Firestore rule linting, and CSV mapping audits.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                CLI Registration Command
              </span>
              <button
                type="button"
                onClick={() => copyText('stdio', stdioCmd)}
                className="px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
              >
                {copiedKey === 'stdio' ? 'Copied' : 'Copy Command'}
              </button>
            </div>
            <pre className="p-3 rounded bg-light-surface-container-low border border-light-outline-variant font-mono text-mono-sm text-light-on-surface overflow-x-auto">
              {stdioCmd}
            </pre>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Included .mcp.json Configuration
              </span>
              <button
                type="button"
                onClick={() => copyText('mcpjson', MCP_JSON_SNIPPET)}
                className="px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
              >
                {copiedKey === 'mcpjson' ? 'Copied' : 'Copy JSON'}
              </button>
            </div>
            <pre className="p-3 rounded bg-light-surface-container-low border border-light-outline-variant font-mono text-mono-sm text-light-on-surface overflow-x-auto">
              {MCP_JSON_SNIPPET}
            </pre>
          </div>
        </article>

        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-6 flex flex-col gap-4">
          <div>
            <span className="px-2.5 py-0.5 rounded-full bg-info-container text-on-info-container font-label text-label-sm">
              Live JSON-RPC 2.0 Endpoint
            </span>
            <h2 className="font-headline text-title-lg text-light-on-surface mt-2">
              2. Remote HTTP MCP Endpoint (/api/mcp)
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
              Exposes FinOps schema resources, QuickBooks/Xero header validation, and live server diagnostics over HTTP JSON-RPC 2.0. Note: AI Studio&apos;s preview Cloud Run URL enforces browser auth cookies unless shared or run locally, so use the local <span className="font-mono">.mcp.json</span> server when editing code directly.
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                HTTP Transport Endpoint
              </span>
              <button
                type="button"
                onClick={() => copyText('httpurl', httpEndpoint)}
                className="px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
              >
                {copiedKey === 'httpurl' ? 'Copied' : 'Copy URL'}
              </button>
            </div>
            <pre className="p-3 rounded bg-light-surface-container-low border border-light-outline-variant font-mono text-mono-sm text-light-on-surface overflow-x-auto">
              {httpEndpoint}
            </pre>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Claude Code HTTP MCP Command
              </span>
              <button
                type="button"
                onClick={() => copyText('httpcmd', httpCmd)}
                className="px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
              >
                {copiedKey === 'httpcmd' ? 'Copied' : 'Copy Command'}
              </button>
            </div>
            <pre className="p-3 rounded bg-light-surface-container-low border border-light-outline-variant font-mono text-mono-sm text-light-on-surface overflow-x-auto">
              {httpCmd}
            </pre>
          </div>
        </article>
      </section>

      {/* Interactive Live MCP Inspector */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-headline text-title-lg text-light-on-surface">
              Interactive MCP Server Inspector (/api/mcp)
            </h3>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Test live MCP JSON-RPC 2.0 handshake, tools, and resources exposed for Claude Code.
            </p>
          </div>
          {isCalling && (
            <span className="font-mono text-mono-sm text-light-primary">
              Executing RPC...
            </span>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => runMcpRpc('initialize')}
            className="px-3.5 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container cursor-pointer"
          >
            1. initialize
          </button>
          <button
            type="button"
            onClick={() => runMcpRpc('tools/list')}
            className="px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
          >
            2. tools/list
          </button>
          <button
            type="button"
            onClick={() => runMcpRpc('resources/list')}
            className="px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
          >
            3. resources/list
          </button>
          <button
            type="button"
            onClick={() =>
              runMcpRpc('tools/call', { name: 'get_project_overview', arguments: {} })
            }
            className="px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
          >
            Call: get_project_overview
          </button>
          <button
            type="button"
            onClick={() =>
              runMcpRpc('tools/call', { name: 'get_server_diagnostics', arguments: {} })
            }
            className="px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
          >
            Call: get_server_diagnostics
          </button>
          <button
            type="button"
            onClick={() =>
              runMcpRpc('tools/call', {
                name: 'validate_csv_mapping',
                arguments: {
                  headers: ['InvoiceNumber', 'ContactName', 'EmailAddress', 'DueDate', 'Total', 'Status'],
                  target: 'invoices',
                },
              })
            }
            className="px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface-container-lowest font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
          >
            Call: validate_csv_mapping
          </button>
        </div>

        <pre className="p-4 rounded bg-light-surface-container-low border border-light-outline-variant font-mono text-mono-sm text-light-on-surface min-h-48 max-h-96 overflow-auto whitespace-pre-wrap break-words">
          {rpcOutput || '// Click any MCP JSON-RPC action above to inspect the live response.'}
        </pre>
      </section>
    </main>
  );
};
