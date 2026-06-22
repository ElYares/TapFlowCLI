import type { CheckStatus } from "../core/doctor.js";

const ICONS: Record<CheckStatus, string> = {
  ok: "[ok]  ",
  warn: "[warn]",
  fail: "[fail]",
  skip: "[skip]",
};

export function statusIcon(status: CheckStatus): string {
  return ICONS[status];
}

export function out(line = ""): void {
  process.stdout.write(`${line}\n`);
}

export function err(line = ""): void {
  process.stderr.write(`${line}\n`);
}
