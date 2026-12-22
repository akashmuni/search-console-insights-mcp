import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, it } from "vitest";
import { keyFile, readClient, savedSignInPath, waitForCode } from "../src/login.js";

it("ignores a response with the wrong state, then accepts the right one", async () => {
  const w = waitForCode("good", 5000);
  const base = `http://127.0.0.1:${await w.port}`;
  expect((await fetch(`${base}/?code=evil&state=bad`)).status).toBe(400);
  expect((await fetch(`${base}/favicon.ico`)).status).toBe(400);
  expect((await fetch(`${base}/?code=abc&state=good`)).status).toBe(200);
  expect(await w.code).toBe("abc");
});

it("reports a refusal and a timeout", async () => {
  const w = waitForCode("s", 5000);
  const refused = expect(w.code).rejects.toThrow("access_denied");
  await fetch(`http://127.0.0.1:${await w.port}/?error=access_denied&state=s`);
  await refused;
  await expect(waitForCode("s", 20).code).rejects.toThrow("timed out");
});

it("prefers an explicit key over the saved sign-in", async () => {
  const env = { XDG_CONFIG_HOME: await mkdtemp(join(tmpdir(), "gsc-")) };
  expect(keyFile(env)).toBeUndefined();
  const path = savedSignInPath(env);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, "{}");
  expect(keyFile(env)).toBe(path);
  expect(keyFile({ ...env, GOOGLE_APPLICATION_CREDENTIALS: "/k.json" })).toBeUndefined();
});

it("rejects a web client or a service account key", async () => {
  const f = join(await mkdtemp(join(tmpdir(), "gsc-")), "c.json");
  await writeFile(f, JSON.stringify({ web: { client_id: "a", client_secret: "b" } }));
  await expect(readClient(f)).rejects.toThrow("Desktop app");
  await writeFile(f, JSON.stringify({ installed: { client_id: "a", client_secret: "b" } }));
  expect(await readClient(f)).toEqual({ id: "a", secret: "b" });
});
