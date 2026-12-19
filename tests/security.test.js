import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { NextRequest } from "next/server.js";
import bcrypt from "bcryptjs";
import { proxy } from "../src/proxy.js";
import { store } from "../src/lib/db.js";
import { testStore } from "./adapter.js";
import { hashPassword, matchesPassword, screenPassword } from "../src/lib/passwords.js";
import {
  activeSessions,
  newSession,
  revokeSession,
  sessionValid,
  staffIdle,
} from "../src/lib/sessions.js";
import { adminOperation, isStaff, confirmStaff } from "../src/lib/admin/security.js";
import {
  readLimitedJson,
  readLimitedText,
  assertTrustedMutation,
} from "../src/lib/request-security.js";
import { rateLimit } from "../src/lib/rate-limit.js";
import { requiresConfirmation } from "../src/lib/security-policy.js";
import { audit } from "../src/lib/security-events.js";

const secret = () => randomBytes(32).toString("hex");
const user = { active: true, verifiedAt: 1, role: "admin", _id: "staff", version: 1 };
test.beforeEach(() => {
  globalThis.__politestTestAdapter = testStore({ empty: true });
});

test("strong passphrases keep distinct suffixes after 72 bytes and old bcrypt credentials still work", async () => {
  const prefix = "árbol ".repeat(18);
  const password = prefix + "de la sierra";
  const hash = await hashPassword(password);
  assert.ok(await matchesPassword(password, hash));
  assert.ok(!(await matchesPassword(prefix + "del bosque", hash)));
  const legacy = await bcrypt.hash("a".repeat(72), 4);
  assert.ok(await matchesPassword("a".repeat(72), legacy));
  assert.ok(!(await matchesPassword("a".repeat(73), legacy)));
  assert.ok(!(await matchesPassword("unknown", undefined)));
  for (const weak of [
    "contraseña123456",
    "12345678901234567890",
    "a".repeat(18),
    "x".repeat(257),
    "🙂".repeat(9),
  ])
    await assert.rejects(hashPassword(weak), { status: 400 });
});

test("padded breach lookup sends only a five-character prefix and fails closed", async (t) => {
  const original = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  t.after(() => {
    if (original) process.env.NODE_ENV = original;
    else delete process.env.NODE_ENV;
  });
  const password = secret();
  const digest = createHash("sha1").update(password).digest("hex").toUpperCase();
  const lookup = (count) => async (url, options) => {
    assert.equal(url, "https://api.pwnedpasswords.com/range/" + digest.slice(0, 5));
    assert.equal(options.headers["Add-Padding"], "true");
    return new Response(digest.slice(5) + ":" + count);
  };
  await assert.rejects(screenPassword(password, lookup(2)), { status: 400 });
  await screenPassword(password, lookup(0));
  await assert.rejects(
    screenPassword(password, async () => new Response("unavailable")),
    { status: 503 },
  );
});

test("staff sessions expire on inactivity, revocation stays scoped, and session secrets never leave the server", async () => {
  const id = secret();
  await newSession(id, user, "Firefox/123 Windows");
  const row = await store().get("sessions", id);
  assert.ok(sessionValid(row, user, row.created + staffIdle - 1));
  assert.ok(!sessionValid(row, user, row.created + staffIdle));
  assert.ok(!sessionValid(row, { ...user, version: 2 }));
  assert.ok(!sessionValid(row, { ...user, verifiedAt: null }));
  assert.ok(!sessionValid(row, { ...user, active: false }));
  assert.ok(!sessionValid(row, { ...user, role: "student" }, Number(row.expireAt)));
  const list = await activeSessions(user, id);
  assert.equal(list[0].current, true);
  assert.ok(!JSON.stringify(list).includes(id));
  await revokeSession({ _id: "someone-else" }, row.handle);
  assert.ok(await store().get("sessions", id));
  await revokeSession(user, row.handle);
  assert.equal(await store().get("sessions", id), null);
});

