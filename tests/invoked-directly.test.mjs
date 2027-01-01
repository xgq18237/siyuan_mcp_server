import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

test("invoking dist/index.js via a symlink (npx / .bin) starts the MCP stdio server", async () => {
  const dir = mkdtempSync(join(tmpdir(), "siyuan-mcp-bin-"));
  const linkPath = join(dir, "siyuan-mcp");
  const distIndex = resolve("dist/index.js");
  symlinkSync(distIndex, linkPath);

  try {
    const child = spawn(process.execPath, [linkPath], {
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env, SIYUAN_TOKEN: "test-token" },
    });

    const response = await new Promise((resolvePromise, rejectPromise) => {
      let stdout = "";
      let stderr = "";
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        rejectPromise(new Error(`Timed out waiting for MCP initialize response. stderr: ${stderr}`));
      }, 4000);

      child.stdout.on("data", (chunk) => {
        stdout += chunk.toString();
        const line = stdout.split("\n").find((l) => l.trim().startsWith("{"));
        if (line) {
          clearTimeout(timer);
          child.kill("SIGTERM");
          resolvePromise(JSON.parse(line));
        }
      });

      child.stderr.on("data", (chunk) => {
        stderr += chunk.toString();
      });

      child.on("exit", (code) => {
        if (!stdout.includes("{")) {
          clearTimeout(timer);
          rejectPromise(new Error(`Process exited prematurely with code ${code} before responding (stderr: ${stderr})`));
        }
      });

      const initReq = JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: { name: "regression-test", version: "1.0.0" },
        },
      });
      child.stdin.write(initReq + "\n");
    });

    assert.equal(response.id, 1);
    assert.equal(response.result.serverInfo.name, "siyuan-mcp");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
