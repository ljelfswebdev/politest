import { databaseStatus } from "../src/lib/database-status.js";
import { readFileSync } from "node:fs";
import dotenv from "dotenv";
import mongoose from "mongoose";
import { databaseName } from "../src/lib/db.js";
import { validateBackup } from "../src/lib/admin/backup.js";
import { publishEdition } from "../src/lib/admin/edition.js";

dotenv.config({ path: [".env.local", ".env"], quiet: true });
const [, , path, flag] = process.argv;
let connection;
try {
  if (!path || (flag && flag !== "--apply"))
    throw Error("npm run db:publish -- /ruta/edicion.json [--apply]");
  const data = JSON.parse(readFileSync(path, "utf8"));
  validateBackup(data);
  const dbName = databaseName();
  console.log("Politest ·", dbName, "·", data.revisions.length, "revisiones validadas");
  connection = mongoose.createConnection(process.env.MONGODB_URI, {
    dbName,
    serverSelectionTimeoutMS: 6000,
  });
  await connection.asPromise();
  const result = await publishEdition(connection, data, flag === "--apply");
  console.log(flag === "--apply" ? "Edición publicada" : "Vista previa sin escritura", result);
} catch (error) {
  const reason =
    error.status === 409
      ? "La edición de origen ha cambiado. Revisa el catálogo antes de publicar."
      : (error.code && databaseStatus(error)) ||
        (/mongo|uri|password|hostname/i.test(error.name + error.message)
          ? error.name
          : error.message);
  console.error("No se ha confirmado la publicación ·", reason);
  process.exitCode = 1;
} finally {
  await connection?.close();
}