test("only confirmed staff operations run and audit entries omit passwords and private payloads", async () => {
  const password = secret();
  const actor = { ...user, password: await bcrypt.hash(password, 4) };
  const request = new Request("https://example.test/api/admin/tier", { method: "POST" });
  const input = {
    user: actor,
    request,
    params: { action: "tier" },
    body: { id: "recipient", tier: "plus" },
  };
  assert.ok(!isStaff({ ...actor, role: "student" }));
  await assert.rejects(
    adminOperation(input, () => assert.fail()),
    { status: 403 },
  );
  for (let i = 0; i < 9; i++) {
    const body = { ...input.body, confirmed: true, confirmationPassword: password };
    await adminOperation({ ...input, body }, ({ body }) =>
      assert.equal(body.confirmationPassword, undefined),
    );
  }
  const events = await store().list("securityEvents");
  assert.ok(!JSON.stringify(events).includes(password));
  assert.equal(events.filter((e) => e.outcome === "success").length, 9);
  assert.equal(events.filter((e) => e.outcome === "failure").length, 1);
  for (let i = 0; i < 6; i++)
    await assert.rejects(confirmStaff(actor, { confirmed: true, confirmationPassword: "wrong" }), {
      status: 403,
    });
  await assert.rejects(confirmStaff(actor, { confirmed: true, confirmationPassword: password }), {
    status: 429,
  });
  for (const path of ["role", "tier", "backup", "export", "commit", "site", "workflow", "blog"])
    assert.ok(requiresConfirmation("admin/" + path, "publish"));
  await audit("login", actor, "failure", "private@example.test");
  assert.ok(!JSON.stringify(await store().list("securityEvents")).includes("private@example.test"));
});

test("new nonces reach the renderer, admin rewrites and clients, including private maintenance responses", async (t) => {
  const original = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  t.after(() => {
    delete process.env.POLITEST_MAINTENANCE;
    if (original) process.env.NODE_ENV = original;
    else delete process.env.NODE_ENV;
  });
  const page = (path) =>
    proxy(new NextRequest("https://example.test" + path, { headers: { "x-nonce": "spoofed" } }));
  const nonces = new Set();
  for (const path of ["/", "/", "/admin", "/mi-cuenta/perfil"]) {
    const response = await page(path);
    const policy = response.headers.get("content-security-policy");
    const nonce = response.headers.get("x-middleware-request-x-nonce");
    assert.ok(nonce && nonce !== "spoofed" && policy.includes("'nonce-" + nonce + "'"));
    assert.equal(policy, response.headers.get("x-middleware-request-content-security-policy"));
    assert.doesNotMatch(policy, /script-src [^;]*unsafe-/);
    assert.match(response.headers.get("cache-control"), /no-store/);
    nonces.add(nonce);
  }
  assert.equal(nonces.size, 4);
  assert.equal((await page("/cms-internal")).status, 307);
  process.env.POLITEST_MAINTENANCE = "1";
  assert.equal((await page("/api/progress")).status, 503);
  assert.equal((await page("/api/stripe/webhook")).status, 200);
});

test("request parsing rejects invalid media types, excessive nesting and operator keys", async () => {
  const make = (body, type = "application/json") =>
    new Request("https://example.test/api", {
      method: "POST",
      headers: { "content-type": type },
      body,
    });
  await assert.rejects(readLimitedJson(make("{}", "application/jsonx")), { status: 415 });
  for (const body of [
    '{"deep":{"$bad":1}}',
    '{"__proto__":1}',
    '{"a":' + "[".repeat(55) + "]".repeat(55) + "}",
  ])
    await assert.rejects(readLimitedJson(make(body)), { status: 400 });
  await assert.rejects(readLimitedText(make("óóó"), 5), { status: 413 });
  assert.throws(
    () =>
      assertTrustedMutation(
        new Request("https://example.test", {
          headers: {
            origin: "https://other.test",
            host: "example.test",
            "x-forwarded-host": "other.test",
          },
        }),
      ),
    { status: 403 },
  );
  const key = randomUUID();
  const limit = () => rateLimit({ key, limit: 1, windowMs: 10000 });
  const first = await limit();
  assert.ok(first.allowed);
  await first.release();
  assert.ok((await limit()).allowed);
  assert.ok(!(await limit()).allowed);
});

test("launch checks flag broad MongoDB privileges and unverified transport", async () => {
  const { checkApplicationAccess } = await import("../src/lib/database-status.js");
  const connection = (roles, options = { tls: true }) => ({
    getClient: () => ({ options }),
    db: {
      databaseName: "politest",
      command: async () => ({ authInfo: { authenticatedUserRoles: roles } }),
    },
  });
  const roles = [{ role: "readWrite", db: "politest" }];
  assert.deepEqual(await checkApplicationAccess(connection(roles)), []);
  assert.equal(
    (await checkApplicationAccess(connection([...roles, { role: "atlasAdmin", db: "admin" }])))
      .length,
    1,
  );
  assert.equal(
    (
      await checkApplicationAccess(
        connection(roles, { tls: true, tlsAllowInvalidCertificates: true }),
      )
    ).length,
    1,
  );
  assert.equal((await checkApplicationAccess(connection([], { tls: false }))).length, 2);
});
