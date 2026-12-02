// Node.js server: serves the built React app (run `npm run build` first).
import express from "express";
import { fileURLToPath } from "node:url";
import path from "node:path";

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), "dist");
const app = express();
app.use(express.static(dist));
app.get("/api/hello", (_req, res) => res.json({ message: "Hello World" }));

const port = process.env.PORT || 3000;
app.listen(port, "0.0.0.0", () => console.log(`Hello World running on http://localhost:${port}`));
