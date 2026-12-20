import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, it } from "vitest";

const a = "sha256:" + "a".repeat(64);
const b = "sha256:" + "b".repeat(64);
const images = "redis:7@" + a + "\nstripe/mock:v1@" + b;
const dirs = [];
afterEach(() => {
  for (const item of dirs.splice(0)) rmSync(item, { recursive: true, force: true });
});

function run(extra = {}, op = "ensure") {
  const bin = mkdtempSync(path.join(os.tmpdir(), "compose-test-"));
  dirs.push(bin);
  const stub = `#!/bin/sh
if [ "$1" = compose ]; then
  [ "$STYLE" != standalone ] || exit 1
  shift
fi
case "$1" in
  version) exit 0 ;;
  config) [ "$2" = "--images" ] || exit 80
          echo "$IMAGES"; exit "$CONFIG" ;;
  image) [ "$2" = inspect ] && [ "$3" = --format ] || exit 81
         case "$5" in
            redis:*) echo "docker.io/library/redis@$A" ;;
            stripe/*) echo "stripe/mock@$B"; exit "$INSPECT" ;;
            *) exit 82 ;;
         esac ;;
  pull) echo "pull"; exit "$PULL" ;;
  *) exit 83 ;;
esac
`;
  for (const name of ["docker", "docker-compose"]) {
    writeFileSync(path.join(bin, name), stub, { mode: 0o700 });
  }
  return spawnSync("sh", ["scripts/services.sh", op], {
    encoding: "utf8",
    env: { PATH: bin + ":/usr/bin:/bin", IMAGES: images, CONFIG: "0", INSPECT: "0",
      PULL: "0", A: a, B: b, ...extra },
  });
}

it.each(["plugin", "standalone"])("reuses only pinned images with %s", (style) => {
  const r = run({ STYLE: style });
  expect(r.status).toBe(0);
  expect(r.stdout).toContain("All pinned");
});
it.each([
  { IMAGES: "" }, { IMAGES: "redis:7" }, { IMAGES: "redis@sha256:abc" },
  { B: a }, { INSPECT: "1" }, { CONFIG: "1" }, { A: a + "f" },
])("pulls when a complete match is unproven: %o", (extra) => {
  const r = run(extra);
  expect(r.status).toBe(0);
  expect(r.stdout).toBe("pull\n");
});
it("does not hide a failed registry pull", () => {
  expect(run({ B: a, PULL: "17" }).status).toBe(17);
});
it("keeps explicit pull unconditional", () => {
  expect(run({}, "pull").stdout).toBe("pull\n");
});
