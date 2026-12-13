#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { measure } = require('./measure.cjs');

function printUsage(stream) {
  stream.write(
    'Usage:\n' +
      '  node tools/gait_check/cli.cjs <path-to-frames.json>\n' +
      '  node tools/gait_check/cli.cjs --stdin\n' +
      '  node tools/gait_check/cli.cjs -\n',
  );
}

function readStdin() {
  return fs.readFileSync(0, 'utf8');
}

function runCli(argv, io = {}) {
  const stdout = io.stdout || process.stdout;
  const stderr = io.stderr || process.stderr;
  const stdinContent = io.stdin;

  if (argv.length !== 1) {
    printUsage(stderr);
    return 2;
  }

  const arg = argv[0];
  if (arg === '--help' || arg === '-h') {
    printUsage(stdout);
    return 0;
  }

  let raw;
  try {
    if (arg === '--stdin' || arg === '-') {
      raw = stdinContent !== undefined ? stdinContent : readStdin();
    } else if (arg.startsWith('-')) {
      stderr.write(`Unknown flag: ${arg}\n`);
      printUsage(stderr);
      return 2;
    } else {
      const resolved = path.resolve(process.cwd(), arg);
      raw = fs.readFileSync(resolved, 'utf8');
    }
  } catch (err) {
    stderr.write(`Failed to read input: ${err.message}\n`);
    return 1;
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    stderr.write(`Invalid JSON input: ${err.message}\n`);
    return 1;
  }

  try {
    const report = measure(parsed);
    stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return 0;
  } catch (err) {
    stderr.write(`Validation/measurement error: ${err.message}\n`);
    return 1;
  }
}

function main() {
  process.exitCode = runCli(process.argv.slice(2));
}

if (require.main === module) {
  main();
}

module.exports = { runCli, main };
