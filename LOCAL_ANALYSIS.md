# Flujo local de analisis Garmin

Esta capa convierte el MCP original en una herramienta local para extraer tu historial de Garmin, procesarlo y generar reportes con OpenAI.

## 1. Configurar credenciales

Nunca pegues tus credenciales en el chat ni las subas a git.

En PowerShell, dentro de este repo:

```powershell
Copy-Item .env.example .env
```

Edita `.env` y completa:

```env
GARMIN_EMAIL=tu@email.com
GARMIN_PASSWORD=tu-password

OPENAI_API_KEY=your-openai-api-key
OPENAI_MODEL=gpt-5.5
OPENAI_REASONING_EFFORT=medium
```

`.env`, `data/` y `reports/` estan ignorados por git porque contienen datos personales.

## 2. Login Garmin y MFA

Compila:

```powershell
npm.cmd run build
```

Si Garmin pide MFA, corre el setup interactivo una vez:

```powershell
npm.cmd run setup
```

El setup guarda tokens en `~/.garmin-mcp/`. Cuando expiren, repite el setup.

Valida que la cuenta responde:

```powershell
npm.cmd run check:garmin
```

## 3. Exportar todo el historial

Este comando baja todas las actividades disponibles desde Garmin y construye una curva historica semanal, mensual, anual y por tipo de actividad.

```powershell
npm.cmd run export:history
```

Salidas:

```text
data/raw/history/activities.json
data/raw/history/metadata.json
data/processed/history-summary.json
reports/history-overview.md
```

Opciones utiles:

```powershell
npm.cmd run export:history -- --activity-type running
npm.cmd run export:history -- --since 2024-01-01 --until 2026-06-07
npm.cmd run export:history -- --max-activities 200
```

Nota: el historico usa resumenes de actividades por defecto. No baja series temporales completas de cada actividad porque eso puede ser muy lento para anos de datos. Si despues queremos analisis profundo por actividad, conviene hacerlo incremental y con cache.

## 4. Generar reporte historico con OpenAI

```powershell
npm.cmd run summarize -- --input data/processed/history-summary.json --kind history --output reports/history-ai-report.md
```

Si quieres revisar el prompt sin llamar a OpenAI:

```powershell
npm.cmd run summarize -- --input data/processed/history-summary.json --kind history --prompt-only --output reports/history-prompt.md
```

## 5. Exportar una semana detallada

Por defecto exporta los ultimos 7 dias completos, terminando ayer:

```powershell
npm.cmd run export:week
```

Semana ISO anterior, util para correr los lunes:

```powershell
npm.cmd run export:week -- --week previous
```

Rango manual:

```powershell
npm.cmd run export:week -- --start 2026-06-01 --end 2026-06-07
```

Salidas:

```text
data/raw/weeks/week-YYYY-MM-DD_YYYY-MM-DD.json
data/processed/week-YYYY-MM-DD_YYYY-MM-DD.json
reports/week-YYYY-MM-DD_YYYY-MM-DD.md
```

## 6. Generar reporte semanal con OpenAI

```powershell
npm.cmd run summarize -- --input data/processed/week-2026-06-01_2026-06-07.json --kind week --output reports/week-2026-06-01_2026-06-07-ai.md
```

## 7. Primer hito recomendado

1. Completar `.env`.
2. Correr `npm.cmd run setup` si hay MFA.
3. Correr `npm.cmd run check:garmin`.
4. Correr `npm.cmd run export:history -- --max-activities 200`.
5. Revisar `reports/history-overview.md`.
6. Si se ve bien, correr `npm.cmd run export:history` completo.
7. Generar `reports/history-ai-report.md`.

## Seguridad

Los scripts nuevos solo leen datos de Garmin. El MCP original tambien trae herramientas de escritura como borrar actividad, crear actividad manual o registrar peso. Para este flujo inicial, evita usar esas herramientas.
