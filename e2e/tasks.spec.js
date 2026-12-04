const { test, expect } = require("@playwright/test");
const { randomUUID } = require("node:crypto");
const { attachScreenshot } = require("./helpers");

test("La persona puede registrarse, iniciar sesión y gestionar sus tareas privadas", async ({ page }, testInfo) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Taskboard" })).toBeVisible();
  await expect(page.locator("#board")).toBeHidden();
  await attachScreenshot(page, testInfo, "login-and-registration");

  const email = `e2e-${randomUUID()}@example.com`;
  const password = "ClaveE2E2026!";
  await page.getByLabel("Correo electrónico (registro)").fill(email);
  await page.getByLabel("Contraseña (mínimo 12 caracteres)").fill(password);
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(page.getByText(email)).toBeVisible();
  await expect(page.getByText("Aún no hay tareas")).toBeVisible();
  await attachScreenshot(page, testInfo, "empty-taskboard");

  await page.getByLabel("Título").fill("Validar despliegue");
  await page.getByLabel("Descripción").fill("Prueba de extremo a extremo");
  await page.getByRole("button", { name: "Crear tarea" }).click();

  const task = page.locator(".task-card");
  await expect(task.getByRole("heading", { name: "Validar despliegue" })).toBeVisible();
  await expect(task.getByText("Pendiente")).toBeVisible();
  await attachScreenshot(page, testInfo, "task-created");
  await task.getByRole("button", { name: "Avanzar tarea" }).click();
  await expect(task.getByText("En progreso")).toBeVisible();
  await attachScreenshot(page, testInfo, "task-in-progress");

  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page.locator("#board")).toBeHidden();
  await attachScreenshot(page, testInfo, "logged-out");
  await page.getByLabel("Correo electrónico (inicio de sesión)").fill(email);
  await page.getByLabel("Contraseña", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(task.getByText("En progreso")).toBeVisible();
  await attachScreenshot(page, testInfo, "logged-in-with-saved-task");
  await task.getByRole("button", { name: "Avanzar tarea" }).click();
  await expect(task.getByText("Terminada")).toBeVisible();
  await attachScreenshot(page, testInfo, "task-completed");
  await task.getByRole("button", { name: "Eliminar tarea" }).click();
  await expect(page.getByText("Aún no hay tareas")).toBeVisible();
  await attachScreenshot(page, testInfo, "empty-taskboard-after-delete");
});

test("El tablero requiere sesión y exige un título para la tarea", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#board")).toBeHidden();
  await page.getByLabel("Correo electrónico (registro)").fill(`empty-${randomUUID()}@example.com`);
  await page.getByLabel("Contraseña (mínimo 12 caracteres)").fill("ClaveE2E2026!");
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(page.locator("#board")).toBeVisible();
  await page.getByRole("button", { name: "Crear tarea" }).click();
  const titleIsValid = await page.getByLabel("Título").evaluate((input) => input.validity.valid);
  expect(titleIsValid).toBe(false);
  await expect(page.getByText("Esto es una prueba, debe salir recontramal")).toBeVisible();
});

test("El inicio de sesión rechaza credenciales inválidas sin abandonar la pantalla", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Correo electrónico (inicio de sesión)").fill("missing@example.com");
  await page.getByLabel("Contraseña", { exact: true }).fill("WrongPassphrase2026!");
  await page.getByRole("button", { name: "Iniciar sesión" }).click();

  await expect(page.locator("#auth-message")).toContainText(
    "No se pudo iniciar sesión: Correo o contraseña incorrectos.",
  );
  await expect(page.locator("#board")).toBeHidden();
});

test("El registro duplicado muestra un mensaje útil", async ({ page }) => {
  const email = `duplicate-${randomUUID()}@example.com`;
  await page.goto("/");
  await page.getByLabel("Correo electrónico (registro)").fill(email);
  await page.getByLabel("Contraseña (mínimo 12 caracteres)").fill("ClaveE2E2026!");
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await page.getByRole("button", { name: "Cerrar sesión" }).click();

  await page.getByLabel("Correo electrónico (registro)").fill(email);
  await page.getByLabel("Contraseña (mínimo 12 caracteres)").fill("ClaveE2E2026!");
  await page.getByRole("button", { name: "Crear cuenta" }).click();

  await expect(page.locator("#auth-message")).toContainText(
    "Ya existe una cuenta con ese correo.",
  );
});

