import fs from 'node:fs/promises';
import path from 'node:path';
import { parseArgs, stringOption } from '../local/cli';
import { buildWeekSummary, normalizeActivities, type DailySnapshot, type NormalizedActivity } from '../local/activity-metrics';
import { projectPath, readJson, writeText } from '../local/files';

type SafeResult = {
  data: unknown;
  error?: string;
};

type DetailedActivity = {
  activityId: number;
  label: string;
  summary: unknown;
  details?: SafeResult;
  splits?: SafeResult;
  heartRateZones?: SafeResult;
  weather?: SafeResult;
  gear?: SafeResult;
  typedSplits?: SafeResult;
  splitSummaries?: SafeResult;
  powerZones?: SafeResult;
};

type RawWeekExport = {
  exportedAt: string;
  range: {
    startDate: string;
    endDate: string;
    label: string;
  };
  activities: unknown[];
  detailedActivities?: DetailedActivity[];
  dailySnapshots: DailySnapshot[];
};

type ActivityTechnicalRow = {
  id?: string;
  date: string;
  name: string;
  type: string;
  km: number;
  durationHours: number;
  durationMinutes: number;
  paceMinKm?: number;
  elevationGainMeters: number;
  calories: number;
  avgHr?: number;
  maxHr?: number;
  avgPower?: number;
  normalizedPower?: number;
  cadence?: number;
  aerobicTe?: number;
  anaerobicTe?: number;
  trainingLoad?: number;
  loadPerHour?: number;
  hrZones: number[];
  powerZones: number[];
  intensityPct?: number;
  easyPct?: number;
  fatigueTag: string;
  focus: string;
};

type DailyLoad = {
  date: string;
  activities: number;
  load: number;
  hours: number;
  km: number;
};

type WeekAnalysis = {
  raw: RawWeekExport;
  activities: ActivityTechnicalRow[];
  dailyLoad: DailyLoad[];
  totals: {
    activities: number;
    km: number;
    hours: number;
    elevationMeters: number;
    calories: number;
    trainingLoad: number;
    avgLoadPerHour?: number;
    zoneSeconds: number[];
    intensityPct?: number;
    easyPct?: number;
    highIntensityMinutes: number;
    monotony?: number;
    strain?: number;
  };
  recovery: {
    avgSleepHours?: number;
    avgSleepScore?: number;
    avgStress?: number;
    avgReadiness?: number;
    avgHrv?: number;
  };
};

async function main(): Promise<void> {
  const { options } = parseArgs();
  const input = stringOption(options, 'input') ?? await latestWeekRawFile();
  const raw = await readJson<RawWeekExport>(path.resolve(input));
  const analysis = buildAnalysis(raw);
  const output = stringOption(
    options,
    'output',
    projectPath('reports', `week-technical-${raw.range.startDate}_${raw.range.endDate}.html`),
  )!;

  await writeText(path.resolve(output), renderHtml(analysis));
  console.log(JSON.stringify({ input: path.resolve(input), output: path.resolve(output) }, null, 2));
}

async function latestWeekRawFile(): Promise<string> {
  const dir = projectPath('data', 'raw', 'weeks');
  const files = (await fs.readdir(dir))
    .filter((file) => file.endsWith('.json'))
    .map((file) => path.join(dir, file));

  if (files.length === 0) {
    throw new Error('No weekly raw export found. Run npm.cmd run export:week first.');
  }

  const withStats = await Promise.all(files.map(async (file) => ({ file, stat: await fs.stat(file) })));
  return withStats.sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs)[0]!.file;
}

