import type { Style } from './output.ts';

/** Asks the human. Only a real terminal can answer; an agent without a TTY gets exit 4. */
export interface Prompter {
  readonly interactive: boolean;
  confirm(question: string): Promise<boolean>;
  /** A free answer typed by the human; absent on a prompter that cannot ask. */
  ask?(question: string): Promise<string>;
}

export interface Ctx {
  cwd: string;
  kitRoot: string;
  /** Absolute path of the running CLI entry, recorded for the Git hook shims. */
  cliPath: string;
  env: NodeJS.ProcessEnv;
  style: Style;
  prompter: Prompter;
  now: () => Date;
  /** Standard input, for commands that read a review or an event. Defaults to file descriptor 0. */
  readStdin?: () => string;
}

export const noPrompter: Prompter = {
  interactive: false,
  confirm: () => Promise.reject(new Error('no terminal')),
};
