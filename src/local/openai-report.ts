import OpenAI from 'openai';
import { getOpenAISettings } from './env';

export type ReportKind = 'history' | 'week';

export async function generateAiReport(kind: ReportKind, data: unknown): Promise<string> {
  const settings = getOpenAISettings();
  const client = new OpenAI({ apiKey: settings.apiKey });

  const payload: Record<string, unknown> = {
    model: settings.model,
    instructions: instructionsFor(kind),
    input: promptFor(kind, data),
  };

  if (settings.reasoningEffort) {
    payload.reasoning = { effort: settings.reasoningEffort };
  }

  const response = await client.responses.create(payload as never);
  const text = response.output_text;
  if (text && text.trim()) return text.trim();

  return JSON.stringify(response.output, null, 2);
}

export function buildPromptOnly(kind: ReportKind, data: unknown): string {
  return `${instructionsFor(kind)}\n\n${promptFor(kind, data)}`;
}

function instructionsFor(kind: ReportKind): string {
  const scope =
    kind === 'history'
      ? 'Analiza el historial completo para detectar curva de mejora, consistencia, volumen, picos, pausas y posibles cambios de habito.'
      : 'Analiza esta semana de entrenamiento relacionando actividad, sueno, HRV, estres, descanso y readiness cuando existan datos.';

  return [
    'Eres un analista deportivo para un usuario recreativo que usa Garmin.',
    scope,
    'Responde en espanol claro, directo y accionable.',
    'No des diagnosticos medicos. Si una senal parece preocupante, sugiere revisar contexto o consultar a un profesional.',
    'Distingue hechos medidos, inferencias razonables y datos faltantes.',
    'Devuelve Markdown con secciones cortas: resumen, hallazgos, tendencia, riesgos, recomendaciones y siguientes pasos.',
  ].join(' ');
}

function promptFor(kind: ReportKind, data: unknown): string {
  return [
    `Tipo de reporte: ${kind}`,
    'Datos Garmin procesados en JSON:',
    '```json',
    JSON.stringify(data, null, 2),
    '```',
  ].join('\n');
}
