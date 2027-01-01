import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

// Serves /api in local dev. With POOL_MOCK=1 it plays a simulated tournament instead of the real feed.
const api: Plugin = {
  name: "api",
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      const path = req.url?.split("?")[0];
      if (path !== "/api/stream" && path !== "/api/snapshot") return next();
      if (process.env.POOL_MOCK) {
        const { setSourceFactory } = await server.ssrLoadModule("/src/server/source.ts");
        const { fakeTournament, mockSource } = await server.ssrLoadModule("/src/server/mock.ts");
        const data = (await server.ssrLoadModule("/src/data/2026.json")).default;
        const full = fakeTournament(Object.keys(data.salaries), 11);
        setSourceFactory((s: { year: number }) => s.year === 2026 && path === "/api/snapshot"
          ? { read: async () => full }
          : mockSource(full, Number(process.env.POOL_MOCK_MINUTE ?? 1750), Number(process.env.POOL_MOCK_SPEED ?? 1)));
      }
      const mod = await server.ssrLoadModule(path === "/api/stream" ? "/api/stream.ts" : "/api/snapshot.ts");
      await mod.default(req, res);
    });
  },
};
export default defineConfig({ plugins: [react(), api], build: { target: "es2022" } });
