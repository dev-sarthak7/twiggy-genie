import type { NextConfig } from 'next';

const config: NextConfig = {
  // Both options would write an AGENTS.md into the repo on every `next dev`.
  agentRules: false,
  experimental: { agentUpgrade: false },
  turbopack: { root: import.meta.dirname },
  // PGlite loads its WASM binary from disk, which bundling would break.
  serverExternalPackages: ['@electric-sql/pglite', 'pg'],
};

export default config;
