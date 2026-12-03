# Hello World (React + Node.js)

One-screen React app that shows "Hello World", served by a Node.js (Express) server.

## Run

```bash
npm install
npm run build   # build the React app into dist/
npm start       # Node.js server on http://localhost:3000/hello_styles/
```

- Computer: open http://localhost:3000/hello_styles/
- Phone (same Wi-Fi as the computer): open http://<computer-LAN-IP>:3000/hello_styles/
  (macOS: `ipconfig getifaddr en0`)

## Deploy (Vercel)

Vercel project `lamplight-hello-world`: Root Directory `hello-world`, settings in
`vercel.json`, production branch `feature/multiplayer-pwa`. Live at
https://lamplight-plum.vercel.app/hello_styles (Lamplight's vercel.json proxies
`/hello_styles` here; Lamplight's service worker skips that path). The React app is served statically and
`api/hello.js` runs as a Node.js function at `/api/hello`.

During development, `npm run dev` starts the Vite dev server with hot reload
(it also prints a Network URL for the phone).

## Hello Styles

The opening screen links to **Hello Styles** (`/#/styles`), the Lamplight design
system on one screen: color palette, typography, pixel-art icons, library
illustrations and representative components.

- `src/index.css` — palette as CSS variables, `@font-face` rules, component styles
- `src/pixel.tsx` — pixel-art icons (desk lamp, field-guide book, pocket-watch clock, …)
- `src/art.ts` — canvas-drawn library scenes (entrance, reception, study room)
- `src/StyleGuide.tsx` — the style-guide screen
- Fonts: Pixelify Sans and VT323 (SIL Open Font License, see `public/fonts/*-OFL.txt`)
  plus Lamplight Digits, a custom 5×7 digit set derived from Pixelify Sans.