test("El registro muestra el correo normalizado", async ({ page }) => {
  const email = `UPPER-${randomUUID()}@Example.COM`;
  await page.goto("/");
  await page.getByLabel("Correo electrónico (registro)").fill(email);
  await page.getByLabel("Contraseña (mínimo 12 caracteres)").fill("ClaveE2E2026!");
  await page.getByRole("button", { name: "Crear cuenta" }).click();

  await expect(page.locator("#account-email")).toHaveText(email.toLowerCase());
});

test("La sesión y las tareas persisten al recargar la página", async ({ page }) => {
  await page.goto("/");
  const email = `reload-${randomUUID()}@example.com`;
  await page.getByLabel("Correo electrónico (registro)").fill(email);
  await page.getByLabel("Contraseña (mínimo 12 caracteres)").fill("ClaveE2E2026!");
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await page.getByLabel("Título").fill("Persisted task");
  await page.getByRole("button", { name: "Crear tarea" }).click();

  await page.reload();

  await expect(page.locator("#board")).toBeVisible();
  await expect(page.locator(".task-card")).toContainText("Persisted task");
});

test("El conteo, las descripciones y el orden de tareas se mantienen sincronizados", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Correo electrónico (registro)").fill(`count-${randomUUID()}@example.com`);
  await page.getByLabel("Contraseña (mínimo 12 caracteres)").fill("ClaveE2E2026!");
  await page.getByRole("button", { name: "Crear cuenta" }).click();

  await page.getByLabel("Título").fill("First task");
  await page.getByRole("button", { name: "Crear tarea" }).click();
  await expect(page.locator("#task-count")).toHaveText("1 tarea");
  await expect(page.locator(".task-card")).toContainText("Sin descripción");

  await page.getByLabel("Título").fill("Second task");
  await page.getByLabel("Descripción").fill("  Details  ");
  await page.getByRole("button", { name: "Crear tarea" }).click();

  const cards = page.locator(".task-card");
  await expect(page.locator("#task-count")).toHaveText("2 tareas");
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0)).toContainText("Second task");
  await expect(cards.nth(0)).toContainText("Details");
  await expect(cards.nth(1)).toContainText("First task");
});

test("Eliminar una tarea actualiza el conteo y conserva las restantes", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Correo electrónico (registro)").fill(`delete-one-${randomUUID()}@example.com`);
  await page.getByLabel("Contraseña (mínimo 12 caracteres)").fill("ClaveE2E2026!");
  await page.getByRole("button", { name: "Crear cuenta" }).click();

  for (const [index, title] of ["Keep task", "Delete task"].entries()) {
    await page.getByLabel("Título").fill(title);
    await page.getByRole("button", { name: "Crear tarea" }).click();
    await expect(page.locator(".task-card")).toHaveCount(index + 1);
  }

  await page.getByRole("button", { name: "Eliminar tarea: Delete task" }).click();

  await expect(page.locator("#task-count")).toHaveText("1 tarea");
  await expect(page.getByText("Keep task")).toBeVisible();
  await expect(page.getByText("Delete task")).toHaveCount(0);
  await expect(page.getByText("Aún no hay tareas")).toBeHidden();
});

test("Una tarea terminada se puede reabrir", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Correo electrónico (registro)").fill(`reopen-${randomUUID()}@example.com`);
  await page.getByLabel("Contraseña (mínimo 12 caracteres)").fill("ClaveE2E2026!");
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await page.getByLabel("Título").fill("Reopen task");
  await page.getByRole("button", { name: "Crear tarea" }).click();

  const task = page.locator(".task-card");
  await task.getByRole("button", { name: "Avanzar tarea: Reopen task" }).click();
  await task.getByRole("button", { name: "Avanzar tarea: Reopen task" }).click();
  await expect(task.getByText("Terminada")).toBeVisible();
  await task.getByRole("button", { name: "Reabrir tarea: Reopen task" }).click();

  await expect(task.getByText("Pendiente")).toBeVisible();
  await expect(task.getByRole("button", { name: "Avanzar tarea: Reopen task" })).toBeVisible();
});

