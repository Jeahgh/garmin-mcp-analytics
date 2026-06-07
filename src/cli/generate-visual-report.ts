import path from 'node:path';
import { parseArgs, stringOption } from '../local/cli';
import { projectPath, readJson, writeText } from '../local/files';
import type { ActivityGroupSummary, HistorySummary, NormalizedActivity } from '../local/activity-metrics';

type ChartPoint = {
  label: string;
  km: number;
  hours: number;
  activities: number;
  rollingKm?: number;
};

async function main(): Promise<void> {
  const { options } = parseArgs();
  const input = stringOption(options, 'input', projectPath('data', 'processed', 'history-summary.json'))!;
  const output = stringOption(options, 'output', projectPath('reports', 'history-visual-report.html'))!;
  const summary = await readJson<HistorySummary>(path.resolve(input));

  await writeText(path.resolve(output), renderHtml(summary));
  console.log(JSON.stringify({ input: path.resolve(input), output: path.resolve(output) }, null, 2));
}

function renderHtml(summary: HistorySummary): string {
  const monthly = summary.byMonth.map(toPoint);
  const recentWeeks = summary.byWeek.slice(-24).map(toPoint);
  const typeRows = summary.byType.filter((type) => type.totalDurationSeconds > 0 || type.totalDistanceMeters > 0);
  const bestDistance = summary.personalBests.longestDistance;
  const bestWeek = summary.personalBests.biggestWeekByDistance;

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Reporte Garmin historico</title>
  <style>
    :root {
      --ink: #16201c;
      --muted: #61706a;
      --line: #d7ddd9;
      --paper: #f7f8f5;
      --panel: #ffffff;
      --green: #1f7a5c;
      --blue: #2f67b1;
      --coral: #d95f43;
      --gold: #bf8a18;
      --shadow: 0 18px 45px rgba(31, 45, 39, 0.11);
    }

    * { box-sizing: border-box; }

    body {
      margin: 0;
      color: var(--ink);
      background: var(--paper);
      font: 15px/1.5 Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }

    .page {
      width: min(1180px, calc(100vw - 40px));
      margin: 0 auto;
      padding: 34px 0 48px;
    }

    header {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 24px;
      align-items: end;
      padding: 30px 0 26px;
      border-bottom: 1px solid var(--line);
    }

    h1 {
      margin: 0;
      font-size: 40px;
      line-height: 1;
      letter-spacing: 0;
    }

    h2 {
      margin: 0 0 16px;
      font-size: 18px;
      letter-spacing: 0;
    }

    h3 {
      margin: 0;
      font-size: 14px;
      color: var(--muted);
      font-weight: 650;
    }

    .subhead {
      margin-top: 12px;
      color: var(--muted);
      font-size: 16px;
    }

    .range {
      text-align: right;
      color: var(--muted);
      white-space: nowrap;
    }

    .grid {
      display: grid;
      gap: 18px;
    }

    .cards {
      grid-template-columns: repeat(4, minmax(0, 1fr));
      margin-top: 22px;
    }

    .card, .panel {
      background: var(--panel);
      border: 1px solid var(--line);
      border-radius: 8px;
      box-shadow: var(--shadow);
    }

    .card {
      padding: 18px;
      min-height: 118px;
    }

    .value {
      display: block;
      margin-top: 8px;
      font-size: 30px;
      line-height: 1;
      font-weight: 780;
    }

    .hint {
      margin-top: 10px;
      color: var(--muted);
      font-size: 13px;
    }

    .panels {
      grid-template-columns: 1.35fr 0.85fr;
      margin-top: 18px;
      align-items: start;
    }

    .panel {
      padding: 20px;
      overflow: hidden;
    }

    .full {
      grid-column: 1 / -1;
    }

    .chart {
      width: 100%;
      display: block;
    }

    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: 14px;
      margin: 10px 0 2px;
      color: var(--muted);
      font-size: 12px;
    }

    .dot {
      display: inline-block;
      width: 10px;
      height: 10px;
      border-radius: 999px;
      margin-right: 6px;
      vertical-align: -1px;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }

    th, td {
      padding: 9px 0;
      border-bottom: 1px solid var(--line);
      text-align: left;
    }

    th {
      color: var(--muted);
      font-weight: 650;
    }

    td.num, th.num {
      text-align: right;
      font-variant-numeric: tabular-nums;
    }

    .insights {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 18px;
      margin-top: 18px;
    }

    .insight {
      padding: 18px;
      border-left: 4px solid var(--green);
      background: var(--panel);
      border-radius: 8px;
      border-top: 1px solid var(--line);
      border-right: 1px solid var(--line);
      border-bottom: 1px solid var(--line);
    }

    .insight:nth-child(2) { border-left-color: var(--blue); }
    .insight:nth-child(3) { border-left-color: var(--coral); }

    .insight p {
      margin: 8px 0 0;
      color: var(--muted);
    }

    footer {
      margin-top: 24px;
      color: var(--muted);
      font-size: 12px;
      border-top: 1px solid var(--line);
      padding-top: 14px;
    }

    @media (max-width: 850px) {
      header, .panels, .insights { grid-template-columns: 1fr; }
      .cards { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .range { text-align: left; }
    }

    @media print {
      body { background: #fff; }
      .page { width: auto; padding: 18px; }
      .card, .panel, .insight { box-shadow: none; break-inside: avoid; }
      .panels, .cards, .insights { break-inside: avoid; }
    }
  </style>
</head>
<body>
  <main class="page">
    <header>
      <div>
        <h1>Reporte Garmin</h1>
        <div class="subhead">Curva historica de entrenamiento, volumen y consistencia.</div>
      </div>
      <div class="range">
        <strong>${escapeHtml(summary.firstDate ?? 'n/a')} - ${escapeHtml(summary.lastDate ?? 'n/a')}</strong><br>
        Generado ${formatDateTime(summary.generatedAt)}
      </div>
    </header>

    <section class="grid cards">
      ${metricCard('Actividades', formatNumber(summary.totalActivities), 'Registros normalizados desde Garmin')}
      ${metricCard('Distancia', `${formatKm(summary.totals.totalDistanceMeters)}`, 'Volumen total acumulado')}
      ${metricCard('Tiempo', `${formatHours(summary.totals.totalDurationSeconds)}`, 'Horas totales de entrenamiento')}
      ${metricCard('Desnivel', `${formatMeters(summary.totals.totalElevationGainMeters)}`, 'Ganancia acumulada')}
    </section>

    <section class="grid panels">
      <article class="panel">
        <h2>Volumen mensual</h2>
        ${monthlyChart(monthly)}
        <div class="legend">
          <span><i class="dot" style="background: var(--green)"></i>Distancia</span>
          <span><i class="dot" style="background: var(--gold)"></i>Horas</span>
        </div>
      </article>

      <article class="panel">
        <h2>Marcadores personales</h2>
        <table>
          <tbody>
            <tr><th>Actividad mas larga</th><td class="num">${bestDistance ? `${formatKm(bestDistance.distanceMeters)} · ${escapeHtml(bestDistance.type)}` : 'n/a'}</td></tr>
            <tr><th>Fecha</th><td class="num">${escapeHtml(bestDistance?.date ?? 'n/a')}</td></tr>
            <tr><th>Semana pico</th><td class="num">${bestWeek ? `${escapeHtml(bestWeek.key)} · ${formatKm(bestWeek.totalDistanceMeters)}` : 'n/a'}</td></tr>
            <tr><th>Calorias</th><td class="num">${formatNumber(summary.totals.totalCalories)}</td></tr>
            <tr><th>FC media ponderada</th><td class="num">${summary.totals.averageHeartRate ? `${summary.totals.averageHeartRate} bpm` : 'n/a'}</td></tr>
          </tbody>
        </table>
      </article>

      <article class="panel full">
        <h2>Ultimas 24 semanas</h2>
        ${weeklyChart(recentWeeks)}
        <div class="legend">
          <span><i class="dot" style="background: var(--blue)"></i>Distancia semanal</span>
          <span><i class="dot" style="background: var(--coral)"></i>Promedio movil 4 semanas</span>
        </div>
      </article>

      <article class="panel">
        <h2>Distribucion por deporte</h2>
        ${typeChart(typeRows.slice(0, 8))}
      </article>

      <article class="panel">
        <h2>Top semanas por distancia</h2>
        ${topWeeksTable(summary.byWeek)}
      </article>
    </section>

    <section class="insights">
      <article class="insight">
        <h3>Lectura principal</h3>
        <p>El salto de volumen ocurre en 2026: ${formatKm(summary.byYear[1]?.totalDistanceMeters ?? 0)} frente a ${formatKm(summary.byYear[0]?.totalDistanceMeters ?? 0)} en 2025, con menos meses registrados.</p>
      </article>
      <article class="insight">
        <h3>Base deportiva</h3>
        <p>Running lidera por distancia, mientras natacion aporta una base fuerte de horas y bajo impacto. Ciclismo complementa los picos largos.</p>
      </article>
      <article class="insight">
        <h3>Gestion de carga</h3>
        <p>La semana ${escapeHtml(bestWeek?.key ?? 'pico')} parece un maximo historico. Usala como referencia de pico, no como normal semanal.</p>
      </article>
    </section>

    <footer>
      Datos locales exportados desde Garmin Connect. El reporte no incluye credenciales ni llamadas a OpenAI.
    </footer>
  </main>
</body>
</html>`;
}

function metricCard(label: string, value: string, hint: string): string {
  return `<article class="card"><h3>${escapeHtml(label)}</h3><span class="value">${escapeHtml(value)}</span><div class="hint">${escapeHtml(hint)}</div></article>`;
}

function monthlyChart(points: ChartPoint[]): string {
  const width = 820;
  const height = 320;
  const padding = { top: 18, right: 38, bottom: 54, left: 54 };
  const plotW = width - padding.left - padding.right;
  const plotH = height - padding.top - padding.bottom;
  const maxKm = Math.max(...points.map((point) => point.km), 1);
  const maxHours = Math.max(...points.map((point) => point.hours), 1);
  const barW = plotW / points.length * 0.58;

  const bars = points.map((point, index) => {
    const x = padding.left + index * (plotW / points.length) + (plotW / points.length - barW) / 2;
    const h = point.km / maxKm * plotH;
    const y = padding.top + plotH - h;
    const label = point.label.slice(5);
    return `<rect x="${x}" y="${y}" width="${barW}" height="${h}" rx="4" fill="#1f7a5c"><title>${point.label}: ${point.km} km</title></rect><text x="${x + barW / 2}" y="${height - 20}" text-anchor="middle" font-size="11" fill="#61706a">${label}</text>`;
  }).join('');

  const line = pathFor(points.map((point, index) => ({
    x: padding.left + index * (plotW / Math.max(points.length - 1, 1)),
    y: padding.top + plotH - (point.hours / maxHours * plotH),
  })));

  return `<svg class="chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Volumen mensual">
    ${axis(width, height, padding)}
    ${yLabels(maxKm, padding, plotH, 'km')}
    ${bars}
    <path d="${line}" fill="none" stroke="#bf8a18" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}

function weeklyChart(points: ChartPoint[]): string {
  const width = 1080;
  const height = 330;
  const padding = { top: 20, right: 36, bottom: 58, left: 56 };
  const plotW = width - padding.left - padding.right;
  const plotH = height - padding.top - padding.bottom;
  const maxKm = Math.max(...points.flatMap((point) => [point.km, point.rollingKm ?? 0]), 1);
  const step = plotW / points.length;
  const barW = step * 0.62;

  const bars = points.map((point, index) => {
    const x = padding.left + index * step + (step - barW) / 2;
    const h = point.km / maxKm * plotH;
    const y = padding.top + plotH - h;
    const label = point.label.replace('2026-', '');
    const showLabel = index % 2 === 0 || points.length <= 14;
    return `<rect x="${x}" y="${y}" width="${barW}" height="${h}" rx="4" fill="#2f67b1"><title>${point.label}: ${point.km} km</title></rect>${showLabel ? `<text x="${x + barW / 2}" y="${height - 22}" text-anchor="middle" font-size="10" fill="#61706a">${label}</text>` : ''}`;
  }).join('');

  const rolling = points
    .filter((point) => point.rollingKm !== undefined)
    .map((point, index) => ({
      x: padding.left + index * (plotW / Math.max(points.length - 1, 1)),
      y: padding.top + plotH - ((point.rollingKm ?? 0) / maxKm * plotH),
    }));

  return `<svg class="chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Curva semanal">
    ${axis(width, height, padding)}
    ${yLabels(maxKm, padding, plotH, 'km')}
    ${bars}
    <path d="${pathFor(rolling)}" fill="none" stroke="#d95f43" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}

function typeChart(groups: ActivityGroupSummary[]): string {
  const maxKm = Math.max(...groups.map((group) => group.totalDistanceMeters / 1000), 1);
  const rows = groups.map((group) => {
    const km = group.totalDistanceMeters / 1000;
    const pct = km / maxKm * 100;
    return `<div style="display:grid;grid-template-columns:140px 1fr 80px;gap:10px;align-items:center;margin:10px 0">
      <div style="color:#61706a">${escapeHtml(group.key)}</div>
      <div style="height:12px;background:#e7ebe8;border-radius:999px;overflow:hidden"><div style="height:100%;width:${pct}%;background:#1f7a5c;border-radius:999px"></div></div>
      <div style="text-align:right;font-variant-numeric:tabular-nums">${formatKm(group.totalDistanceMeters)}</div>
    </div>`;
  }).join('');

  return `<div>${rows}</div>`;
}

function topWeeksTable(weeks: ActivityGroupSummary[]): string {
  const rows = [...weeks]
    .sort((a, b) => b.totalDistanceMeters - a.totalDistanceMeters)
    .slice(0, 8)
    .map((week) => `<tr><td>${escapeHtml(week.key)}</td><td class="num">${week.activities}</td><td class="num">${formatKm(week.totalDistanceMeters)}</td><td class="num">${formatHours(week.totalDurationSeconds)}</td></tr>`)
    .join('');

  return `<table>
    <thead><tr><th>Semana</th><th class="num">Acts.</th><th class="num">Distancia</th><th class="num">Tiempo</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>`;
}

function toPoint(group: ActivityGroupSummary): ChartPoint {
  return {
    label: group.key,
    km: round(group.totalDistanceMeters / 1000, 2),
    hours: round(group.totalDurationSeconds / 3600, 2),
    activities: group.activities,
    rollingKm: group.rolling4WeekDistanceMeters ? round(group.rolling4WeekDistanceMeters / 1000, 2) : undefined,
  };
}

function axis(width: number, height: number, padding: { top: number; right: number; bottom: number; left: number }): string {
  const x1 = padding.left;
  const y = height - padding.bottom;
  const x2 = width - padding.right;
  return `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="#d7ddd9"/><line x1="${x1}" y1="${padding.top}" x2="${x1}" y2="${y}" stroke="#d7ddd9"/>`;
}

function yLabels(
  max: number,
  padding: { top: number; right: number; bottom: number; left: number },
  plotH: number,
  suffix: string,
): string {
  return [0, 0.5, 1].map((ratio) => {
    const value = Math.round(max * (1 - ratio));
    const y = padding.top + plotH * ratio;
    return `<text x="${padding.left - 10}" y="${y + 4}" text-anchor="end" font-size="11" fill="#61706a">${value}${suffix}</text><line x1="${padding.left}" y1="${y}" x2="${padding.left + 6}" y2="${y}" stroke="#d7ddd9"/>`;
  }).join('');
}

function pathFor(points: Array<{ x: number; y: number }>): string {
  return points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${round(point.x, 2)} ${round(point.y, 2)}`).join(' ');
}

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat('es-CL', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function formatKm(meters: number): string {
  return `${round(meters / 1000, 2)} km`;
}

function formatHours(seconds: number): string {
  return `${round(seconds / 3600, 2)} h`;
}

function formatMeters(meters: number): string {
  return `${formatNumber(Math.round(meters))} m`;
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 }).format(value);
}

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
