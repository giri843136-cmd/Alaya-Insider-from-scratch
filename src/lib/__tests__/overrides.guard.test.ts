import fs from "fs";
import path from "path";

const PACKAGE_PATH = path.join(process.cwd(), "package.json");

describe("package.json overrides compliance", () => {
  it("handlebars is overridden to 4.7.10", () => {
    const raw = fs.readFileSync(PACKAGE_PATH, "utf-8");
    const pkg = JSON.parse(raw);
    expect(pkg.overrides?.handlebars).toBe("4.7.10");
  });

  it("zod is overridden to 4.6.6", () => {
    const raw = fs.readFileSync(PACKAGE_PATH, "utf-8");
    const pkg = JSON.parse(raw);
    expect(pkg.overrides?.zod).toBe("4.6.6");
  });

  it("source-map-js is overridden to 1.2.2", () => {
    const raw = fs.readFileSync(PACKAGE_PATH, "utf-8");
    const pkg = JSON.parse(raw);
    expect(pkg.overrides?.["source-map-js"]).toBe("1.2.2");
  });

  it("postcss-selector-parser is overridden to 6.1.5", () => {
    const raw = fs.readFileSync(PACKAGE_PATH, "utf-8");
    const pkg = JSON.parse(raw);
    expect(pkg.overrides?.["postcss-selector-parser"]).toBe("6.1.5");
  });

  // 2026-12-31: pin newly patched releases; do not allow a downgrade to the
  // previous vulnerable glob/minimatch versions. The audit gate remains required.
  it("glob and affected transitive dependencies are overridden to patched versions", () => {
    const raw = fs.readFileSync(PACKAGE_PATH, "utf-8");
    const pkg = JSON.parse(raw);
    expect(pkg.overrides?.glob).toBe("15.0.20");
    expect(pkg.overrides?.flatted).toBe("3.5.0");
    expect(pkg.overrides?.["js-yaml@^3"]).toBe("3.15.3");
    expect(pkg.overrides?.["minimatch@^11"]).toBe("11.0.31");
    // PR #399 upgraded nodemailer from ^10.6.5 to exact patched 10.6.7.
    expect(pkg.dependencies?.nodemailer).toBe("10.6.7");
  });

  // 2026-12-02: minimatch 7.0.0–11.0.7 carries three advisories, one of them
  // high (GHSA-g3hv-75wg-m249, GHSA-cf2h-pxjq-68xw, GHSA-c859-jr93-m5j4) — the
  // `npm audit --audit-level=high` gate in CI failed on dev-only paths with no
  // dependency change in the PR. Both nested copies are pinned to the patched
  // release instead; production dependencies were never affected (0 findings).
  it("@typescript-eslint/typescript-estree minimatch is overridden to a patched 11.0.x", () => {
    const raw = fs.readFileSync(PACKAGE_PATH, "utf-8");
    const pkg = JSON.parse(raw);
    const actual = pkg.overrides?.[`@typescript-eslint/typescript-estree`]?.minimatch;
    expect(actual).toBe("11.0.31");
  });

  it("test-exclude minimatch is overridden to a patched 11.0.x", () => {
    const raw = fs.readFileSync(PACKAGE_PATH, "utf-8");
    const pkg = JSON.parse(raw);
    expect(pkg.overrides?.["test-exclude"]?.minimatch).toBe("11.0.31");
  });

  it("ws test dependency is pinned to the patched 8.23.4 release", () => {
    const raw = fs.readFileSync(PACKAGE_PATH, "utf-8");
    const pkg = JSON.parse(raw);
    expect(pkg.overrides?.ws).toBe("8.23.4");
  });

  it("the lockfile contains the exact patched development-only dependencies", () => {
    const lock = JSON.parse(fs.readFileSync(path.join(process.cwd(), "package-lock.json"), "utf-8"));
    for (const [name, version] of [["glob", "15.0.20"], ["minimatch", "11.0.31"], ["ws", "8.23.4"]]) {
      const entry = lock.packages?.[`node_modules/${name}`];
      expect(entry?.version).toBe(version);
      expect(entry?.dev).toBe(true);
    }
  });
});