function buildAnalysis(raw: RawWeekExport): WeekAnalysis {
  const normalized = normalizeActivities(raw.activities ?? []);
  const weekSummary = buildWeekSummary(normalized, raw.dailySnapshots ?? [], raw.range.startDate, raw.range.endDate);
  const detailsById = new Map((raw.detailedActivities ?? []).map((item) => [String(item.activityId), item]));
  const activities = normalized.map((activity) => buildActivityRow(activity, detailsById.get(activity.id ?? '')));
  const dailyLoad = buildDailyLoad(activities);
  const zoneSeconds = sumZones(activities.map((activity) => activity.hrZones));
  const zoneTotal = zoneSeconds.reduce((sum, value) => sum + value, 0);
  const highIntensitySeconds = zoneSeconds.slice(2).reduce((sum, value) => sum + value, 0);
  const easySeconds = zoneSeconds.slice(0, 2).reduce((sum, value) => sum + value, 0);
  const trainingLoad = sum(activities.map((activity) => activity.trainingLoad));
  const hours = sum(activities.map((activity) => activity.durationHours));
  const monotony = trainingLoad > 0 ? trainingMonotony(dailyLoad.map((day) => day.load)) : undefined;

  return {
    raw,
    activities,
    dailyLoad,
    totals: {
      activities: activities.length,
      km: round(sum(activities.map((activity) => activity.km)), 2),
      hours: round(hours, 2),
      elevationMeters: round(sum(activities.map((activity) => activity.elevationGainMeters)), 0),
      calories: round(sum(activities.map((activity) => activity.calories)), 0),
      trainingLoad: round(trainingLoad, 1),
      avgLoadPerHour: hours > 0 ? round(trainingLoad / hours, 1) : undefined,
      zoneSeconds,
      intensityPct: zoneTotal > 0 ? round(highIntensitySeconds / zoneTotal * 100, 1) : undefined,
      easyPct: zoneTotal > 0 ? round(easySeconds / zoneTotal * 100, 1) : undefined,
      highIntensityMinutes: round(highIntensitySeconds / 60, 1),
      monotony,
      strain: monotony ? round(trainingLoad * monotony, 1) : undefined,
    },
    recovery: {
      avgSleepHours: weekSummary.dailyHealth.averageSleepHours,
      avgSleepScore: weekSummary.dailyHealth.averageSleepScore,
      avgStress: weekSummary.dailyHealth.averageStress,
      avgReadiness: weekSummary.dailyHealth.averageTrainingReadiness,
      avgHrv: weekSummary.dailyHealth.averageHrv,
    },
  };
}

function buildActivityRow(activity: NormalizedActivity, detail?: DetailedActivity): ActivityTechnicalRow {
  const raw = asRecord(detail?.summary) ?? {};
  const zoneSeconds = heartRateZones(raw, detail?.heartRateZones?.data);
  const zoneTotal = zoneSeconds.reduce((sumValue, value) => sumValue + value, 0);
  const intensitySeconds = zoneSeconds.slice(2).reduce((sumValue, value) => sumValue + value, 0);
  const easySeconds = zoneSeconds.slice(0, 2).reduce((sumValue, value) => sumValue + value, 0);
  const trainingLoad = activity.trainingLoad ?? numberValue(raw.activityTrainingLoad) ?? numberValue(raw.trainingLoad);
  const durationHours = activity.durationSeconds / 3600;
  const intensityPct = zoneTotal > 0 ? round(intensitySeconds / zoneTotal * 100, 1) : undefined;
  const easyPct = zoneTotal > 0 ? round(easySeconds / zoneTotal * 100, 1) : undefined;

  return {
    id: activity.id,
    date: activity.date,
    name: activity.name ?? detail?.label ?? 'Garmin activity',
    type: activity.type,
    km: round(activity.distanceMeters / 1000, 2),
    durationHours: round(durationHours, 2),
    durationMinutes: round(activity.durationSeconds / 60, 1),
    paceMinKm: activity.distanceMeters > 0 ? round(activity.durationSeconds / 60 / (activity.distanceMeters / 1000), 2) : undefined,
    elevationGainMeters: round(activity.elevationGainMeters, 0),
    calories: round(activity.calories, 0),
    avgHr: activity.averageHeartRate,
    maxHr: activity.maxHeartRate,
    avgPower: numberValue(raw.avgPower),
    normalizedPower: numberValue(raw.normPower),
    cadence: numberValue(raw.averageRunningCadenceInStepsPerMinute) ?? numberValue(raw.avgDoubleCadence),
    aerobicTe: numberValue(raw.aerobicTrainingEffect),
    anaerobicTe: numberValue(raw.anaerobicTrainingEffect),
    trainingLoad,
    loadPerHour: trainingLoad && durationHours > 0 ? round(trainingLoad / durationHours, 1) : undefined,
    hrZones: zoneSeconds,
    powerZones: powerZones(raw, detail?.powerZones?.data),
    intensityPct,
    easyPct,
    fatigueTag: fatigueTag(trainingLoad, durationHours, intensityPct),
    focus: focusLabel(activity.type, intensityPct, trainingLoad, durationHours),
  };
}

