/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The Dockerfile's runner stage serves .next/standalone.
  output: 'standalone',
  // Document bytes stream through route handlers (invariant 3), and the AWS SDK
  // and pg drivers must stay on the Node runtime, never bundled for edge.
  serverExternalPackages: ['pg', 'pg-boss', '@aws-sdk/client-s3', 'bcryptjs'],
  outputFileTracingExcludes: { '*': ['./legacy/**/*'] },
  eslint: { dirs: ['app', 'lib', 'db', 'worker', 'scripts'] },
};

export default nextConfig;
