#!/usr/bin/env node
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

/**
 * Emit up to 10 GitHub Actions `::error::` annotations naming failing suites
 * and test blocks (never generic `● Console` headers), plus `::warning::`
 * summary lines for Test Suites / Tests counts.
 */
export function formatJestAnnotations(logText, exitStatus) {
  const status = Number.isFinite(Number(exitStatus)) ? Number(exitStatus) : 1;
  if (status === 0) return { output: '', exitCode: 0 };

  const lines = String(logText || '').split(/\r?\n/);
  const failSuites = lines.filter((line) => /^FAIL /.test(line));
  const testBlocks = [];
  const seenBlocks = new Set();
  for (const line of lines) {
    if (!/^  ● /.test(line) || /^  ● Console/.test(line)) continue;
    const stripped = line.replace(/^  ● /, '').replace(/^(.*) › .*$/, '$1');
    if (!seenBlocks.has(stripped)) {
      seenBlocks.add(stripped);
      testBlocks.push(`FAILED: ${stripped}`);
    }
  }
  testBlocks.sort();

  const outLines = ['::error::Full regression suite failed — failing suites follow.'];
  for (const entry of [...failSuites, ...testBlocks].slice(0, 9)) {
    outLines.push(`::error::${entry}`);
  }
  for (const line of lines) {
    if (/^(Test Suites|Tests):/.test(line)) {
      outLines.push(`::warning::${line}`);
    }
  }

  return { output: outLines.join('\n') + '\n', exitCode: status };
}

const isCli =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isCli) {
  const [, , logPath = 'artifacts/jest-full.log', statusArg = '1'] = process.argv;
  const status = parseInt(statusArg, 10);
  const resolvedStatus = Number.isFinite(status) ? status : 1;
  if (resolvedStatus === 0) {
    process.exit(0);
  }
  const content = fs.existsSync(logPath) ? fs.readFileSync(logPath, 'utf8') : '';
  const { output, exitCode } = formatJestAnnotations(content, resolvedStatus);
  if (output) process.stdout.write(output);
  process.exit(exitCode);
}