test("Las tareas siguen siendo privadas al iniciar sesión con otra cuenta", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Correo electrónico (registro)").fill(`owner-${randomUUID()}@example.com`);
  await page.getByLabel("Contraseña (mínimo 12 caracteres)").fill("ClaveE2E2026!");
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await page.getByLabel("Título").fill("Private task");
  await page.getByRole("button", { name: "Crear tarea" }).click();
  await page.getByRole("button", { name: "Cerrar sesión" }).click();

  await page.getByLabel("Correo electrónico (registro)").fill(`other-${randomUUID()}@example.com`);
  await page.getByLabel("Contraseña (mínimo 12 caracteres)").fill("ClaveE2E2026!");
  await page.getByRole("button", { name: "Crear cuenta" }).click();

  await expect(page.getByText("Aún no hay tareas")).toBeVisible();
  await expect(page.getByText("Private task")).toHaveCount(0);
});

test("El registro bloquea un correo inválido en el navegador", async ({ page }) => {
  await page.goto("/");
  const email = page.getByLabel("Correo electrónico (registro)");
  await email.fill("not-an-email");
  await page.getByLabel("Contraseña (mínimo 12 caracteres)").fill("ClaveE2E2026!");

  expect(await email.evaluate((input) => input.validity.typeMismatch)).toBe(true);
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(page.locator("#auth-message")).toBeHidden();
  await expect(page.locator("#board")).toBeHidden();
});

test("El registro exige la longitud mínima de contraseña en el navegador", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Correo electrónico (registro)").fill(`short-${randomUUID()}@example.com`);
  const password = page.getByLabel("Contraseña (mínimo 12 caracteres)");
  await password.fill("short");

  expect(await password.evaluate((input) => input.validity.tooShort)).toBe(true);
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(page.locator("#board")).toBeHidden();
});

test("Los títulos con solo espacios muestran una validación en línea", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Correo electrónico (registro)").fill(`spaces-${randomUUID()}@example.com`);
  await page.getByLabel("Contraseña (mínimo 12 caracteres)").fill("ClaveE2E2026!");
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await page.getByLabel("Título").fill("   ");
  await page.getByRole("button", { name: "Crear tarea" }).click();

  await expect(page.locator("#form-message")).toHaveText("Escribe un título para la tarea.");
  await expect(page.locator(".task-card")).toHaveCount(0);
});

test("El diseño móvil cabe en la pantalla sin desplazamiento horizontal", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");

  const dimensions = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  const panels = page.locator("#auth-view .panel");
  const firstPanel = await panels.nth(0).boundingBox();
  const secondPanel = await panels.nth(1).boundingBox();

  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth);
  expect(secondPanel.y).toBeGreaterThan(firstPanel.y);
});

test("La navegación con teclado enfoca visiblemente el campo de inicio de sesión", async ({ page }, testInfo) => {
  await page.goto("/");
  await page.keyboard.press("Tab");

  const email = page.getByLabel("Correo electrónico (inicio de sesión)");
  await expect(email).toBeFocused();
  const outline = await email.evaluate((input) => {
    const style = getComputedStyle(input);
    return { width: Number.parseFloat(style.outlineWidth), style: style.outlineStyle };
  });
  expect(outline.width).toBeGreaterThanOrEqual(2);
  expect(outline.style).toBe("solid");
  await attachScreenshot(page, testInfo, "keyboard-focus-indicator");
});

