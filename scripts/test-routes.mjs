process.env.POLITEST_DISABLE_EXTERNAL = "1";
import { MockedResponse } from "next/dist/server/lib/mock-request.js";
import { IncomingMessage } from "node:http";
import { Socket } from "node:net";
import { publicMenus } from "../src/lib/admin/structure.js";
import { formats } from "../src/lib/learning/exercises.js";
import { snapshotData } from "../tests/fixtures.js";
import { testAuthenticator } from "../tests/passkey-fixture.js";
import { checkStripeRoutes } from "../tests/stripe-fixture.js";
import { testStore } from "../tests/adapter.js";
import next from "next";
import fs from "node:fs";
import assert from "node:assert/strict";
import { requiresConfirmation } from "../src/lib/security-policy.js";
import { formRevision } from "../src/lib/forms.js";
import { randomBytes, randomUUID } from "node:crypto";
process.env.NODE_ENV = "production";
process.env.AUTH_SECRET = randomBytes(40).toString("hex");
process.env.MONGODB_URI = "";
process.env.ADMIN_PATH = "admin";
process.env.STRIPE_SECRET_KEY = "sk_test_fixture";
process.env.STRIPE_PRICE_ID = "price_fixture";
process.env.STRIPE_PRODUCT_ID = "product_fixture";
process.env.SMTP_URL = "";
process.env.FORM_NOTIFICATION_EMAIL = "forms@example.test";
process.env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000";
const snapshot = snapshotData();
function checkPlusPrices(html) {
  assert.match(html, />4,99 €<\/strong>/);
  if (!snapshot.fields.pricing.annualPrice) return;
  assert.match(html, />12,99 €<\/strong>/);
  assert.match(html, />39,99 €<\/strong>/);
  assert.match(html, /4,33 €\/mes/);
  assert.match(html, /3,33 €\/mes/);
  assert.match(html, /1,98 € \(13,2 %\)/);
  assert.match(html, /19,89 € \(33,2 %\)/);
  assert.ok(html.includes(snapshot.fields.pricing.bestPrice));
}
globalThis.__politestTestAdapter = testStore({ posts: true, snapshot });
const exam = snapshot.fields.exam;
const paper = Object.values(snapshot.items)
  .map((i) => i.live)
  .find((p) => p?.kind === "paper" && p.access === "free");
const restricted = Object.values(snapshot.items)
  .map((i) => i.live)
  .find((p) => p?.kind === "paper" && p.access === "plus");
const article = exam ? "plan-ingles-guardia-civil" : "plan-ingles-a2-cuatro-semanas";
const app = next({ dev: false, dir: process.cwd(), hostname: "localhost", port: 3000 });
await app.prepare();
const handle = app.getRequestHandler();
const jar = new Map();
const visual = process.argv.includes("--visual"),
  pages = {};
