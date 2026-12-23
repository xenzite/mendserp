# Mendserp MCP server — any MCP client

Mendserp ships a [Model Context Protocol](https://modelcontextprotocol.io)
server over **stdio** (newline-delimited JSON-RPC 2.0), zero dependencies.
Any MCP client — Claude Code, Codex, Cursor, VS Code, Windsurf, Gemini CLI,
or your own code — can call Mendserp as tools instead of shelling out and
parsing Markdown.

```bash
node scripts/mcp.mjs     # from a clone
npx mendserp mcp         # once the npm package is published
```

stdout is protocol-only; diagnostics go to stderr.

## Tools

| Tool | Arguments | Returns |
| --- | --- | --- |
| `audit` | `target` (URL/file/folder), `base?`, `crawl?`, `maxPages?`, `configPath?`, `allowPrivate?` | Clean audit JSON: score, per-page checks with proof, top fixes. Honours `mendserp.config.json` |
| `fix-plan` | `target` (local file/folder), `base?`, `framework?` | Dry-run fix plan (exact tags/files + MANUAL items). **Never writes** — applying is a human-approved CLI step: `node scripts/fix.mjs <target> --write` |
| `drift` | `baselinePath`+`currentPath` or inline `baseline`+`current` objects | Fixed / regressed / still-failing per page, before/after observed values, weight attribution |
| `crawl` | `url`, `maxPages?`, `maxDepth?`, `concurrency?`, `configPath?`, `allowPrivate?` | BFS crawl result: site score, per-URL evidence, crawl issues, deep sitemap/robots/schema validation |
| `intel` | `target` (local folder), `base?`, `framework?`, `mode?` (`all`/`graph`/`content`/`images`/`fix-plan`) | Link graph, content, image and framework fix-plan intelligence |

Safety rules are the same as the CLI: SSRF guard on every remote fetch
(`allowPrivate` only for your own local dev server), robots.txt respected,
nothing invented, no ranking guarantees. Tool failures come back as MCP
`isError` results with a readable message; unknown tools/methods are
JSON-RPC errors (`-32602` / `-32601`).

## Configure your client

Replace `/path/to/mendserp` with your clone's absolute path. Once the npm
package is published, `command: "npx", args: ["-y", "mendserp", "mcp"]`
works everywhere below instead.

### Claude Code

```bash
claude mcp add mendserp -- node /path/to/mendserp/scripts/mcp.mjs
```

Or in `.mcp.json` at your project root:

```json
{ "mcpServers": { "mendserp": { "command": "node", "args": ["/path/to/mendserp/scripts/mcp.mjs"] } } }
```

### Codex

In `~/.codex/config.toml`:

```toml
[mcp_servers.mendserp]
command = "node"
args = ["/path/to/mendserp/scripts/mcp.mjs"]
```

### Cursor

In `.cursor/mcp.json` (project) or `~/.cursor/mcp.json` (global):

```json
{ "mcpServers": { "mendserp": { "command": "node", "args": ["/path/to/mendserp/scripts/mcp.mjs"] } } }
```

### VS Code (Copilot agent mode)

In `.vscode/mcp.json`:

```json
{ "servers": { "mendserp": { "type": "stdio", "command": "node", "args": ["/path/to/mendserp/scripts/mcp.mjs"] } } }
```

### Windsurf

In `~/.codeium/windsurf/mcp_config.json`:

```json
{ "mcpServers": { "mendserp": { "command": "node", "args": ["/path/to/mendserp/scripts/mcp.mjs"] } } }
```

### Gemini CLI

In `~/.gemini/settings.json`:

```json
{ "mcpServers": { "mendserp": { "command": "node", "args": ["/path/to/mendserp/scripts/mcp.mjs"] } } }
```

### Any other MCP client

Launch `node /path/to/mendserp/scripts/mcp.mjs` as a stdio server. It
speaks `initialize`, `ping`, `tools/list` and `tools/call` (protocol
`2024-11-05`, echoing your client's version).

## Try it by hand

```bash
printf '%s\n%s\n%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"manual","version":"0"}}}' \
  '{"jsonrpc":"2.0","method":"notifications/initialized"}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"audit","arguments":{"target":"./dist","base":"https://example.com"}}}' \
  | node scripts/mcp.mjs
```

Then ask your agent: *"Audit ./dist with Mendserp, show me the score and
top fixes with evidence, then give me the dry-run fix plan."*
