import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const dependencyDirectory = process.argv[2];
if (!dependencyDirectory) throw new Error("Provide the directory containing the local guest database dependencies.");
const require = createRequire(resolve(dependencyDirectory, "package.json"));
const load = (name) => import(pathToFileURL(require.resolve(name)).href);
const { PGlite } = await load("@electric-sql/pglite");
const { vector } = await load("@electric-sql/pglite-pgvector");
const { PGLiteSocketServer } = await load("@electric-sql/pglite-socket");

const db = await PGlite.create({ extensions: { vector } });
await db.exec(await readFile(new URL("./base_schema.sql", import.meta.url), "utf8"));
const server = new PGLiteSocketServer({ db, host: "127.0.0.1", port: 55442, maxConnections: 8 });
await server.start();
console.log("Temporary guest database is listening at 127.0.0.1:55442.");
