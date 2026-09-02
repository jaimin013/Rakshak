/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,

  experimental: {
    // `pg` and `minio` are deliberately not declared dependencies: they exist
    // only in the Docker image that runs the full Postgres + MinIO stack. Marking
    // them external makes webpack emit a runtime require instead of resolving
    // them at build time, so `npm install && next build` succeeds without them
    // and the platform simply runs on its local vault tier.
    serverComponentsExternalPackages: ['pg', 'minio'],
  },

  webpack: (config, { isServer }) => {
    if (isServer) {
      // Leave the optional storage drivers as runtime requires so Node resolves
      // them if present and throws a catchable MODULE_NOT_FOUND if not.
      config.externals = [...(config.externals || []), 'pg', 'minio'];
    }
    return config;
  },

  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
