import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Served under /hello_styles/ (also reachable at lamplight-plum.vercel.app/hello_styles).
export default defineConfig({ base: "/hello_styles/", plugins: [react()] });
