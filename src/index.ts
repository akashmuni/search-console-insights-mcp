#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createGsc } from "./gsc.js";
import { keyFile, login } from "./login.js";
import { createServer } from "./server.js";

const [command, file] = process.argv.slice(2);
if (command === "login") {
  try {
    if (!file) throw new Error("Usage: search-console-insights-mcp login /path/to/oauth-client.json");
    console.error(`Signed in. Saved to ${await login(file)}`);
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  }
} else {
  const saved = keyFile();
  if (saved) process.env.GOOGLE_APPLICATION_CREDENTIALS = saved;
  await createServer(createGsc()).connect(new StdioServerTransport());
}
