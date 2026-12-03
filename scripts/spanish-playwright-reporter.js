"use strict";

const fs = require("node:fs");
const path = require("node:path");

const MAX_TEXT_LENGTH = 8000;

const STATUS_LABELS = {
  passed: "Aprobada",
  failed: "Fallida",
  timedOut: "Tiempo agotado",
  timedout: "Tiempo agotado",
  interrupted: "Interrumpida",
  skipped: "Omitida",
  notRun: "No ejecutada",
  unknown: "Desconocida",
};

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function redactText(value) {
  return String(value)
    .replace(
      /((?:authorization|password|passwd|token|secret|api[_-]?key|cookie)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|(?:Basic|Bearer)\s+[A-Za-z0-9._~+/-]+=*|[^\s,;]+)/gi,
      "$1[REDACTADO]",
    )
    .replace(/\b(Basic|Bearer)\s+[A-Za-z0-9._~+/-]+=*/gi, "$1 [REDACTADO]")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[CORREO REDACTADO]");
}

function textFromEntries(entries = []) {
  return entries
    .map((entry) => (Buffer.isBuffer(entry) ? entry.toString("utf8") : String(entry)))
    .filter(Boolean)
    .join("\n");
}

function safeStepTitle(title) {
  return redactText(String(title || "Paso sin título").replace(/\([^)]*\)/g, "(parámetros omitidos)"));
}

function flattenSteps(steps = [], depth = 0) {
  return steps.flatMap((step) => [
    {
      title: safeStepTitle(step.title),
      category:
        step.category === "pw:api"
          ? "Acción de Playwright"
          : step.category === "test.step"
            ? "Paso de prueba"
            : step.category || "Paso",
      duration: Number.isFinite(step.duration) ? step.duration : 0,
      error: step.error && step.error.message ? redactText(step.error.message) : "",
      depth,
    },
    ...flattenSteps(step.steps, depth + 1),
  ]);
}

function formatErrors(errors = []) {
  return errors
    .map((error) => {
      const message = error && error.message ? error.message : "";
      const stack = error && error.stack && error.stack !== message ? error.stack : "";
      return [message, stack].filter(Boolean).join("\n");
    })
    .filter(Boolean)
    .map(redactText)
    .join("\n\n")
    .slice(0, MAX_TEXT_LENGTH);
}

function componentForTest(test) {
  return test.titlePath().includes("API de cuenta de usuario")
    ? "Backend"
    : "Frontend";
}

function statusLabel(status) {
  return STATUS_LABELS[status] || "Desconocida";
}

function attemptFromResult(test, result) {
  const file = path.relative(process.cwd(), test.location.file).replace(/\\/g, "/");
  return {
    status: result.status,
    statusLabel: statusLabel(result.status),
    duration: Number(result.duration) || 0,
    retry: Number(result.retry) || 0,
    project: test.parent.project()?.name || "Sin proyecto",
    file,
    line: test.location.line || 0,
    component: componentForTest(test),
    steps: flattenSteps(result.steps),
    errors: formatErrors(result.errors),
    stdout: redactText(textFromEntries(result.stdout)).slice(0, MAX_TEXT_LENGTH),
    stderr: redactText(textFromEntries(result.stderr)).slice(0, MAX_TEXT_LENGTH),
  };
}

function renderAttempt(attempt) {
  const steps = attempt.steps.length
    ? `<ol class="steps">${attempt.steps
        .map(
          (step) =>
            `<li style="--depth:${Math.min(step.depth, 6)}"><span>${escapeHtml(step.category)}:</span> ${escapeHtml(step.title)} <small>${step.duration} ms</small>${step.error ? `<pre>${escapeHtml(step.error)}</pre>` : ""}</li>`,
        )
        .join("")}</ol>`
    : "<p>No se recibieron pasos detallados del navegador para este intento.</p>";
  const diagnostics = [
    attempt.errors
      ? `<h4>Diagnóstico técnico</h4><pre>${escapeHtml(attempt.errors)}</pre>`
      : "",
    attempt.stdout
      ? `<h4>Salida estándar</h4><pre>${escapeHtml(attempt.stdout)}</pre>`
      : "",
    attempt.stderr
      ? `<h4>Salida de error</h4><pre>${escapeHtml(attempt.stderr)}</pre>`
      : "",
  ].join("");

  return `<section class="attempt">
    <h4>Intento ${attempt.retry + 1}: <span class="status ${escapeHtml(attempt.status)}">${escapeHtml(attempt.statusLabel)}</span> <small>${attempt.duration} ms · ${escapeHtml(attempt.project)}</small></h4>
    <p><strong>Componente:</strong> ${escapeHtml(attempt.component)} · <strong>Ubicación:</strong> ${escapeHtml(attempt.file)}:${attempt.line}</p>
    <h4>Pasos ejecutados</h4>${steps}${diagnostics}
  </section>`;
}

