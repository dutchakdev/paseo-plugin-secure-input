import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildView } from "../server/core/view";
import { RequestViewSchema } from "../shared/view";
import { agent, harness, read, submit } from "./registry-harness";
import { validateEntries } from "../server/core/entries";
import { holdDirectory } from "../server/io/directory";
import { DropStore, filePath, setPath } from "../server/io/drop";
import { readPrivateFile } from "../server/io/private-file";
import { isDeviceName, onWindows } from "../server/io/windows";
import { codeOf, codeOfAsync, tempDir } from "./helpers";

const ID = `r_${"7f3a".repeat(8)}`;
const bytes = (text: string) => new TextEncoder().encode(text);

describe("isDeviceName", () => {
  it("knows the names Windows gives to devices, in any letter case, and only on Windows", () => {
    for (const name of ["NUL", "nul", "CON", "Aux", "PRN", "COM1", "lpt9"]) {
      expect(isDeviceName(name, true), name).toBe(true);
      expect(isDeviceName(name, false), name).toBe(false);
    }
    for (const name of ["NULL", "CONFIG", "COM", "COM10", "API_KEY", "_NUL"]) expect(isDeviceName(name, true), name).toBe(false);
  });
});

it("delivers two sealed fields to separate files and releases the set on the agent's request", async () => {
  const { dataDir, registry, dropRoot } = harness(tempDir("si [delivery] "));
  await holdDirectory(dataDir, "data");
  try {
    if (onWindows) {
      expect(await codeOfAsync(() => registry.create(agent(), { fields: [{ key: "NUL" }] }))).toBe("invalid_request");
    }
    const fields = [{ key: "FIRST" }, { key: "SECOND" }];
    const { requestId } = await registry.create(agent(), { fields });
    const view = RequestViewSchema.parse(buildView(registry, requestId));
    expect(view.windowsKeys ?? false).toBe(onWindows);
    const entries = [{ key: "FIRST", value: "sample-first" }, { key: "SECOND", value: "sample-second" }];
    expect(await submit(registry, requestId, entries)).toEqual({ ok: true, state: "delivered" });
    for (const { key, value } of entries) expect(read(filePath(dropRoot, requestId, key))).toBe(value);
    expect(await registry.release(agent().agentId, requestId)).toMatchObject({ state: "released", releasedBy: "agent" });
    expect(existsSync(setPath(dropRoot, requestId))).toBe(false);
  } finally {
    await registry.shutdown();
  }
});

/** The entries of a path's access list, as `icacls` prints them: `ACCOUNT:(flags)`. */
function accessList(path: string): string[] {
  const output = execFileSync("icacls.exe", [path], { encoding: "utf8" });
  return output
    .slice(path.length)
    .split(/\r?\n\r?\n/)[0]!
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

describe.runIf(onWindows)("on Windows", () => {
  const account = onWindows ? execFileSync(join(process.env.SystemRoot ?? "C:\\Windows", "System32", "whoami.exe"), { encoding: "utf8" }).trim().toLowerCase() : "";

  it("gives the drop, a set and its files to this account alone, also when others had access before", async () => {
    const root = join(tempDir(), "drop");
    mkdirSync(root);
    execFileSync("icacls.exe", [root, "/grant", "*S-1-1-0:(OI)(CI)R", "/q"]);
    expect(accessList(root).length).toBeGreaterThan(1);
    await new DropStore(root).write(ID, [{ key: "API_KEY", bytes: bytes("value") }]);
    for (const path of [root, setPath(root, ID), filePath(root, ID, "API_KEY")]) {
      const entries = accessList(path);
      expect(entries, path).toHaveLength(1);
      expect(entries[0]!.toLowerCase(), path).toMatch(/:(\(i\))?(\(oi\)\(ci\))?\(f\)$/);
      expect(entries[0]!.toLowerCase().startsWith(`${account}:`), path).toBe(true);
    }
  });

  it("rechecks the same directory when its access list changes between writes", async () => {
    const root = join(tempDir("si user's [drop] "), "drop");
    const store = new DropStore(root);
    await store.hold();
    execFileSync("icacls.exe", [root, "/grant", "*S-1-1-0:(OI)(CI)R", "/q"]);
    expect(accessList(root).length).toBeGreaterThan(1);
    await store.write(ID, [{ key: "FIRST", bytes: bytes("sample") }]);
    expect(accessList(root)).toHaveLength(1);
    expect(accessList(filePath(root, ID, "FIRST"))).toHaveLength(1);
  });

  it("writes bytes as given, keeps a set that is there, releases it and sweeps the rest", async () => {
    const root = join(tempDir("si drop-"), "drop");
    const store = new DropStore(root);
    await store.write(ID, [{ key: "BINARY", bytes: new Uint8Array([0, 13, 10, 255]) }]);
    expect([...readFileSync(filePath(root, ID, "BINARY"))]).toEqual([0, 13, 10, 255]);
    expect(await codeOfAsync(() => store.write(ID, [{ key: "BINARY", bytes: bytes("other") }]))).toBe("write_failed");
    expect(readdirSync(root)).toHaveLength(1);
    expect(await store.release(ID)).toBe("removed");
    writeFileSync(join(root, "stray"), "");
    expect(await store.sweep()).toMatchObject({ removed: 1, stuck: 0 });
    expect(readdirSync(root)).toEqual([]);
  });

  it("refuses a junction in place of a directory, and leaves what it points to alone", async () => {
    const base = tempDir();
    const outside = join(base, "outside");
    mkdirSync(outside);
    writeFileSync(join(outside, "keep"), "");
    const before = accessList(outside);
    const link = join(base, "drop");
    symlinkSync(outside, link, "junction");
    expect(await codeOfAsync(() => holdDirectory(link, "drop"))).toBe("service_unavailable");
    expect(await codeOfAsync(() => new DropStore(link).sweep())).toBe("service_unavailable");
    expect(await new DropStore(link).remove("keep")).toBe("stuck");
    expect(readdirSync(outside)).toEqual(["keep"]);
    expect(accessList(outside)).toEqual(before);
    expect(await codeOfAsync(() => readPrivateFile(link, 10))).toBe("write_failed");
  });

  it("removes no name that is a path, with either separator or a drive", async () => {
    const base = tempDir();
    const store = new DropStore(join(base, "drop"));
    await store.hold();
    writeFileSync(join(base, "keep"), "");
    for (const name of ["..\\keep", "../keep", "a\\..\\..\\keep", "C:keep"]) expect(await codeOfAsync(() => store.remove(name)), name).toBe("invalid_request");
    expect(existsSync(join(base, "keep"))).toBe(true);
  });

  it("refuses a key that is a device's name", () => {
    expect(codeOf(() => filePath("C:\\drop", ID, "NUL"))).toBe("invalid_request");
    expect(codeOf(() => validateEntries({ reason: "", fields: [] }, [{ key: "con", value: "x" }]))).toBe("invalid_request");
  });
});