let state = "Público";
async function visit(url, data, method = data ? "POST" : "GET", headers = {}) {
  const chunks = [];
  const req = new IncomingMessage(new Socket());
  req.url = url;
  req.method = method;
  req.headers = {
    ...headers,
    host: "localhost:3000",
    origin: "http://localhost:3000",
    "content-type": "application/json",
    cookie: [...jar].map(([k, v]) => k + "=" + v).join("; "),
  };
  if (data) req.push(Buffer.from(JSON.stringify(data)));
  req.push(null);
  req.complete = true;
  const res = new MockedResponse({
    socket: req.socket,
    resWriter: (c) => {
      chunks.push(Buffer.from(c));
      return true;
    },
  });
  Object.defineProperty(res, "req", { value: req });
  await handle(req, res);
  await res.hasStreamed;
  for (const header of [res.getHeader("set-cookie") || []]
    .flat()
    .flatMap((h) => h.split(/,\s*(?=politest_)/))) {
    const [k, v] = header.split(";")[0].split("=");
    if (v) jar.set(k, v);
    else jar.delete(k);
  }
  const body = Buffer.concat(chunks).toString();
  if (["/", "/admin", "/login", "/mi-cuenta/perfil"].includes(url) && res.statusCode === 200) {
    const policy = String(res.getHeader("content-security-policy"));
    const nonce = /'nonce-([^']+)'/.exec(policy)?.[1];
    assert.ok(nonce, url + " nonce");
    const scripts = body.match(/<script\b[^>]*>/g) || [];
    assert.ok(
      scripts.length && scripts.every((tag) => tag.includes('nonce="' + nonce + '"')),
      url + " script nonce",
    );
  }
  console.log(method, url, res.statusCode, body.length);
  // With a streamed loading screen Next can send the redirect after the HTTP headers.
  const streamed = body.match(
    /<meta [^>]*id="__next-page-redirect"[^>]*content="[01];url=([^"]+)"/,
  );
  if (streamed) {
    assert.equal(url, "/admin/login");
    assert.equal(res.statusCode, 200);
    return { status: res.statusCode, body, location: streamed[1] };
  }
  // A streamed notFound boundary can have status 200 and no page heading.
  if (body.includes("NEXT_HTTP_ERROR_FALLBACK;404") && url === "/blog/qa-temp")
    return { status: res.statusCode, body };
  if (!url.startsWith("/api/") && res.statusCode === 200 && body.includes("<html")) {
    assert.equal(body.match(/<h1[ >]/g)?.length, 1, url);
    assert.equal(
      body.match(/<section[ >]/g)?.length || 0,
      body.match(/<section[^>]*><div class="container"><div/g)?.length || 0,
      url,
    );
    assert.doesNotMatch(body, /<(?:select|option|optgroup|datalist)\b/i, url);
    const expectedControls = {
      "/gramatica": exam ? ["nivel", "acceso", "estado"] : ["ruta", "nivel", "acceso", "estado"],
      "/simulacros": exam ? ["acceso", "estado"] : ["ruta", "tiempo", "acceso", "estado"],
      "/mi-cuenta/ejercicios": exam ? ["estado"] : ["ruta", "estado"],
      "/mi-cuenta/simulacros": exam ? ["estado"] : ["ruta", "estado"],
      "/mi-cuenta/perfil": exam ? ["preference", "zone"] : ["route", "preference", "zone"],
      "/blog": ["tema", "examen", "orden"],
      "/admin": [null],
      "/admin/login": [null],
      "/admin/paginas/portada": [null, null, null],
      "/admin/paginas": [null],
      "/admin/menus": [null, null, null, null, null],
      "/admin/envios": [null, "form", "status"],
      "/admin/blog": [null, "estado"],
      "/admin/blog/new": [null, null, null, null],
      "/admin/temario": [null, "estado", "plan"],
      "/admin/simulacros": [null, "estado", "plan"],
      "/admin/certificados": [null, "estado"],
      "/admin/importar": [null, null],
    }[url.split("?")[0]];
    if (expectedControls) {
      const fields = body.match(/<input[^>]*role="combobox"[^>]*>/g) || [];
      assert.equal(fields.length, expectedControls.length, url + " · combobox");
      assert.equal(
        (body.match(/politest-select__control\b/g) || []).length,
        expectedControls.length,
        url + " · React Select",
      );
      for (const control of fields) {
        const id = control.match(/ id="([^"]+)"/)?.[1];
        assert.ok(id && body.includes('for="' + id + '"'), url + " · etiqueta");
      }
      for (const field of expectedControls.filter(Boolean)) {
        const hidden = body
          .match(/<input[^>]*type="hidden"[^>]*>/g)
          ?.find((tag) => tag.includes('name="' + field + '"'));
        assert.ok(hidden, url + " · " + field);
        const value = new URL(url, "http://localhost").searchParams.get(field);
        if (value !== null) assert.ok(hidden.includes('value="' + value + '"'), "Valor " + field);
      }
    }
    if (visual && !url.includes("qa-temp")) pages[state + " · " + url] = body;
    if (process.env.POLITEST_QA_DIR)
      fs.writeFileSync(
        process.env.POLITEST_QA_DIR + "/" + (url.replaceAll("/", "-") || "index") + ".html",
        body,
      );
  }
  return { status: res.statusCode, body, location: res.getHeader("location") };
}
try {
  const home = await visit("/");
  assert.equal(home.status, 200);
  if (snapshot.fields.homepage.showPlans) checkPlusPrices(home.body);
  assert.ok(home.body.includes(snapshot.fields.guest.primary));
  const head = home.body.split("</head>")[0];
  assert.match(head, /<meta name="description" content="[^"]+"/);
  assert.match(home.body, /<img[^>]*fetchpriority="high"[^>]*class="banner-photo/i);
  assert.match(home.body, /aria-controls="movil"[^>]*aria-expanded="false"/);
  const menu = home.body.match(/<dialog[^>]*id="movil"[^>]*>[\s\S]*?<\/dialog>/)?.[0];
  assert.ok(menu && !menu.match(/<dialog[^>]*\bopen\b/));
  for (const link of [
    "blog",
    "gramatica",
    "practicar",
    "simulacros",
    "precios",
    "requisitos",
    "diagnostico",
    "login",
    "registro",
  ])
    assert.ok(menu.includes('href="/' + link + '"'), link);
  const { header, mobile } = publicMenus(snapshot.fields.general, snapshot.fields.menus);
  const groupCount = (links) => new Set(links.map((item) => item.group).filter(Boolean)).size;
  assert.equal(
    (home.body.match(/<details name="desktop-links"/g) || []).length,
    groupCount(header),
  );
  assert.doesNotMatch(menu, /<details/);
  assert.equal((menu.match(/aria-controls="mobile-group-\d+"/g) || []).length, groupCount(mobile));
  assert.equal((menu.match(/id="mobile-group-\d+" inert=""/g) || []).length, groupCount(mobile));
  const plusTopic = snapshot.items.g05.live;
  assert.equal(plusTopic.access, "plus");
  async function checkPlusTopic(allowed) {
    const lesson = await visit("/gramatica/" + plusTopic.slug);
    const practice = await visit("/practicar/" + plusTopic.slug);
    assert.equal(lesson.status, 200);
    assert.equal(practice.status, 200);
    assert.equal(lesson.body.includes("En esta lección"), allowed);
    assert.equal(practice.body.includes("Empezar sesión"), allowed);
    assert.equal(practice.body.includes("Ver explicación completa"), allowed);
    for (const page of [lesson, practice]) {
      assert.equal(page.body.includes("forma parte de Plus"), !allowed);
      assert.doesNotMatch(page.body, /g05-q01|g05-practice/);
    }
    if (!allowed) {
      assert.match(practice.body, /Muestra gratuita/);
      assert.equal(
        (
          await visit("/api/attempts", {
            mode: "focus",
            topic: plusTopic.id,
            format: "arrange",
            stage: "easy",
          })
        ).status,
        403,
      );
    }
  }
  await checkPlusTopic(false);
  const combinedFilters = exam
    ? "/gramatica?acceso=free&nivel=Refuerzo&estado=pending"
    : "/gramatica?acceso=free&ruta=cambridge-a2-key&nivel=Bases&estado=pending";
  for (const path of [
    "/blog",
    exam
      ? "/blog?tema=examen&examen=guardia-civil&q=nota&orden=antiguos"
      : "/blog?tema=examen&examen=guardia-civil&q=numeros&orden=antiguos",
    "/blog?pagina=2",
    "/blog/" + article,
    "/gramatica",
    combinedFilters,
    "/gramatica/present-perfect",
    "/gramatica/possessive-forms",
    "/practicar",
    "/practicar/be-in-the-present",
    "/practicar/possessive-forms",
    "/como-practicar",
    ...["translation", "pairs", "sort", "correction", "dialogue", "single", "gap"].map(
      (t) => "/como-practicar?tipo=" + t,
    ),
    "/diagnostico",
    "/simulacros",
    "/simulacros?acceso=plus",
    "/simulacros/" + paper.slug,
    "/precios",
    "/requisitos",
    ...(exam
      ? [
          "/examenes-guardia-civil-pdf",
          "/gramatica/question-tags",
          "/practicar/question-tags",
          "/gramatica?nivel=&acceso=&estado=",
        ]
      : ["/certificados/cambridge-a2-key", "/certificados/aptis-esol-general"]),
    "/login",
    "/registro",
    "/recuperar",
    "/ayuda",
    "/contacto",
    "/cookies",
    "/aviso-legal",
    "/privacidad",
    "/condiciones",
    "/preguntas-frecuentes",
  ]) {
    const response = await visit(path);
    assert.equal(response.status, 200);
    if (path === "/precios") {
      assert.match(response.body, />0 €<\/strong>/);
      checkPlusPrices(response.body);
    }
    if (path.startsWith("/blog?tema")) {
      assert.match(
        response.body,
        exam ? /calcular-nota-ingles-guardia-civil/ : /listening-aptis-numeros-horas/,
      );
      assert.doesNotMatch(response.body, /plan-ingles-a2-cuatro-semanas/);
    }
    if (exam) {
      assert.doesNotMatch(response.body, /Cambridge|Aptis|Policía Nacional|Inglés A2/i, path);
      if (path === "/practicar/question-tags" && snapshot.fields.studio) {
        for (const label of Object.values(formats))
          assert.ok(response.body.includes("<strong>" + label + "</strong>"), label);
        assert.doesNotMatch(response.body, /gc05-practice-|gc05-v2-/);
      }
      if (path === "/examenes-guardia-civil-pdf") {
        for (const row of exam.sessions)
          for (const pdf of [row.paperA, row.paperB, row.keyPdf].filter(Boolean))
            assert.ok(response.body.includes('href="' + pdf + '"'));
      }
    }
    if (path === combinedFilters) {
      assert.match(response.body.replaceAll("<!-- -->", ""), />\d+ temas?<\/p>/);
      assert.match(response.body, /be-in-the-present\?volver=/);
    }
    assert.doesNotMatch(
      response.body,
      /g25-q01|She ___ finished her shift|I always carry ___ camera|My training centre ___ a|MONGODB_URI|AUTH_SECRET/,
    );
  }
  async function api(path, input, method) {
    if (requiresConfirmation(path, input?.action))
      input = { ...input, confirmed: true, confirmationPassword: password };
    const { status, body } = await visit("/api/" + path, input, method);
    assert.equal(status, 200, body.slice(0, 160));
    return JSON.parse(body);
  }
  assert.equal(
    (await visit("/api/attempts", { mode: "lesson", topic: "g04", stage: "easy" })).status,
    403,
  );
  const studio = snapshot.fields.studio;
  if (studio) {
    for (const path of [
      "/vocabulario",
      "/calculadora",
      "/baja",
      "/formularios/plus",
      "/formularios/privacidad",
      ...[...new Set(exam.sessions.map((s) => s.year))].map(
        (year) => "/examenes-guardia-civil-pdf/" + year,
      ),
    ]) {
      const view = await visit(path);
      assert.equal(view.status, 200, path);
      for (const d of snapshot.fields.vocabulary.filter((d) => d.access === "plus"))
        assert.ok(!view.body.includes(d.cards[0].id), path);
      for (const k of snapshot.fields.answerKeys) assert.ok(!view.body.includes(k.modelA), path);
      assert.ok(!view.body.includes(snapshot.fields.campaign[0].altText));
    }
    const key = snapshot.fields.answerKeys[0];
    const result = await api("exam/mark", {
      keyPdf: key.keyPdf,
      model: "A",
      answers: key.modelA.split(""),
    });
    assert.equal(result.net, 20);
    assert.equal(
      (await visit("/api/exam/mark", { keyPdf: "bad", model: "A", answers: [] })).status,
      422,
    );
    assert.equal((await visit("/api/admin/marketing/dia-01")).status, 403);
    assert.equal((await visit("/api/marketing/daily")).status, 403);
    assert.equal((await visit("/api/marketing/instagram/dia-01?ticket=invalid")).status, 404);
    const event = { event: "visit", source: "instagram", campaign: "dia-01", token: randomUUID() };
    assert.equal((await api("marketing/event", event)).recorded, false);
    jar.set("politest_consent", "allow");
    assert.equal((await api("marketing/event", event)).recorded, false);
    jar.set("politest_campaign", "allow");
    // Consent alone cannot activate tracking while marketing is disabled.
    assert.equal((await api("marketing/event", event)).recorded, false);
    jar.delete("politest_consent");
    jar.delete("politest_campaign");
  }
  const form = snapshot.fields.forms.items.find((f) => f.id === snapshot.fields.forms.contact);
  const inquiry = {
    id: randomUUID(),
    form: form.id,
    revision: formRevision(form),
    values: Object.fromEntries(
      form.fields.map((f) => [
        f.id,
        f.type === "email" ? "learner@example.test" : f.type === "consent" ? true : "QA input",
      ]),
    ),
  };
  const contact = await visit("/contacto");
  assert.doesNotMatch(contact.body, /forms@example.test|formRecipients|CONTACT_RECIPIENT/);
  assert.match(contact.body, /type="email"/);
  assert.match(contact.body, /type="checkbox"/);
  assert.equal((await visit("/api/forms", { ...inquiry, values: {} })).status, 422);
  assert.deepEqual(await api("forms", inquiry), { ok: true });
  assert.deepEqual(await api("forms", inquiry), { ok: true });
  assert.equal((await globalThis.__politestTestAdapter.list("submissions")).length, 1);
  const attempt = await api("attempts", { mode: "diagnostic", route: paper.routes[0] });
  const path = "attempts/" + attempt.id;
  const play = await visit("/intentos/" + attempt.id);
  assert.match(play.body, /site-header fixed inset-x-0 top-0/);
  assert.equal(play.body.match(/<main\b/g)?.length, 1);
  assert.doesNotMatch(play.body, /The centre is singular|Use have before you|La opción que encaja/);
  const updated = await api(
    path,
    { v: attempt.v, index: 0, value: attempt.questions[0].options[0].id },
    "PATCH",
  );
  const out = await api(path + "/submit", { v: updated.v });
  const result = await visit("/resultados/" + out.id);
  assert.ok(result.body.includes(snapshot.diagnostic[0].feedback.en));
  const original = randomBytes(16).toString("hex");
  const password = randomBytes(16).toString("hex");
  const email = "practice@example.test";
  const change = { currentPassword: original, password, confirmPassword: password };
  assert.equal((await visit("/api/auth/password", change)).status, 401);
  const registerPage = await visit("/registro");
  assert.match(registerPage.body, /Confirma tu contraseña/);
  assert.equal(registerPage.body.match(/autoComplete="new-password"/gi)?.length, 2);
  const registration = { email, name: "Lucía", password: original, confirmPassword: original };
  for (const confirmPassword of [undefined, password]) {
    const invalid = await visit("/api/auth/register", { ...registration, confirmPassword });
    assert.equal(invalid.status, 400);
    assert.equal(JSON.parse(invalid.body).error, "Las contraseñas no coinciden.");
  }
  assert.deepEqual(await globalThis.__politestTestAdapter.list("users", { email }), []);
  const createdAccount = await api("auth/register", registration);
  assert.deepEqual(await api("auth/register", registration), createdAccount);
  assert.ok(!jar.get("politest_session"));
  await api("auth/login", { email, password: original });
  assert.equal((await visit("/api/auth/password", change)).status, 403);
  assert.equal((await visit("/api/progress?export=1")).status, 403);
  assert.equal((await visit("/api/support", { message: "Consulta de prueba" })).status, 403);
  const account = globalThis.__politestTestAdapter;
  const [unverified] = await account.list("users", { email });
  assert.ok(!Object.hasOwn(unverified, "confirmPassword"));
  await account.save("users", { ...unverified, verifiedAt: Date.now() }, unverified.v);
  const firstSession = jar.get("politest_session");
  assert.ok(!jar.has("politest_guest"));
  // The second browser has its own cookie jar.
  jar.clear();
  await api("auth/login", { email, password: original });
  const previousSession = jar.get("politest_session");
  assert.ok(firstSession && previousSession && firstSession !== previousSession);
  const { sessions } = await api("auth/sessions", {});
  assert.equal(sessions.length, 2);
  assert.equal(sessions.filter((row) => row.current).length, 1);
  assert.ok(!JSON.stringify(sessions).includes(firstSession));
  await api("auth/revoke", { handle: sessions.find((row) => !row.current).handle });
  jar.set("politest_session", firstSession);
  assert.equal((await visit("/api/progress")).status, 401);
  jar.set("politest_session", previousSession);
  assert.equal(
    (await visit("/api/auth/password", { ...change, currentPassword: "incorrect" })).status,
    403,
  );
  assert.equal(
    (await visit("/api/auth/password", { ...change, confirmPassword: "mismatch" })).status,
    400,
  );
  const [before] = await account.list("users", { email });
  await account.save(
    "users",
    { ...before, reset: { key: "previous", expires: Date.now() + 50000 } },
    before.v,
  );
  const changed = await api("auth/password", change);
  assert.match(changed.message, /Contraseña actualizada/);
  const after = await account.get("users", before._id);
  assert.ok(!after.reset && after.version === before.version + 1);
  const replacement = jar.get("politest_session");
  assert.ok(replacement && replacement !== previousSession);
  for (const revoked of [firstSession, previousSession]) {
    jar.set("politest_session", revoked);
    assert.equal((await visit("/api/progress")).status, 401);
  }
  jar.set("politest_session", replacement);
  assert.equal((await visit("/api/auth/login", { email, password: original })).status, 401);
  state = "Gratis";
  assert.equal((await api("progress"))[0].id, attempt.id);
  for (const key of [
    "",
    "/progreso",
    "/ejercicios",
    "/simulacros",
    "/simulacros?acceso=plus",
    "/errores",
    "/guardados",
    "/suscripcion",
    "/perfil",
  ]) {
    const accountPage = await visit("/mi-cuenta" + key);
    assert.equal(accountPage.status, 200);
    if (key === "/suscripcion") {
      checkPlusPrices(accountPage.body);
    }
    if (key === "/perfil") {
      assert.match(accountPage.body, /Cambiar contraseña/);
      assert.match(accountPage.body, /name="currentPassword"/);
      assert.match(accountPage.body, /name="confirmPassword"/);
      assert.match(accountPage.body, /href="\/recuperar"/);
      assert.ok(!accountPage.body.includes(after.password));
    }
  }
  assert.ok(
    (await visit("/resultados/" + attempt.id)).body.includes(snapshot.diagnostic[0].feedback.en),
  );

  async function checkHeader() {
    const header = (await visit("/")).body.match(/<header[^>]*>[\s\S]*?<\/header>/)?.[0];
    const bar = header.split("<dialog")[0];
    assert.match(bar, /href="\/mi-cuenta"/);
    assert.match(bar, /Mi cuenta/);
    assert.match(bar, /site-header fixed inset-x-0 top-0/);
    assert.doesNotMatch(header, /Continuar|href="\/intentos\//);
    assert.match(bar, /Activar modo oscuro/);
    assert.match(bar, /Activar modo claro/);
  }
  await checkHeader();
  const db = globalThis.__politestTestAdapter;
  if (studio) {
    const unlocked = snapshot.fields.vocabulary.find((d) => d.access === "free").cards[0];
    const locked = snapshot.fields.vocabulary.find((d) => d.access === "plus").cards[0];
    assert.equal(
      (await api("progress/study", { action: "word", id: unlocked.id, state: "known" })).word,
      "known",
    );
    assert.equal(
      (await visit("/api/progress/study", { action: "word", id: locked.id, state: "known" }))
        .status,
      422,
    );
    assert.equal(
      (await visit("/api/admin/marketing", { action: "toggle", enabled: true })).status,
      403,
    );
    const topic = Object.values(snapshot.items).find(
      (i) => i.live?.level === "Examen" && i.live.access === "free",
    ).live.id;
    const mixed = { mode: "mixed", topic, count: 5, filter: "unseen", difficulty: "medium" };
    const one = await api("attempts", mixed),
      two = await api("attempts", mixed);
    assert.equal(new Set([...one.questions, ...two.questions].map((q) => q.id)).size, 10);
    assert.equal(one.questions.length, 5);
    assert.equal((await visit("/api/attempts", { ...mixed, count: 30 })).status, 422);
    const portable = await api("attempts", { mode: "offline", topic });
    assert.equal(portable.questions.length, 10);
    assert.ok(
      portable.questions.every(
        (q) => !q.answer && !q.feedback && q.options.every((o) => !o.reason),
      ),
    );
    const sheet = {
      id: portable.id,
      version: portable.v,
      answers: portable.questions.map((q) => q.options[0].id),
    };
    assert.equal((await visit("/api/progress/offline", { ...sheet, answers: ["no"] })).status, 422);
    assert.equal((await api("progress/offline", sheet)).id, portable.id);
    assert.equal((await api("progress/offline", sheet)).id, portable.id);
    const note = {
      action: "note",
      attempt: portable.id,
      question: portable.questions[0].id,
      text: "Personal test note",
    };
    await api("progress/study", note);
    assert.match((await visit("/mi-cuenta/guardados")).body, /Personal test note/);
    assert.equal(
      (await api("attempts", { mode: "saved", count: 5 })).questions[0].id,
      note.question,
    );
    await api("progress/study", { action: "remove", question: note.question });
    await api("progress/study", { action: "minutes", minutes: 20 });
    await api("progress/study", { action: "consent", allow: true });
    assert.equal((await api("progress?export=1", undefined, "GET")).minutes, 20);
    const diagnostic2 = await api("attempts", { mode: "diagnostic" });
    assert.equal(diagnostic2.questions[0].id, snapshot.fields.diagnostics[0][0].id);
    assert.equal((await visit("/resultados/" + portable.id)).status, 200);
  }
  const panel = await visit("/mi-cuenta");
  assert.match(panel.body, /Tu semana/);
  assert.match(panel.body, /Ajustar duración/);
  assert.match(panel.body, /Progreso por tema/);
  await checkPlusTopic(false);
  const topicPage = await visit("/practicar/present-perfect?tipo=translation&nivel=medium");
  assert.match(topicPage.body, /10 preguntas/);
  assert.doesNotMatch(topicPage.body, /g25-practice|g25-q01/);
  const focused = await api("attempts", {
    mode: "focus",
    topic: "g01",
    stage: "easy",
    format: "arrange",
  });
  assert.equal(focused.questions.length, 10);
  assert.ok(focused.questions.every((q) => q.tiles.length > q.slots && !q.accepted && !q.decoys));
  const focusedPage = await visit("/intentos/" + focused.id);
  assert.match(focusedPage.body, /Fichas disponibles/);
  assert.match(focusedPage.body, /aria-label="Principal"/);
  assert.match(focusedPage.body, /aria-label="Menú móvil"/);
  assert.equal(focusedPage.body.match(/<header\b/g)?.length, 1);
  assert.match(focusedPage.body, /Abrir temporizador/);
  await checkHeader();
  const pending = (await visit("/practicar")).body;
  assert.match(pending, /Sesión pendiente/);
  assert.ok(pending.includes('href="/intentos/' + focused.id + '"'));
  const finished = await api("attempts/" + focused.id + "/submit", { v: focused.v });
  assert.match((await visit("/resultados/" + finished.id + "?ver=blanco")).body, /Subir a/);
  await checkHeader();
  let [u] = await db.list("users", {});
  assert.equal(
    (await visit("/api/admin/tier", { id: u._id, tier: "plus", version: u.v })).status,
    403,
  );
  assert.equal(
    (await visit("/api/admin/submission", { id: inquiry.id, action: "read", version: 2 })).status,
    403,
  );
  assert.equal((await visit("/api/admin/blog", { action: "publish" })).status, 403);
  assert.equal((await visit("/api/admin/export")).status, 403);
  assert.equal((await visit("/api/admin/backup")).status, 403);
  assert.equal(
    (await visit("/api/admin/site", { version: 1, changes: { guest: snapshot.fields.guest } }))
      .status,
    403,
  );
  assert.equal((await visit("/api/admin/cover", { image: "invalid" })).status, 403);
  assert.equal((await visit("/api/support", { message: "Consulta de prueba" })).status, 503);
  assert.equal((await visit("/api/billing/checkout", {})).status, 409);
  u = await checkStripeRoutes({
    visit,
    api,
    db,
    user: u,
    annual: !!snapshot.fields.pricing.annualPrice,
  });
  state = "Plus";
  u = await db.save(
    "users",
    {
      ...u,
      billing: {
        price: "price_fixture",
        product: "product_fixture",
        paidThrough: Date.now() + 86400000,
        verified: true,
        live: false,
        subscription: "sub_fixture",
        status: "active",
      },
    },
    u.v,
  );
  for (const path of [
    "/",
    "/mi-cuenta",
    "/mi-cuenta/suscripcion",
    "/gramatica/possessive-forms",
    "/simulacros/" + restricted.slug,
  ])
    assert.equal((await visit(path)).status, 200);
  await checkPlusTopic(true);
  const mock = await api("attempts", { mode: "paper", slug: paper.slug, timed: true, minutes: 15 });
  assert.equal(mock.questions.length, paper.count);
  if (exam) {
    assert.equal(mock.questions.length, 21);
    assert.ok(
      mock.questions.every(
        (q) =>
          q.options.length === 4 &&
          !q.group &&
          !q.answer &&
          !q.feedback &&
          q.options.every((o) => !o.reason),
      ),
    );
    assert.ok(Math.abs(mock.deadline - mock.serverTime - 900000) < 2000);
  }
  await checkHeader();
  assert.equal((await visit("/intentos/" + mock.id)).status, 200);
  if (exam) {
    await api("attempts/" + mock.id + "/submit", { v: mock.v });
    const results = await visit("/resultados/" + mock.id);
    assert.ok(results.body.includes(exam.player.below));
    assert.ok(results.body.includes(exam.player.noReserve));
    assert.match(results.body, /0\/20/);
  }
  state = "Cancelación programada";
  u = await db.save("users", { ...u, billing: { ...u.billing, ending: true } }, u.v);
  assert.ok((await visit("/mi-cuenta/suscripcion")).body.includes("Acceso hasta el"));
  await api("auth/logout", {});
  state = "Equipo";
  for (const page of ["/admin", "/admin/login"]) {
    const signIn = await visit(page);
    assert.equal(signIn.status, 200);
    assert.match(signIn.body, /Staff sign-in/);
    assert.equal(signIn.body.match(/<input[^>]+type="password"/g)?.length, 1);
    assert.match(signIn.body, /name="email"/);
  }
  const details = { email: u.email, password, next: "/admin", staff: true };
  assert.equal((await visit("/api/auth/login", details)).status, 403);
  u = await db.save("users", { ...u, role: "admin" }, u.v);
  assert.equal((await visit("/api/auth/login", { ...details, password: "wrong" })).status, 401);
  assert.equal((await api("auth/login", details)).next, "/admin");
  const staffJar = new Map(jar);
  const proof = { confirmed: true, confirmationPassword: password };
  assert.equal((await visit("/api/admin/backup", {})).status, 403);
  assert.equal(
    (await visit("/api/admin/backup", { ...proof, confirmationPassword: "wrong" })).status,
    403,
  );
  assert.equal((await visit("/api/admin/backup")).status, 403);
  assert.equal((await visit("/api/admin/role", { id: {}, role: "editor" })).status, 403);
  jar.clear();
  await api("auth/register", {
    email: "new-student@example.test",
    name: "Test student",
    password,
    confirmPassword: password,
  });
  await api("auth/login", { email: "new-student@example.test", password });
  const studentJar = new Map(jar);
  const [student] = await db.list("users", { email: "new-student@example.test" });
  const switchSession = (cookies) => {
    jar.clear();
    for (const [name, value] of cookies) jar.set(name, value);
  };
  switchSession(staffJar);
  // Exercise the static marketing route even when the fixture has no campaign cards.
  const pauseMarketing = { action: "pause", paused: true, revision: 0 };
  assert.equal((await visit("/api/admin/marketing", pauseMarketing)).status, 403);
  assert.equal((await api("admin/marketing", pauseMarketing)).ok, true);
  if (studio) {
    for (const p of [
      "marketing",
      "paginas/estudio",
      "paginas/vocabulario",
      "paginas/plantillas",
      "paginas/tests",
    ])
      assert.equal((await visit("/admin/" + p)).status, 200);
    const card = snapshot.fields.campaign[0];
    const art = await visit("/api/admin/marketing/" + card.id + "?preview=1");
    assert.equal(art.status, 200);
    assert.equal(art.body.slice(1, 4), "PNG");
    const first = await api("admin/marketing", { action: "approve", id: card.id, version: 0 });
    const changed = await api("admin/marketing", {
      ...card,
      title: "Nuevo título",
      action: "save",
      version: first.v,
    });
    assert.equal(
      (
        await visit("/api/admin/marketing", {
          ...proof,
          action: "posted",
          id: card.id,
          version: changed.v,
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await visit("/api/admin/marketing", {
          ...proof,
          action: "approve",
          id: card.id,
          version: first.v,
        })
      ).status,
      409,
    );
    const reel = snapshot.fields.campaign.find((x) => x.design === "reel");
    const video = await visit("/api/admin/marketing/" + reel.id + "?format=mp4");
    assert.equal(video.status, 200);
    assert.equal(video.body.slice(4, 8), "ftyp");
  }
  const signedIn = await visit("/admin/login");
  assert.ok([200, 307].includes(signedIn.status));
  assert.equal(signedIn.location, "/admin");
  for (const path of [
    "/admin",
    "/admin/blog",
    "/admin/blog/new",
    "/admin/blog/" + article,
    "/admin/temario",
    "/admin/temario/g25",
    "/admin/simulacros/" + paper.id,
    ...(exam ? ["/admin/paginas/examenes-guardia-civil-pdf", "/admin/temario/gc05"] : []),
    "/admin/importar",
    "/admin/certificados",
    "/admin/simulacros",
    "/admin/ajustes",
    "/admin/paginas/portada",
    "/admin/paginas/contacto",
    "/admin/paginas/gramatica",
    "/admin/paginas/cookies",
    "/admin/menus",
    "/admin/formularios",
    "/admin/envios",
    "/admin/alumnos",
    "/admin/paginas",
  ]) {
    const view = await visit(path);
    assert.equal(view.status, 200);
    assert.ok(view.body.includes("Administration"));
    if (path === "/admin/ajustes") {
      assert.match(view.body, /Change password/);
      assert.match(view.body, /Confirm new password/);
      assert.ok(!view.body.includes(u.password));
    }
    if (path === "/admin/paginas/portada") {
      for (const text of [
        "Guests",
        "Signed-in users",
        "Page sections",
        "FAQs",
        "Banner preview",
        "Publish changes",
      ])
        assert.ok(view.body.includes(text), text);
    }
    if (path === "/admin/paginas") {
      assert.match(view.body, /All pages|Contact/);
      assert.match(view.body, /href="\/admin\/paginas\/portada"/);
      assert.doesNotMatch(view.body, /href="\/admin\/portada"/);
    }
    if (path === "/admin/menus") assert.match(view.body, /Menu locations/);
    if (path === "/admin/formularios") {
      assert.match(view.body, /Notification email/);
      assert.match(view.body, /forms@example.test/);
      assert.match(view.body, /Preview success popup/);
    }
    if (path === "/admin/envios") assert.match(view.body, /learner@example.test/);
    if (path === "/admin/alumnos") {
      assert.match(view.body, /Student plan/);
      assert.match(view.body, /name="tier"/);
      assert.match(view.body, /Save access/);
    }
  }
  const detail = await visit("/admin/envios/" + inquiry.id);
  assert.match(detail.body, /QA input/);
  assert.match(detail.body, /Retry notification/);
  await api("admin/submission", { id: inquiry.id, action: "read", version: 2 });
  const grant = await api("admin/tier", { id: student._id, version: student.v, tier: "plus" });
  const found = await api("admin/lookup", { email: "new-student@example.test" });
  assert.equal(found.next, "/admin/alumnos?cuenta=" + student._id);
  const lookup = await visit(found.next);
  assert.match(lookup.body, /Plus · Full access/);
  assert.doesNotMatch(lookup.body, /practice@example.test/);
  switchSession(studentJar);
  state = "Plus manual";
  await checkPlusTopic(true);
  const benefit = await visit("/mi-cuenta/suscripcion");
  assert.match(benefit.body, /Plus de cortesía/);
  assert.doesNotMatch(
    benefit.body,
    /Periodo pagado|Acceso hasta el|\d+,\d{2} €|tierChange|billing\/checkout/,
  );
  assert.match((await visit("/precios")).body, /Ver mi acceso/);
  assert.match((await visit("/practicar")).body, /Solo temas Plus/);
  const extra = { mode: "paper", slug: restricted.slug };
  const timedPlus = studio ? await api("attempts", { ...extra, timed: true, minutes: 15 }) : null;
  const began = await api("attempts", extra);
  assert.ok(began.questions.length);
  switchSession(staffJar);
  const automatic = await api("admin/tier", {
    id: student._id,
    tier: "auto",
    version: grant.version,
  });
  switchSession(studentJar);
  assert.equal((await visit("/api/attempts", extra)).status, 403);
  assert.equal((await visit("/api/attempts/" + began.id)).status, 403);
  if (timedPlus) assert.equal((await visit("/api/attempts/" + timedPlus.id)).status, 403);
  switchSession(staffJar);
  const paidStudent = await db.save(
    "users",
    { ...(await db.get("users", student._id)), billing: u.billing },
    automatic.version,
  );
  const restrict = { id: student._id, tier: "free", version: paidStudent.v };
  assert.equal((await visit("/api/admin/tier", { ...restrict, ...proof })).status, 409);
  const limited = await api("admin/tier", { ...restrict, confirmBilling: true });
  switchSession(studentJar);
  state = "Gratis manual";
  await checkPlusTopic(false);
  const limitedBilling = await visit("/mi-cuenta/suscripcion");
  assert.match(limitedBilling.body, /Acceso gratuito asignado/);
  assert.doesNotMatch(limitedBilling.body, /Reactivar y ver facturas|billing\/portal/);
  switchSession(staffJar);
  await api("admin/tier", { id: student._id, tier: "auto", version: limited.version });
  state = "Equipo";
  const post = {
    _id: "qa-temp",
    title: "Artículo de prueba aislado",
    category: "estudio",
    exam: "general",
    art: "timer",
    body: "## Notas\nEjemplo.",
    excerpt: "Prueba",
    author: "Equipo",
    version: 0,
    action: "schedule",
    date: "2099-07-04T18:01",
  };
  const created = await api("admin/blog", post);
  assert.equal(created.version, 1);
  assert.doesNotMatch((await visit("/blog")).body, /qa-temp/);
  const sitemap = await visit("/sitemap.xml");
  assert.ok(sitemap.body.includes("blog/" + article));
  if (exam) {
    assert.match(sitemap.body, /examenes-guardia-civil-pdf/);
    assert.doesNotMatch(sitemap.body, /aptis|cambridge|certificados/i);
  }
  assert.doesNotMatch(sitemap.body, /qa-temp/);
  async function assertPrivatePost() {
    const hidden = await visit("/blog/qa-temp");
    assert.doesNotMatch(hidden.body, /Artículo de prueba aislado/);
    assert.ok(hidden.status === 404 || hidden.body.includes("NEXT_HTTP_ERROR_FALLBACK;404"));
  }
  await assertPrivatePost();
  await api("admin/blog", { ...post, version: created.version, action: "publish" });
  assert.match((await visit("/blog/qa-temp")).body, /Artículo de prueba aislado/);
  await api("admin/blog", { ...post, version: 2, action: "archive" });
  await assertPrivatePost();
  await db.remove("posts", { _id: "qa-temp" });
  jar.set("politest_admin_lang", "es");
  state = "Equipo ES";
  assert.match((await visit("/admin/alumnos")).body, /Guardar acceso/);
  assert.match((await visit("/admin/formularios")).body, /Correo de notificaciones/);
  const es = await visit("/admin/blog");
  assert.match(es.body, /Nuevo artículo/);
  assert.match(es.body, /Idioma del panel/);
  assert.match((await visit("/admin/temario")).body, /Crear desde plantilla/);
  jar.delete("politest_admin_lang");
  state = "Equipo";
  const pack = await api("admin/export", { id: "g25" });
  pack.topic.title.es = "Ejemplo revisado";
  const raw = JSON.stringify(pack);
  const dry = await api("admin/preview", { raw, mode: "update" });
  const saved = await api("admin/commit", { raw, mode: "update", token: dry.token });
  assert.equal((await db.get("catalogues", "main")).lastImport, saved.id);
  await api("admin/workflow", { action: "undo", id: saved.id, version: 1 });
  const backup = await api("admin/backup");
  assert.equal(backup.revisions.length, snapshot.revisions.length);
  assert.deepEqual(backup.fields, snapshot.fields);
  assert.equal(backup.users, undefined);
  if (studio) {
    assert.equal(backup.campaigns.length, 1);
    assert.equal(backup.campaigns[0].history, undefined);
    assert.equal(backup.campaigns[0].title, "Nuevo título");
  }
  const { version } = await api("admin/site", {
    version: 1,
    changes: {
      guest: { ...backup.fields.guest, heading: "Sample guest banner" },
      member: { ...backup.fields.member, heading: "Sample member banner" },
    },
  });
  assert.equal(version, 2);
  const memberPage = await visit("/?qa-temp=member");
  assert.match(memberPage.body, /Sample member banner/);
  assert.doesNotMatch(memberPage.body, /Sample guest banner/);
  const target = await db.get("users", student._id);
  await db.save("users", { ...target, verifiedAt: Date.now() }, target.v);
  await api("admin/role", { id: student._id, role: "support" });
  switchSession(studentJar);
  assert.equal((await visit("/api/progress")).status, 401);
  switchSession(staffJar);
  const authenticator = testAuthenticator();
  const registerKey = await api("auth/passkey-register", {});
  assert.equal(registerKey.authenticatorSelection.userVerification, "required");
  const registrationResponse = { response: authenticator.registration(registerKey.challenge) };
  await api("auth/passkey-save", registrationResponse);
  assert.equal((await visit("/api/auth/passkey-save", registrationResponse)).status, 403);
  jar.clear();
  const signInKey = await api("auth/passkey-start", {});
  const assertion = { response: authenticator.assertion(signInKey.challenge), next: "/admin" };
  const challengeCookie = jar.get("politest_challenge");
  assert.equal((await api("auth/passkey-login", assertion)).next, "/admin");
  jar.set("politest_challenge", challengeCookie);
  assert.equal((await visit("/api/auth/passkey-login", assertion)).status, 403);
  assert.equal((await visit("/api/admin/site")).status, 200);
  const events = await db.list("securityEvents");
  assert.ok(
    events.some(
      (row) => row.event === "admin.role" && row.outcome === "success" && row.detail === "support",
    ),
  );
  assert.ok(events.some((row) => row.event === "admin.backup" && row.outcome === "success"));
  assert.ok(events.some((row) => row.event === "admin.tier" && row.outcome === "success"));
  assert.ok(!JSON.stringify(events).includes(password));
  await api("auth/logout-all", {});
  switchSession(staffJar);
  assert.equal((await visit("/api/progress")).status, 401);
  jar.clear();
  const guestPage = await visit("/?qa-temp=guest");
  assert.match(guestPage.body, /Sample guest banner/);
  assert.doesNotMatch(guestPage.body, /Sample member banner/);
  if (visual) {
    const { writeReview } = await import("./visual.mjs");
    if (process.env.POLITEST_PUBLIC_REVIEW) {
      // Keep account details, submissions, private corrections and CMS screens out of shared reviews.
      const publicViews = {};
      for (const path of [
        "/",
        "/examenes-guardia-civil-pdf",
        "/examenes-guardia-civil-pdf/2026",
        "/calculadora",
        "/vocabulario",
        "/practicar",
        "/simulacros",
        "/simulacros/" + paper.slug,
        "/gramatica/question-tags",
        "/practicar/question-tags",
        "/diagnostico",
        "/requisitos",
        "/blog",
        "/precios",
      ]) {
        const html = pages["Público · " + path];
        if (html) publicViews[path] = html;
      }
      await writeReview(publicViews, process.env.POLITEST_PUBLIC_REVIEW);
    } else await writeReview(pages);
  }

  assert.equal((await visit("/api/" + path)).status, 404);
  console.log("Compiled student routes OK");
} catch (error) {
  console.error(error.message.slice(0, 250));
  process.exitCode = 1;
} finally {
  await app.close();
}
