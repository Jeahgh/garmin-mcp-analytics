export type ParsedArgs = {
  options: Record<string, string | boolean>;
  positionals: string[];
};

export function parseArgs(args = process.argv.slice(2)): ParsedArgs {
  const options: Record<string, string | boolean> = {};
  const positionals: string[] = [];

  for (let i = 0; i < args.length; i++) {
    const token = args[i]!;
    if (!token.startsWith('--')) {
      positionals.push(token);
      continue;
    }

    const raw = token.slice(2);
    const eqIndex = raw.indexOf('=');
    if (eqIndex >= 0) {
      options[raw.slice(0, eqIndex)] = raw.slice(eqIndex + 1);
      continue;
    }

    const next = args[i + 1];
    if (next && !next.startsWith('--')) {
      options[raw] = next;
      i++;
    } else {
      options[raw] = true;
    }
  }

  return { options, positionals };
}

export function stringOption(
  options: Record<string, string | boolean>,
  key: string,
  fallback?: string,
): string | undefined {
  const value = options[key];
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

export function numberOption(
  options: Record<string, string | boolean>,
  key: string,
  fallback: number,
): number {
  const value = options[key];
  if (typeof value !== 'string') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function booleanOption(options: Record<string, string | boolean>, key: string): boolean {
  return options[key] === true || options[key] === 'true';
}

export function requireStringOption(
  options: Record<string, string | boolean>,
  key: string,
  message: string,
): string {
  const value = stringOption(options, key);
  if (!value) throw new Error(message);
  return value;
}
