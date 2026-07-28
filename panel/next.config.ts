import type { NextConfig } from "next";
import path from "path";
import { config as loadEnv } from "dotenv";

loadEnv({ path: path.join(__dirname, "..", ".env") });

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.join(__dirname, ".."),
  serverExternalPackages: ["@prisma/client", "prisma"],
};

export default nextConfig;
