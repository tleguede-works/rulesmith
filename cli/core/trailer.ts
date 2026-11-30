// The durable trace of a review: a commit trailer. The review record is local (it binds to a tree that does not exist yet);
// the trailer is what CI reads on a clone that never had the reviewer's machine.
import fs from 'node:fs';
import { readText } from './fsx.ts';

export const TRAILER = 'Rulesmith-Reviewed';

/** The trailer value of a commit message, or null. */
export function parseTrailer(message: string): string | null {
  const m = message.match(new RegExp(`^${TRAILER}:\\s*(\\S+)\\s+(sha256:[0-9a-f]{64}|[0-9a-f]{12})\\s*$`, 'm'));
  return m ? `${m[1]} ${m[2]}` : null;
}

/** Append (or replace) the trailer in a commit message file. Returns true when the file changed. */
export function writeTrailer(file: string, reviewer: string, hash: string): boolean {
  const text = readText(file);
  const value = `${reviewer} ${hash.replace('sha256:', '').slice(0, 12)}`;
  const line = `${TRAILER}: ${value}`;
  const re = new RegExp(`^${TRAILER}:.*$`, 'm');
  let next: string;
  if (re.test(text)) next = text.replace(re, line);
  else {
    const base = text.replace(/\s+$/, '');
    next = `${base}\n\n${line}\n`;
  }
  if (next === text) return false;
  fs.writeFileSync(file, next, 'utf8');
  return true;
}

/** The short hash a trailer carries. */
export const shortHash = (hash: string): string => hash.replace('sha256:', '').slice(0, 12);
