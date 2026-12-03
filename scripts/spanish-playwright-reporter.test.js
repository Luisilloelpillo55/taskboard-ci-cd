"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const SpanishPlaywrightReporter = require("./spanish-playwright-reporter");

test("writes a Spanish HTML report with diagnostics and redacted browser steps", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "taskboard-playwright-report-"));
  const outputFile = path.join(directory, "index.html");
  const reporter = new SpanishPlaywrightReporter({ outputFile });
  const playwrightTest = {
    id: "test-id",
    title: "El acceso funciona",
    titlePath: () => ["e2e", "Suite en español", "El acceso funciona"],
    location: { file: path.join(process.cwd(), "e2e", "auth.spec.js"), line: 12 },
    parent: { project: () => ({ name: "chromium" }) },
  };

  try {
    reporter.onBegin({}, { allTests: () => [playwrightTest] });
    reporter.onTestEnd(playwrightTest, {
      status: "failed",
      duration: 123,
      retry: 0,
      steps: [
        {
          category: "pw:api",
          title: 'locator.fill("sensitive-password")',
          duration: 3,
          steps: [],
        },
      ],
      errors: [{ message: "Fallo en user@example.com", stack: "at example.js:1" }],
      stdout: [Buffer.from("authorization=private-value")],
      stderr: [],
    });
    reporter.onEnd({ status: "failed" });

    const html = fs.readFileSync(outputFile, "utf8");
    assert.match(html, /<html lang="es">/);
    assert.match(html, /Reporte de pruebas automatizadas de Taskboard/);
    assert.match(html, /El acceso funciona/);
    assert.match(html, /Frontend/);
    assert.match(html, /e2e\/auth\.spec\.js:12/);
    assert.match(html, /Fallo en \[CORREO REDACTADO\]/);
    assert.match(html, /parámetros omitidos/);
    assert.doesNotMatch(html, /sensitive-password|private-value|user@example\.com/);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
