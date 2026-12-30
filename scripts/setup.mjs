import { deployment } from "../src/lib/deployment.js";
import { siteOrigin, hasLaunchDomain } from "../src/lib/site-origin.js";
import { restoreContent, validateBackup } from "../src/lib/admin/backup.js";
import { readFileSync } from "node:fs";
import { cloudReady } from "../src/lib/admin/media.js";
import { mailProvider } from "../src/lib/mail.js";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { databaseName, dbConnect, store } from "../src/lib/db.js";
import { requiresSiteAccess } from "../src/lib/preview-access.js";
import { createUser } from "../src/lib/auth.js";
import { checkApplicationAccess, databaseStatus } from "../src/lib/database-status.js";
import { getAdminPath } from "../src/lib/admin-path.js";
import { stripeMode } from "../src/lib/billing/config.js";
import { cents, plusTerms } from "../src/lib/billing/periods.js";

dotenv.config({ path: [".env.local", ".env"], quiet: true });
const operation = process.argv[2],
  e = process.env;
async function run() {
  console.log("Politest · " + databaseName());
  getAdminPath();
  console.log(
    "Configuración local · Correo · " +
      (mailProvider() || "sin configurar") +
      " · Cloudinary · " +
      (cloudReady() ? "configurado" : "sin configurar"),
  );
  if (operation === "launch") {
    const blockers = [];
    const stripe = stripeMode(e);
    console.log("Stripe ·", stripe || "sin configurar");
    if (stripe !== "live" || e.POLITEST_LIVE === "no") {
      blockers.push("Suscripciones de pago · revisa las claves y las tres tarifas de producción");
    }
    if (!mailProvider()) blockers.push("Correo");
    if (!cloudReady()) blockers.push("Cloudinary");
    if (!(e.SUPPORT_EMAIL || e.CONTACT_RECIPIENT_EMAIL)) blockers.push("Soporte");
    try {
      console.log("Dirección del entorno ·", siteOrigin(e));
      if (!hasLaunchDomain(e))
        blockers.push(
          "Dominio HTTPS de producción · la dirección de desarrollo es válida solo para las pruebas locales",
        );
    } catch {
      blockers.push("Dominio HTTPS de producción · revisa NEXT_PUBLIC_SITE_URL");
    }
    if (!e.AUTH_SECRET || e.AUTH_SECRET.length < 32) blockers.push("Secreto de sesión");
    if (!e.CRON_SECRET || e.CRON_SECRET.length < 32 || e.CRON_SECRET === e.AUTH_SECRET)
      blockers.push("Secreto independiente de tareas programadas");
    if (e.POLITEST_MAINTENANCE === "1") blockers.push("Modo de mantenimiento");
    if (e.SEED_ADMIN_PASSWORD || Object.keys(e).some((key) => key.startsWith("TEST_") && e[key]))
      blockers.push("Elimina las credenciales de prueba y de creación inicial");
    if (requiresSiteAccess(e)) blockers.push("Vista previa protegida");
    if (e.POLITEST_DISABLE_EXTERNAL === "1" || e.POLITEST_DEMO === "1")
      blockers.push("Modo de prueba");
    const c = await mongoose
      .createConnection(e.MONGODB_URI, { dbName: databaseName(), serverSelectionTimeoutMS: 6000 })
      .asPromise();
    try {
      blockers.push(...(await checkApplicationAccess(c)));
      const collection = (name) => c.db.collection(name);
      const testEmails = Object.entries(e)
        .filter(([name, value]) => /^TEST_.*_EMAIL$/.test(name) && value)
        .map(([, value]) => value.trim().toLowerCase());
      const [site, doc, posts, media, admin, testAccounts, marketing] = await Promise.all([
        collection("site").findOne({ _id: "main" }),
        collection("catalogues").findOne({ _id: "main" }),
        collection("posts")
          .find({ state: "release", releaseAt: { $lte: Date.now() } }, { projection: { _id: 1 } })
          .toArray(),
        collection("media")
          .find({}, { projection: { _id: 1, url: 1 } })
          .toArray(),
        collection("users").findOne(
          { role: "admin", active: true, verifiedAt: { $ne: null } },
          { projection: { _id: 1 } },
        ),
        testEmails.length
          ? collection("users").countDocuments({ active: true, email: { $in: testEmails } })
          : 0,
        collection("settings").findOne(
          { _id: "marketing-production" },
          { projection: { enabled: 1, paused: 1 } },
        ),
      ]);
      if (!admin) blockers.push("Falta una cuenta de administración activa y verificada");
      if (testAccounts)
        blockers.push("Cuentas de prueba configuradas aún activas · " + testAccounts);
      console.log(
        "Marketing · panel de producción ·",
        marketing?.enabled ? "activado" : "desactivado",
        marketing?.paused ? "· en pausa" : "",
      );
      if (!site || !doc) blockers.push("Catálogo incompleto");
      else {
        const ids = [
          ...new Set(
            Object.values(doc.items)
              .flatMap((i) => [i.draft?.hash, i.live?.hash])
              .filter(Boolean),
          ),
        ];
        const revisions = await collection("revisions")
          .find({ _id: { $in: ids } }, { projection: { _id: 1, key: 1, pack: 1 } })
          .toArray();
        const items = validateBackup({
          format: "politest-1",
          fields: site.fields,
          diagnostic: site.diagnostic,
          posts,
          media,
          revisions,
          items: doc.items,
        });
        const live = Object.values(items)
          .map((i) => i.live)
          .filter(Boolean);
        const count = (k) => live.filter((i) => i.kind === k).length;
        const fields = site.fields;
        const cards = fields.vocabulary?.reduce((n, t) => n + t.cards.length, 0) || 0;
        console.log(
          "Catálogo verificado ·",
          count("lesson"),
          "temas ·",
          count("paper"),
          "simulacros ·",
          cards,
          "tarjetas ·",
          posts.length,
          "artículos",
        );
        if (
          !fields.studio ||
          count("lesson") < 80 ||
          count("paper") < 50 ||
          cards < 600 ||
          posts.length < 15
        )
          blockers.push("Edición de lanzamiento");
        if (
          /no se realizan cobros|no solicitamos datos de pago|avise(?:mos)? cuando esté disponible/i.test(
            JSON.stringify([fields.condiciones, fields.faq]),
          )
        )
          blockers.push("Actualiza las condiciones y preguntas frecuentes antes de vender Plus");
        for (const term of plusTerms) {
          if (cents(fields.pricing?.[term.period + "Price"]) !== term.amount) {
            blockers.push(
              "Precio de Plus · " + (term.months === 1 ? "1 mes" : term.months + " meses"),
            );
          }
        }
        for (const f of fields.forms.items) {
          if (!(
            site.formRecipients?.[f.id] ||
            e.FORM_NOTIFICATION_EMAIL ||
            e.CONTACT_RECIPIENT_EMAIL
          ))
            blockers.push("Destinatario · " + f.id);
        }
        console.log(
          "Plantillas enlazadas ·",
          fields.exam?.sessions.filter((x) => x.keyPdf).length || 0,
          "de",
          fields.exam?.sessions.length || 0,
        );
      }
    } finally {
      await c.close();
    }
    console.log(
      "Comprobación de solo lectura. Verifica en producción la entrega de correo, la subida de medios, el aviso legal y el contenido editorial.",
    );
    if (blockers.length) {
      console.error("Pendiente · " + blockers.join(" · "));
      process.exitCode = 1;
    }
    return;
  }
  if (!["restore", "admin", "check"].includes(operation)) throw Error("Comando inválido.");
  if (
    operation !== "check" &&
    (e.NODE_ENV === "production" || e.POLITEST_LIVE === "yes" || deployment(e) === "production")
  )
    throw Error("Usa un entorno de preparación para el arranque inicial.");
  if (operation === "check") {
    const c = await mongoose
      .createConnection(e.MONGODB_URI, { dbName: databaseName(), serverSelectionTimeoutMS: 6000 })
      .asPromise();
    try {
      await c.db.command({ ping: 1 });
      console.log("Conexión verificada. No se han escrito datos.");
      const doc = await c.db.collection("catalogues").findOne({ _id: "main" });
      const count = await c.db.collection("revisions").countDocuments();
      console.log(
        "Catálogo en MongoDB · " +
          Object.keys(doc?.items || {}).length +
          " registros · " +
          count +
          " revisiones",
      );
      if (!doc || !count)
        console.log(
          "No hay catálogo completo. Restaura una copia de contenido desde el panel de origen.",
        );
    } finally {
      await c.close();
    }
    return;
  }
  await dbConnect();
  if (operation === "restore") {
    const path = process.argv[3];
    if (!path) throw Error("npm run db:restore -- /ruta/Politest-Catalogue.json");
    console.log(
      await restoreContent(JSON.parse(readFileSync(path, "utf8"))),
      "registros restaurados",
    );
  }
  if (operation === "admin") {
    if (!e.SEED_ADMIN_NAME || !e.SEED_ADMIN_EMAIL || !e.SEED_ADMIN_PASSWORD)
      throw Error("Configura SEED_ADMIN_NAME, SEED_ADMIN_EMAIL y SEED_ADMIN_PASSWORD.");
    if ((await store().list("users", { role: "admin" }, "created", 1)).length)
      throw Error("Ya existe un administrador.");
    await createUser(
      { name: e.SEED_ADMIN_NAME, email: e.SEED_ADMIN_EMAIL, password: e.SEED_ADMIN_PASSWORD },
      true,
    );
    console.log("Administración lista. Elimina las variables SEED_ADMIN_ del entorno.");
  }
}
try {
  await run();
} catch (err) {
  const dbIssue = err.code || /mongo|uri|password|hostname/i.test(err.name + " " + err.message);
  console.error(dbIssue ? databaseStatus(err) : err.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
