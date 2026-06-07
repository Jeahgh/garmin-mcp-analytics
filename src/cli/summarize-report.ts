import path from 'node:path';
import { booleanOption, parseArgs, requireStringOption, stringOption } from '../local/cli';
import { projectPath, readJson, writeText } from '../local/files';
import { buildPromptOnly, generateAiReport, type ReportKind } from '../local/openai-report';

async function main(): Promise<void> {
  const { options } = parseArgs();
  const input = stringOption(options, 'input', projectPath('data', 'processed', 'history-summary.json'))!;
  const data = await readJson<Record<string, unknown>>(path.resolve(input));
  const kind = resolveKind(options, data);
  const promptOnly = booleanOption(options, 'prompt-only');
  const output =
    stringOption(options, 'output') ??
    projectPath('reports', promptOnly ? `${kind}-prompt.md` : `${kind}-ai-report.md`);

  const report = promptOnly ? buildPromptOnly(kind, data) : await generateAiReport(kind, data);
  await writeText(path.resolve(output), report);

  console.log(JSON.stringify({ input: path.resolve(input), output: path.resolve(output), kind, promptOnly }, null, 2));
}

function resolveKind(options: Record<string, string | boolean>, data: Record<string, unknown>): ReportKind {
  const explicit = stringOption(options, 'kind');
  if (explicit === 'history' || explicit === 'week') return explicit;
  if (data.kind === 'history' || data.kind === 'week') return data.kind;
  return requireStringOption(
    options,
    'kind',
    'Could not infer report kind. Use --kind history or --kind week.',
  ) as ReportKind;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
