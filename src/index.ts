#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createGsc } from "./gsc.js";
import { createServer } from "./server.js";

await createServer(createGsc()).connect(new StdioServerTransport());
