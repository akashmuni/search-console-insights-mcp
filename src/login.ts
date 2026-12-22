import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { CodeChallengeMethod, OAuth2Client } from "google-auth-library";

export const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";

export function savedSignInPath(env: NodeJS.ProcessEnv = process.env): string {
  return join(env.XDG_CONFIG_HOME || join(homedir(), ".config"), "search-console-insights-mcp", "credentials.json");
}

/** An explicit GOOGLE_APPLICATION_CREDENTIALS wins; otherwise use the saved sign-in if there is one. */
export function keyFile(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const saved = savedSignInPath(env);
  return env.GOOGLE_APPLICATION_CREDENTIALS || !existsSync(saved) ? undefined : saved;
}

export async function readClient(path: string): Promise<{ id: string; secret: string }> {
  const json = JSON.parse(await readFile(path, "utf8")) as { installed?: { client_id?: string; client_secret?: string } };
  const { client_id: id, client_secret: secret } = json.installed ?? {};
  if (!id || !secret) throw new Error("That file is not a Desktop app OAuth client. Create one in Google Cloud under Clients, with type Desktop app.");
  return { id, secret };
}

/** Resolves with the code Google sends back. Only a request carrying our own state value is accepted. */
export function waitForCode(state: string, timeoutMs = 300_000) {
  const server = createServer();
  const code = new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => finish(() => reject(new Error("Sign-in timed out. Run login again."))), timeoutMs);
    const finish = (then: () => void) => { clearTimeout(timer); server.close(); then(); };
    server.on("error", (e) => finish(() => reject(e)));
    server.on("request", (req, res) => {
      const q = new URL(req.url ?? "/", "http://127.0.0.1").searchParams;
      const got = q.get("code");
      const denied = q.get("error");
      if (q.get("state") !== state || (!got && !denied)) { res.writeHead(400).end("Not a sign-in response."); return; }
      res.writeHead(200, { "content-type": "text/plain; charset=utf-8", connection: "close" });
      res.end(got ? "Google sent the sign-in back. Return to your terminal." : "Sign-in was cancelled. You can close this tab.");
      finish(() => (got ? resolve(got) : reject(new Error(`Google did not grant access: ${denied}`))));
    });
  });
  const port = new Promise<number>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port));
  });
  return { port, code };
}

function openBrowser(url: string) {
  const [cmd, args] = process.platform === "darwin" ? ["open", [url]] as const
    : process.platform === "win32" ? ["rundll32", ["url.dll,FileProtocolHandler", url]] as const
    : ["xdg-open", [url]] as const;
  spawn(cmd, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
}

export async function login(clientPath: string, open = !process.env.NO_BROWSER): Promise<string> {
  const { id, secret } = await readClient(clientPath);
  const state = randomBytes(24).toString("base64url");
  const { port, code } = waitForCode(state);
  const client = new OAuth2Client({ clientId: id, clientSecret: secret, redirectUri: `http://127.0.0.1:${await port}` });
  const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync();
  const url = client.generateAuthUrl({
    access_type: "offline", prompt: "consent", scope: SCOPE, state,
    code_challenge: codeChallenge, code_challenge_method: CodeChallengeMethod.S256,
  });
  console.error(`Sign in to Google in your browser. If it did not open, visit:\n\n${url}\n`);
  if (open) openBrowser(url);
  const { tokens } = await client.getToken({ code: await code, codeVerifier });
  if (!tokens.refresh_token) throw new Error("Google did not return a lasting sign-in. Run login again.");
  if (!tokens.scope?.split(" ").includes(SCOPE)) throw new Error("Search Console access was not ticked. Run login again and allow it.");
  const path = savedSignInPath();
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await writeFile(path, JSON.stringify({ type: "authorized_user", client_id: id, client_secret: secret, refresh_token: tokens.refresh_token }), { mode: 0o600 });
  await chmod(path, 0o600);
  return path;
}
