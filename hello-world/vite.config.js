// Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
// review and testing. See ATTRIBUTIONS.md.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Served under /hello_styles/ (also reachable at lamplight-plum.vercel.app/hello_styles).
export default defineConfig({ base: "/hello_styles/", plugins: [react()] });
