// Vercel Node.js function: GET /api/hello (same response as server.js locally).
export default function handler(_req, res) {
  res.status(200).json({ message: "Hello World" });
}
