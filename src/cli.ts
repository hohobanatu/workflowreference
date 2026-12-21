import { readFileSync } from 'node:fs';
import { TextDecoder } from 'node:util';
import { pathToFileURL } from 'node:url';
import { checkTexts } from './reference.js';
import type { CheckResult } from './types.js';

function readUtf8(path: string): string {
  return new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(path));
}

function invalidResult(message: string): CheckResult {
  return { output: { version: 1, verdict: 'invalid', error: message }, exitCode: 3 };
}

function inputPaths(args: string[]): { scenario: string; trace: string } {
  if (args[0] !== 'check') throw new Error('expected the check command');
  let scenario: string | undefined;
  let trace: string | undefined;
  for (let index = 1; index < args.length; index += 1) {
    const argument = args[index];
    const value = args[index + 1];
    if (argument === '--scenario' && value !== undefined) {
      scenario = value;
      index += 1;
    } else if (argument === '--trace' && value !== undefined) {
      trace = value;
      index += 1;
    } else {
      throw new Error('unknown or incomplete command argument');
    }
  }
  if (scenario === undefined || trace === undefined) throw new Error('scenario and trace paths are required');
  return { scenario, trace };
}

export function main(args: string[] = process.argv.slice(2)): number {
  let result: CheckResult;
  try {
    const paths = inputPaths(args);
    result = checkTexts(readUtf8(paths.scenario), readUtf8(paths.trace));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'unable to read input';
    result = invalidResult(message);
  }
  process.stdout.write(`${JSON.stringify(result.output)}\n`);
  return result.exitCode;
}

const invoked = process.argv[1];
if (invoked !== undefined && import.meta.url === pathToFileURL(invoked).href) {
  process.exitCode = main();
}
