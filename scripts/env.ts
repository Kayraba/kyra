// Load .env / .env.local the same way Next.js does, for command-line scripts.
import { loadEnvConfig } from "@next/env";
loadEnvConfig(process.cwd());