function buildDailyLoad(activities: ActivityTechnicalRow[]): DailyLoad[] {
  const days = new Map<string, DailyLoad>();

  for (const activity of activities) {
    const day = days.get(activity.date) ?? {
      date: activity.date,
      activities: 0,
      load: 0,
      hours: 0,
      km: 0,
    };
    day.activities += 1;
    day.load += activity.trainingLoad ?? 0;
    day.hours += activity.durationHours;
    day.km += activity.km;
    days.set(activity.date, day);
  }

  return [...days.values()]
    .map((day) => ({
      ...day,
      load: round(day.load, 1),
      hours: round(day.hours, 2),
      km: round(day.km, 2),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

function renderHtml(analysis: WeekAnalysis): string {
  const { raw, totals, activities, dailyLoad, recovery } = analysis;
  const reportTitle = `Reporte tecnico semanal`;
  const fileDate = `${raw.range.startDate} a ${raw.range.endDate}`;
  const keySessions = [...activities]
    .sort((a, b) => (b.trainingLoad ?? 0) - (a.trainingLoad ?? 0))
    .slice(0, 3);

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${reportTitle} ${fileDate}</title>
  <style>
    :root {
      --ink: #17201d;
      --muted: #63726c;
      --line: #d8dfda;
      --paper: #f5f7f4;
      --panel: #ffffff;
      --green: #1f7a5c;
      --blue: #2f67b1;
      --coral: #d95f43;
      --gold: #bd8617;
      --red: #a83c36;
      --shadow: 0 16px 38px rgba(32, 45, 40, 0.10);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--paper);
      color: var(--ink);
      font: 14px/1.5 Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    .page { width: min(1180px, calc(100vw - 40px)); margin: 0 auto; padding: 34px 0 52px; }
    header {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 24px;
      align-items: end;
      padding-bottom: 24px;
      border-bottom: 1px solid var(--line);
    }
    h1 { margin: 0; font-size: 38px; line-height: 1; letter-spacing: 0; }
    h2 { margin: 0 0 14px; font-size: 18px; letter-spacing: 0; }
    h3 { margin: 0 0 8px; font-size: 14px; letter-spacing: 0; }
    p { margin: 0; color: var(--muted); }
    .subhead { margin-top: 10px; color: var(--muted); font-size: 15px; }
    .datebox { text-align: right; color: var(--muted); white-space: nowrap; }
    .grid { display: grid; gap: 16px; }
    .cards { grid-template-columns: repeat(5, minmax(0, 1fr)); margin-top: 20px; }
    .card, .panel, .note {
      background: var(--panel);
      border: 1px solid var(--line);
      border-radius: 8px;
      box-shadow: var(--shadow);
    }
    .card { padding: 16px; min-height: 112px; }
    .label { color: var(--muted); font-weight: 700; font-size: 12px; text-transform: uppercase; letter-spacing: .04em; }
    .value { display: block; margin-top: 8px; font-size: 26px; line-height: 1; font-weight: 800; }
    .hint { margin-top: 9px; color: var(--muted); font-size: 12px; }
    .panels { grid-template-columns: 1.15fr .85fr; margin-top: 16px; align-items: start; }
    .panel { padding: 18px; overflow: hidden; }
    .full { grid-column: 1 / -1; }
    .chart { width: 100%; display: block; }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    th, td { padding: 8px 0; border-bottom: 1px solid var(--line); text-align: left; vertical-align: top; }
    th { color: var(--muted); font-weight: 750; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .tag {
      display: inline-block;
      padding: 3px 7px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 750;
      background: #e8efeb;
      color: var(--green);
      white-space: nowrap;
    }
    .tag.hard { background: #f8e7e3; color: var(--red); }
    .tag.medium { background: #f7efd9; color: #8a6412; }
    .notes { grid-template-columns: repeat(3, minmax(0, 1fr)); margin-top: 16px; }
    .note { padding: 16px; border-left: 4px solid var(--green); }
    .note:nth-child(2) { border-left-color: var(--blue); }
    .note:nth-child(3) { border-left-color: var(--coral); }
    .legend { display: flex; flex-wrap: wrap; gap: 13px; margin-top: 9px; color: var(--muted); font-size: 12px; }
    .dot { display: inline-block; width: 10px; height: 10px; border-radius: 999px; margin-right: 6px; vertical-align: -1px; }
    footer { margin-top: 22px; padding-top: 14px; border-top: 1px solid var(--line); color: var(--muted); font-size: 12px; }
    @media (max-width: 900px) {
      header, .panels, .notes { grid-template-columns: 1fr; }
      .cards { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .datebox { text-align: left; }
    }
    @media print {
      body { background: #fff; }
      .page { width: auto; padding: 18px; }
      .card, .panel, .note { box-shadow: none; break-inside: avoid; }
      .cards, .panels, .notes { break-inside: avoid; }
    }
  </style>
</head>
<body>
  <main class="page">
    <header>
      <div>
        <h1>${reportTitle}</h1>
        <div class="subhead">Analisis de carga, intensidad, fatiga y sesiones clave.</div>
      </div>
      <div class="datebox">
        <strong>${escapeHtml(fileDate)}</strong><br>
        Exportado ${formatDateTime(raw.exportedAt)}
      </div>
    </header>

    <section class="grid cards">
      ${metricCard('Actividades', String(totals.activities), 'Sesiones registradas')}
      ${metricCard('Distancia', `${formatNumber(totals.km)} km`, 'Volumen semanal')}
      ${metricCard('Tiempo', `${formatNumber(totals.hours)} h`, 'Duracion total')}
      ${metricCard('Carga Garmin', formatOptional(totals.trainingLoad), 'Training Load acumulado')}
      ${metricCard('Intensidad Z3-Z5', `${formatOptional(totals.intensityPct)}%`, `${formatNumber(totals.highIntensityMinutes)} min altos`)}
    </section>

    <section class="grid panels">
      <article class="panel">
        <h2>Carga diaria</h2>
        ${dailyLoadChart(dailyLoad)}
        <div class="legend">
          <span><i class="dot" style="background: var(--blue)"></i>Training Load</span>
          <span><i class="dot" style="background: var(--gold)"></i>Horas</span>
        </div>
      </article>
      <article class="panel">
        <h2>Fatiga y recuperacion</h2>
        <table>
          <tbody>
            <tr><th>Carga / hora</th><td class="num">${formatOptional(totals.avgLoadPerHour)}</td></tr>
            <tr><th>Monotonia</th><td class="num">${formatOptional(totals.monotony)}</td></tr>
            <tr><th>Strain estimado</th><td class="num">${formatOptional(totals.strain)}</td></tr>
            <tr><th>Sueno medio</th><td class="num">${formatOptional(recovery.avgSleepHours, ' h')}</td></tr>
            <tr><th>Sleep score</th><td class="num">${formatOptional(recovery.avgSleepScore)}</td></tr>
            <tr><th>Stress medio</th><td class="num">${formatOptional(recovery.avgStress)}</td></tr>
            <tr><th>Training readiness</th><td class="num">${formatOptional(recovery.avgReadiness)}</td></tr>
            <tr><th>HRV medio</th><td class="num">${formatOptional(recovery.avgHrv)}</td></tr>
          </tbody>
        </table>
      </article>

      <article class="panel full">
        <h2>Distribucion de zonas de frecuencia cardiaca</h2>
        ${zoneChart(totals.zoneSeconds)}
        <div class="legend">
          <span><i class="dot" style="background:#72a98f"></i>Z1-Z2: ${formatOptional(totals.easyPct)}%</span>
          <span><i class="dot" style="background:#d95f43"></i>Z3-Z5: ${formatOptional(totals.intensityPct)}%</span>
        </div>
      </article>

      <article class="panel full">
        <h2>Analisis por actividad</h2>
        ${activityTable(activities)}
      </article>
    </section>

    <section class="grid notes">
      <article class="note">
        <h3>Sesiones clave</h3>
        <p>${keySessions.map((activity) => `${activity.date}: ${activity.type} (${formatOptional(activity.trainingLoad)} TL)`).join(' · ') || 'No hay carga Garmin disponible.'}</p>
      </article>
      <article class="note">
        <h3>Lectura de fatiga</h3>
        <p>${fatigueNarrative(analysis)}</p>
      </article>
      <article class="note">
        <h3>Recomendacion tecnica</h3>
        <p>${recommendationNarrative(analysis)}</p>
      </article>
    </section>

    <footer>
      Reporte generado localmente con datos Garmin. Los indices de fatiga son estimaciones basadas en carga, duracion y distribucion de zonas; no son diagnostico medico.
    </footer>
  </main>
</body>
</html>`;
}

function metricCard(label: string, value: string, hint: string): string {
  return `<article class="card"><div class="label">${escapeHtml(label)}</div><span class="value">${escapeHtml(value)}</span><div class="hint">${escapeHtml(hint)}</div></article>`;
}

function dailyLoadChart(days: DailyLoad[]): string {
  const width = 900;
  const height = 280;
  const padding = { top: 18, right: 36, bottom: 46, left: 48 };
  const plotW = width - padding.left - padding.right;
  const plotH = height - padding.top - padding.bottom;
  const maxLoad = Math.max(...days.map((day) => day.load), 1);
  const maxHours = Math.max(...days.map((day) => day.hours), 1);
  const step = plotW / Math.max(days.length, 1);
  const barW = step * 0.56;
  const bars = days.map((day, index) => {
    const x = padding.left + index * step + (step - barW) / 2;
    const h = day.load / maxLoad * plotH;
    const y = padding.top + plotH - h;
    return `<rect x="${x}" y="${y}" width="${barW}" height="${h}" rx="4" fill="#2f67b1"><title>${day.date}: ${day.load} TL</title></rect><text x="${x + barW / 2}" y="${height - 18}" text-anchor="middle" font-size="11" fill="#63726c">${day.date.slice(5)}</text>`;
  }).join('');
  const line = pathFor(days.map((day, index) => ({
    x: padding.left + index * (plotW / Math.max(days.length - 1, 1)),
    y: padding.top + plotH - (day.hours / maxHours * plotH),
  })));

  return `<svg class="chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Carga diaria">
    ${axis(width, height, padding)}
    ${bars}
    <path d="${line}" fill="none" stroke="#bd8617" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}

function zoneChart(zoneSeconds: number[]): string {
  const total = zoneSeconds.reduce((sumValue, value) => sumValue + value, 0);
  if (total <= 0) return '<p>No hay datos de zonas de frecuencia cardiaca para esta semana.</p>';

  const colors = ['#72a98f', '#1f7a5c', '#bd8617', '#d95f43', '#a83c36'];
  let x = 0;
  const segments = zoneSeconds.map((seconds, index) => {
    const width = seconds / total * 100;
    const segment = `<div style="width:${width}%;background:${colors[index]};height:30px" title="Z${index + 1}: ${formatDuration(seconds)}"></div>`;
    x += width;
    return segment;
  }).join('');
  const labels = zoneSeconds.map((seconds, index) => `<tr><td>Z${index + 1}</td><td class="num">${formatDuration(seconds)}</td><td class="num">${formatNumber(seconds / total * 100)}%</td></tr>`).join('');

  return `<div style="display:flex;width:100%;height:30px;border-radius:8px;overflow:hidden;border:1px solid var(--line)">${segments}</div>
  <table style="margin-top:12px"><tbody>${labels}</tbody></table>`;
}

function activityTable(activities: ActivityTechnicalRow[]): string {
  const rows = activities.map((activity) => `<tr>
    <td><strong>${escapeHtml(activity.date)}</strong><br><span style="color:var(--muted)">${escapeHtml(activity.name)}</span></td>
    <td>${escapeHtml(activity.type)}<br><span class="${tagClass(activity.fatigueTag)}">${escapeHtml(activity.fatigueTag)}</span></td>
    <td class="num">${formatNumber(activity.km)}</td>
    <td class="num">${formatNumber(activity.durationMinutes)}</td>
    <td class="num">${activity.paceMinKm ? formatPace(activity.paceMinKm) : 'n/a'}</td>
    <td class="num">${formatOptional(activity.avgHr)}</td>
    <td class="num">${formatOptional(activity.maxHr)}</td>
    <td class="num">${formatOptional(activity.trainingLoad)}</td>
    <td class="num">${formatOptional(activity.loadPerHour)}</td>
    <td class="num">${formatOptional(activity.intensityPct)}%</td>
    <td>${escapeHtml(activity.focus)}</td>
  </tr>`).join('');

  return `<table>
    <thead>
      <tr>
        <th>Fecha / actividad</th><th>Tipo</th><th class="num">Km</th><th class="num">Min</th><th class="num">Ritmo</th><th class="num">FC med</th><th class="num">FC max</th><th class="num">TL</th><th class="num">TL/h</th><th class="num">Z3-Z5</th><th>Lectura</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>`;
}

function fatigueNarrative(analysis: WeekAnalysis): string {
  const { totals } = analysis;
  const high = totals.intensityPct ?? 0;
  const monotony = totals.monotony ?? 0;

  if (totals.trainingLoad <= 0) {
    return 'Garmin no entrego Training Load suficiente para estimar fatiga cuantitativa; usa duracion, zonas y sensaciones.';
  }
  if (high > 25 && monotony > 1.8) {
    return 'Semana con senal de fatiga elevada: intensidad alta y carga diaria poco variable. Conviene vigilar HRV, sueno y piernas pesadas.';
  }
  if (high > 20) {
    return 'Semana con componente intenso relevante. La recuperacion posterior a las sesiones clave manda el siguiente bloque.';
  }
  if (monotony > 2) {
    return 'La intensidad no parece extrema, pero la carga fue bastante monotona; una descarga o dia muy facil ayuda a absorber.';
  }
  return 'La distribucion de carga parece manejable si las senales de recuperacion se mantienen estables.';
}

function recommendationNarrative(analysis: WeekAnalysis): string {
  const { totals, recovery } = analysis;
  const readiness = recovery.avgReadiness ?? 100;
  const high = totals.intensityPct ?? 0;

  if (readiness < 55) {
    return 'Prioriza 24-48 h de baja intensidad antes de otra sesion exigente; mantendria Z1-Z2 y tecnica.';
  }
  if (high > 25) {
    return 'La proxima semana deberia proteger volumen facil y limitar otra concentracion de Z3-Z5.';
  }
  if (totals.hours > 8) {
    return 'Buen bloque de volumen: sostener carga con una sesion clave y el resto aerobico controlado.';
  }
  return 'Puedes progresar con cautela: subir volumen solo si sueno, HRV y molestias se mantienen normales.';
}

function heartRateZones(raw: Record<string, unknown>, zoneData: unknown): number[] {
  const direct = [1, 2, 3, 4, 5].map((zone) => numberValue(raw[`hrTimeInZone_${zone}`]) ?? 0);
  if (direct.some((value) => value > 0)) return direct;

  const found = findZoneDurations(zoneData);
  return found.some((value) => value > 0) ? found : [0, 0, 0, 0, 0];
}

function powerZones(raw: Record<string, unknown>, zoneData: unknown): number[] {
  const direct = [1, 2, 3, 4, 5].map((zone) => numberValue(raw[`powerTimeInZone_${zone}`]) ?? 0);
  if (direct.some((value) => value > 0)) return direct;
  return findZoneDurations(zoneData);
}

function findZoneDurations(value: unknown): number[] {
  const zones = [0, 0, 0, 0, 0];
  const records = collectRecords(value);
  for (const record of records) {
    const zoneNumber = numberValue(record.zoneNumber) ?? numberValue(record.zone) ?? numberValue(record.zoneIndex);
    const seconds = numberValue(record.seconds) ?? numberValue(record.duration) ?? numberValue(record.durationInSeconds);
    if (zoneNumber && zoneNumber >= 1 && zoneNumber <= 5 && seconds) {
      zones[zoneNumber - 1] += seconds;
    }
  }
  return zones;
}

function collectRecords(value: unknown): Record<string, unknown>[] {
  const records: Record<string, unknown>[] = [];
  const visit = (current: unknown): void => {
    if (!current || typeof current !== 'object') return;
    if (Array.isArray(current)) {
      current.forEach(visit);
      return;
    }
    records.push(current as Record<string, unknown>);
    Object.values(current as Record<string, unknown>).forEach(visit);
  };
  visit(value);
  return records;
}

function focusLabel(type: string, intensityPct?: number, trainingLoad?: number, durationHours?: number): string {
  const intensity = intensityPct ?? 0;
  const load = trainingLoad ?? 0;
  const hours = durationHours ?? 0;
  if (intensity >= 30) return 'Sesion de intensidad; revisar recuperacion neuromuscular y cardiovascular.';
  if (load >= 90 || hours >= 2.5) return 'Sesion larga/carga alta; impacto principal en fatiga periferica y reservas.';
  if (type.includes('swim')) return 'Trabajo aerobico/tecnico de bajo impacto, util para sostener volumen.';
  if (intensity <= 8) return 'Base aerobica controlada, buena para absorber carga.';
  return 'Carga mixta moderada; vigilar acumulacion semanal.';
}

function fatigueTag(trainingLoad?: number, durationHours?: number, intensityPct?: number): string {
  const load = trainingLoad ?? 0;
  const hours = durationHours ?? 0;
  const intensity = intensityPct ?? 0;
  if (load >= 90 || hours >= 2.5 || intensity >= 30) return 'alta';
  if (load >= 45 || hours >= 1.25 || intensity >= 15) return 'media';
  return 'baja';
}

function tagClass(tag: string): string {
  if (tag === 'alta') return 'tag hard';
  if (tag === 'media') return 'tag medium';
  return 'tag';
}

function trainingMonotony(loads: number[]): number | undefined {
  const activeLoads = loads.filter((load) => load > 0);
  if (activeLoads.length < 2) return undefined;
  const avg = sum(activeLoads) / activeLoads.length;
  const variance = sum(activeLoads.map((load) => (load - avg) ** 2)) / activeLoads.length;
  const sd = Math.sqrt(variance);
  return sd > 0 ? round(avg / sd, 2) : undefined;
}

function sumZones(zones: number[][]): number[] {
  return [0, 1, 2, 3, 4].map((index) => sum(zones.map((zone) => zone[index] ?? 0)));
}

function axis(width: number, height: number, padding: { top: number; right: number; bottom: number; left: number }): string {
  return `<line x1="${padding.left}" y1="${height - padding.bottom}" x2="${width - padding.right}" y2="${height - padding.bottom}" stroke="#d8dfda"/><line x1="${padding.left}" y1="${padding.top}" x2="${padding.left}" y2="${height - padding.bottom}" stroke="#d8dfda"/>`;
}

function pathFor(points: Array<{ x: number; y: number }>): string {
  return points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${round(point.x, 2)} ${round(point.y, 2)}`).join(' ');
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function numberValue(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function sum(values: Array<number | undefined>): number {
  return values.reduce<number>((total, value) => total + (value ?? 0), 0);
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

function formatDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours > 0 ? `${hours}h ${rest}m` : `${rest}m`;
}

function formatOptional(value?: number, suffix = ''): string {
  return value === undefined || Number.isNaN(value) ? 'n/a' : `${formatNumber(value)}${suffix}`;
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 }).format(value);
}

function formatPace(minKm: number): string {
  const min = Math.floor(minKm);
  const sec = Math.round((minKm - min) * 60);
  return `${min}:${String(sec).padStart(2, '0')}`;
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
