// Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
// review and testing. See ATTRIBUTIONS.md.
// Node.js server: serves the built React app at /hello_styles/ (run `npm run build` first).
import express from "express";
import { fileURLToPath } from "node:url";
import path from "node:path";

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), "dist");
const app = express();
const hello = (_req, res) => res.json({ message: "Hello World" });
app.get(["/api/hello", "/hello_styles/api/hello"], hello);
app.use("/hello_styles", express.static(dist));
app.get("/", (_req, res) => res.redirect("/hello_styles/"));

const port = process.env.PORT || 3000;
app.listen(port, "0.0.0.0", () => console.log(`Hello World running on http://localhost:${port}/hello_styles/`));
