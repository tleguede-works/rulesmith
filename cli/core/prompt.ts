import readline from 'node:readline';
import type { Prompter } from './context.ts';

/** Real terminal prompter. Returned only when stdin and stdout are both TTYs.
 * One line reader for the whole run: a reader per question swallowed the lines typed or pasted ahead.
 * The end of input refuses; it never picks a default. */
export function terminalPrompter(): Prompter {
  const interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY);
  let rl: readline.Interface | null = null;
  const queue: string[] = [];
  const waiters: { resolve: (l: string) => void; reject: (e: Error) => void }[] = [];
  let closed = false;
  const reader = (): readline.Interface => {
    if (rl) return rl;
    rl = readline.createInterface({ input: process.stdin, terminal: false });
    rl.on('line', (l) => { const w = waiters.shift(); if (w) w.resolve(l); else queue.push(l); });
    rl.on('close', () => { closed = true; while (waiters.length) waiters.shift()!.reject(new Error('the input ended before an answer')); });
    return rl;
  };
  const line = (prompt: string): Promise<string> => {
    if (!interactive) return Promise.reject(new Error('no terminal'));
    reader();
    process.stdout.write(prompt);
    if (queue.length) return Promise.resolve(queue.shift()!);
    if (closed) return Promise.reject(new Error('the input ended before an answer'));
    return new Promise((resolve, reject) => waiters.push({ resolve, reject }));
  };
  return {
    interactive,
    async confirm(question: string): Promise<boolean> { return /^y(es)?$/i.test((await line(`${question} [y/N] `)).trim()); },
    ask(question: string): Promise<string> { return line(question); },
  };
}
