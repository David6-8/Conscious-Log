import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

test("build contains the Conscious Log product shell", async () => {
  const clientDir = new URL("../dist/client/assets/", import.meta.url);
  const files = (await readdir(clientDir)).filter((name) => name.endsWith(".js"));
  const client = (
    await Promise.all(files.map((name) => readFile(new URL(name, clientDir), "utf8")))
  ).join("\n");

  assert.match(client, /Conscious Log/i);
  assert.match(client, /What has your attention\?/i);
  assert.match(client, /Private by default/i);
});
