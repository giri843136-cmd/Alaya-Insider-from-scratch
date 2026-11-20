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

  it("glob is overridden to 14.0.2", () => {
    const raw = fs.readFileSync(PACKAGE_PATH, "utf-8");
    const pkg = JSON.parse(raw);
    expect(pkg.overrides?.glob).toBe("14.0.2");
  });

  it("@typescript-eslint/typescript-estree minimatch is overridden to 11.0.1", () => {
    const raw = fs.readFileSync(PACKAGE_PATH, "utf-8");
    const pkg = JSON.parse(raw);
    const actual = pkg.overrides?.[`@typescript-eslint/typescript-estree`]?.minimatch;
    expect(actual).toBe("11.0.1");
  });
});