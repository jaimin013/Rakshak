import type { Config } from 'drizzle-kit';

export default {
  schema: './db/schema.ts',
  out: './db/migrations',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? 'postgresql://sakshya:sakshya@localhost:5432/sakshya',
  },
  verbose: true,
  strict: true,
} satisfies Config;
