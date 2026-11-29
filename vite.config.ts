import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

function redirectRetiredLogoPng(req: { url?: string }, res: { statusCode: number; setHeader: (k: string, v: string) => void; end: () => void }, next: () => void) {
  const pathname = (req.url || "").split("?")[0];
  if (pathname === "/logo.png") {
    res.statusCode = 301;
    res.setHeader("Location", "/logo-flame.jpeg");
    res.end();
    return;
  }
  next();
}

export default defineConfig(({ isSsrBuild }) => ({
  plugins: [
    react(),
    {
      name: "redirect-retired-logo-png",
      configureServer(server) {
        server.middlewares.use(redirectRetiredLogoPng);
      },
      configurePreviewServer(server) {
        server.middlewares.use(redirectRetiredLogoPng);
      },
    },
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./client/src"),
      "@shared": path.resolve(__dirname, "./shared"),
      ...(isSsrBuild && {
        "react-helmet-async": path.resolve(__dirname, "client/src/lib/helmet-ssr.ts"),
      }),
    },
  },
  root: path.resolve(__dirname, "client"),
  publicDir: path.resolve(__dirname, "client", "public"),
  build: isSsrBuild
    ? {
        outDir: path.resolve(__dirname, "dist/server"),
        emptyOutDir: true,
        rollupOptions: {
          input: path.resolve(__dirname, "client/src/entry-server.tsx"),
          output: { format: "esm", entryFileNames: "entry-server.js" },
        },
      }
    : {
        outDir: path.resolve(__dirname, "dist"),
        emptyOutDir: true,
        rollupOptions: {
          output: {
            chunkSizeWarningLimit: 1000,
          },
        },
      },
}));