test("Los errores al cargar tareas se anuncian en el tablero", async ({ page }) => {
  await page.route("**/api/auth/me", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ id: 1, email: "mock@example.com", created_at: "2026-01-01" }),
    }),
  );
  await page.route("**/api/tasks", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ detail: "Service unavailable" }),
    }),
  );
  await page.goto("/");

  await expect(page.locator("#error-message")).toContainText(
    "No se pudieron cargar las tareas: Service unavailable",
  );
});

test("Una sesión vencida durante la carga devuelve al inicio de sesión", async ({ page }) => {
  await page.route("**/api/auth/me", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ id: 1, email: "mock@example.com", created_at: "2026-01-01" }),
    }),
  );
  await page.route("**/api/tasks", (route) =>
    route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ detail: "Unauthorized" }),
    }),
  );
  await page.goto("/");

  await expect(page.locator("#auth-view")).toBeVisible();
  await expect(page.locator("#auth-message")).toHaveText(
    "Tu sesión venció. Inicia sesión de nuevo.",
  );
});

test("Los errores al crear una tarea se muestran sin borrar el formulario", async ({ page }) => {
  await page.route("**/api/auth/me", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ id: 1, email: "mock@example.com", created_at: "2026-01-01" }),
    }),
  );
  await page.route("**/api/tasks", (route) =>
    route.request().method() === "GET"
      ? route.fulfill({ status: 200, contentType: "application/json", body: "[]" })
      : route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ detail: "Write unavailable" }),
        }),
  );
  await page.goto("/");
  await page.getByLabel("Título").fill("Keep this value");
  await page.getByRole("button", { name: "Crear tarea" }).click();

  await expect(page.locator("#form-message")).toContainText(
    "No se pudo crear la tarea: Write unavailable",
  );
  await expect(page.getByLabel("Título")).toHaveValue("Keep this value");
});

test("Los errores al actualizar tareas se anuncian", async ({ page }) => {
  await page.route("**/api/auth/me", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ id: 1, email: "mock@example.com", created_at: "2026-01-01" }),
    }),
  );
  await page.route("**/api/tasks**", (route) =>
    route.request().method() === "GET"
      ? route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([
            {
              id: 10,
              title: "Mock task",
              description: "",
              status: "todo",
              created_at: "2026-01-01",
            },
          ]),
        })
      : route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ detail: "Update unavailable" }),
        }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Avanzar tarea: Mock task" }).click();

  await expect(page.locator("#error-message")).toContainText(
    "No se pudo actualizar la tarea: Update unavailable",
  );
});

test("Los errores al eliminar tareas se anuncian", async ({ page }) => {
  await page.route("**/api/auth/me", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ id: 1, email: "mock@example.com", created_at: "2026-01-01" }),
    }),
  );
  await page.route("**/api/tasks**", (route) =>
    route.request().method() === "GET"
      ? route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([
            {
              id: 10,
              title: "Mock task",
              description: "",
              status: "todo",
              created_at: "2026-01-01",
            },
          ]),
        })
      : route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ detail: "Delete unavailable" }),
        }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Eliminar tarea: Mock task" }).click();

  await expect(page.locator("#error-message")).toContainText(
    "No se pudo actualizar la tarea: Delete unavailable",
  );
});

test("Los errores al cerrar sesión se anuncian y mantienen el tablero visible", async ({ page }) => {
  await page.route("**/api/auth/me", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ id: 1, email: "mock@example.com", created_at: "2026-01-01" }),
    }),
  );
  await page.route("**/api/tasks", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
  );
  await page.route("**/api/auth/logout", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ detail: "Logout unavailable" }),
    }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Cerrar sesión" }).click();

  await expect(page.locator("#error-message")).toContainText(
    "No se pudo cerrar la sesión: Logout unavailable",
  );
  await expect(page.locator("#board")).toBeVisible();
});

test("Los errores iniciales de conexión a la API se muestran en la pantalla de acceso", async ({ page }) => {
  await page.route("**/api/auth/me", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ detail: "Service unavailable" }),
    }),
  );
  await page.goto("/");

  await expect(page.locator("#auth-message")).toContainText(
    "No se pudo conectar con Taskboard: Service unavailable",
  );
  await expect(page.locator("#board")).toBeHidden();
});