function renderTest(test) {
  const attempts = test.attempts.length
    ? test.attempts
    : [
        {
          status: "notRun",
          statusLabel: statusLabel("notRun"),
          duration: 0,
          retry: 0,
          project: "Sin proyecto",
          file: "Sin archivo de ejecución",
          line: 0,
          component: "Sin determinar",
          steps: [],
          errors: "",
          stdout: "",
          stderr: "",
        },
      ];
  const finalAttempt = attempts[attempts.length - 1];
  const flaky =
    finalAttempt.status === "passed" &&
    attempts.some((attempt) => attempt.status !== "passed");
  const label = flaky ? "Aprobada después de reintento" : finalAttempt.statusLabel;
  const totalDuration = attempts.reduce(
    (total, attempt) => total + attempt.duration,
    0,
  );
  const renderedAttempts = attempts.map(renderAttempt).join("");
  return `<article class="test-card">
    <details>
      <summary><span class="status ${escapeHtml(finalAttempt.status)}">${escapeHtml(label)}</span>
        <strong>${escapeHtml(test.title)}</strong>
        <small>${escapeHtml(finalAttempt.component)} · ${totalDuration} ms · ${escapeHtml(finalAttempt.file)}:${finalAttempt.line}</small>
      </summary>
      <div class="test-details">
        <p><strong>Suite:</strong> ${escapeHtml(test.suite.join(" › "))}</p>
        <p><strong>Proyecto/navegador:</strong> ${escapeHtml(finalAttempt.project)}</p>
        ${renderedAttempts}
      </div>
    </details>
  </article>`;
}

