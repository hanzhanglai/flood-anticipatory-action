import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Next.js 16's `next dev` otherwise appends an "nextjs-agent-rules" block to
  // the project's CLAUDE.md on every startup. This project's CLAUDE.md is the
  // hand-written settled design and must stay untouched, so we turn that
  // auto-generation off.
  agentRules: false,
};

export default nextConfig;
