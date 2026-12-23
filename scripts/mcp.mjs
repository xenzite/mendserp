#!/usr/bin/env node
// Mendserp MCP server — stdio JSON-RPC, zero dependencies.
//   node scripts/mcp.mjs        (or: npx mendserp mcp)
// Tools: audit, fix-plan (dry-run only), drift, crawl, intel.
// Configure your MCP client to launch this command; see docs/MCP.md.
// stdout is protocol-only; diagnostics go to stderr.
import { serveMcpStdio } from './lib/mcp.mjs';

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.error('Usage: node scripts/mcp.mjs\nStarts the Mendserp MCP server on stdio (newline-delimited JSON-RPC 2.0).\nTools: audit, fix-plan, drift, crawl, intel. See docs/MCP.md.');
  process.exit(0);
}
await serveMcpStdio();