function renderReport({ tests, status, startedAt, finishedAt, expectedTests }) {
  const finalStatuses = tests.map(
    (test) => test.attempts.at(-1)?.status || "notRun",
  );
  const passed = finalStatuses.filter((item) => item === "passed").length;
  const failed = finalStatuses.filter((item) =>
    ["failed", "timedOut", "timedout", "interrupted"].includes(item),
  ).length;
  const skipped = finalStatuses.filter((item) => item === "skipped").length;
  const notRun = finalStatuses.filter((item) => item === "notRun").length;
  const flaky = tests.filter(
    (test) =>
      test.attempts.at(-1)?.status === "passed" &&
      test.attempts.some((attempt) => attempt.status !== "passed"),
  ).length;
  const metadata = [
    ["Rama", process.env.GITHUB_REF_NAME],
    ["Commit", process.env.GITHUB_SHA],
    ["Ejecución CI", process.env.GITHUB_RUN_ID],
  ]
    .filter(([, value]) => value)
    .map(([label, value]) => `<li><strong>${label}:</strong> ${escapeHtml(value)}</li>`)
    .join("");
  const duration = Math.max(0, finishedAt - startedAt);
  const cards = tests.length
    ? tests.map(renderTest).join("")
    : "<p>No se recibieron resultados de pruebas de Playwright.</p>";

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Reporte de pruebas Playwright - Taskboard</title>
  <style>
    :root{color-scheme:light dark;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#101827;color:#e5edf8}
    body{margin:0 auto;max-width:1100px;padding:24px}
    h1{margin-bottom:8px}.muted,small{color:#a9b8cb}
    .summary{display:flex;flex-wrap:wrap;gap:12px;margin:24px 0}
    .metric,.test-card{background:#1b293b;border:1px solid #34445a;border-radius:10px}
    .metric{padding:14px 18px;min-width:120px}.metric strong{display:block;font-size:1.35rem}
    .test-card{margin:12px 0;overflow:hidden}.test-card summary{cursor:pointer;display:grid;gap:8px;padding:16px}
    .test-details{border-top:1px solid #34445a;padding:8px 18px 18px}
    .attempt{border-top:1px solid #34445a;margin-top:18px;padding-top:8px}
    .status{border-radius:999px;display:inline-block;font-size:.82rem;font-weight:700;padding:3px 9px;width:max-content}
    .passed{background:#14532d;color:#bbf7d0}.failed,.timedOut,.interrupted{background:#7f1d1d;color:#fecaca}
    .skipped{background:#713f12;color:#fde68a}
    pre{background:#0b1220;border-radius:6px;max-height:360px;overflow:auto;padding:12px;white-space:pre-wrap;overflow-wrap:anywhere}
    .steps{padding-left:24px}.steps li{margin:8px 0;padding-left:calc(var(--depth)*12px)}.steps small{margin-left:8px}
    a{color:#93c5fd}
    @media(min-width:700px){.test-card summary{grid-template-columns:auto 1fr}.test-card summary small{grid-column:2}}
  </style>
</head>
<body>
  <header>
    <h1>Reporte de pruebas automatizadas de Taskboard</h1>
    <p class="muted">Playwright · navegador Chromium · resultado general: <strong>${escapeHtml(statusLabel(status))}</strong></p>
    <p>Inicio: ${escapeHtml(startedAt.toISOString())} · Fin: ${escapeHtml(finishedAt.toISOString())} · Duración total: ${duration} ms</p>
    <ul>${metadata}</ul>
  </header>
  <section class="summary" aria-label="Resumen de resultados">
    <div class="metric"><strong>${tests.length}/${expectedTests}</strong>pruebas registradas</div>
    <div class="metric"><strong>${passed}</strong>aprobadas</div>
    <div class="metric"><strong>${failed}</strong>fallidas</div>
    <div class="metric"><strong>${skipped}</strong>omitidas</div>
    <div class="metric"><strong>${notRun}</strong>no ejecutadas</div>
    <div class="metric"><strong>${flaky}</strong>aprobadas tras reintento</div>
  </section>
  <main>
    <h2>Detalle por prueba</h2>
    <p class="muted">Abre cada prueba para ver componente, archivo y línea, navegador, duración, reintentos, pasos disponibles y diagnóstico técnico.</p>
    ${cards}
  </main>
  <footer class="muted">
    <p>Los cuerpos de peticiones, cookies, tokens, contraseñas y adjuntos binarios no se incluyen en este reporte.</p>
    <p>El reporte interactivo original de Playwright y sus trazas/capturas se conservan como artefacto separado de GitHub Actions.</p>
  </footer>
</body>
</html>
`;
}

class SpanishPlaywrightReporter {
  constructor(options = {}) {
    this.outputFile = options.outputFile || "playwright-report/index.html";
    this.tests = new Map();
    this.startedAt = new Date();
    this.expectedTests = 0;
  }

  onBegin(_config, suite) {
    this.startedAt = new Date();
    this.expectedTests = suite.allTests().length;
    this.tests = new Map(
      suite.allTests().map((test) => [
        test.id,
        {
          title: test.title,
          suite: test.titlePath().slice(0, -1),
          attempts: [],
        },
      ]),
    );
  }

  onTestEnd(test, result) {
    const attempt = attemptFromResult(test, result);
    const existing = this.tests.get(test.id) || {
      title: test.title,
      suite: test.titlePath().slice(0, -1),
      attempts: [],
    };
    existing.attempts.push(attempt);
    this.tests.set(test.id, existing);
  }

  onEnd(result) {
    const finishedAt = new Date();
    const output = path.resolve(this.outputFile);
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(
      output,
      renderReport({
        tests: [...this.tests.values()],
        status: result.status,
        startedAt: this.startedAt,
        finishedAt,
        expectedTests: this.expectedTests,
      }),
      "utf8",
    );
    console.log(`Reporte de Playwright en español generado: ${output}`);
  }
}

module.exports = SpanishPlaywrightReporter;
module.exports.escapeHtml = escapeHtml;
module.exports.flattenSteps = flattenSteps;
module.exports.redactText = redactText;
module.exports.renderReport = renderReport;
