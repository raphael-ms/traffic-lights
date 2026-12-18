import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: process.env.GITHUB_PAGES ? '/traffic-lights/' : '/',
  // NEXT_PUBLIC_SUPABASE_* are the names Supabase's dashboard snippets use.
  envPrefix: ['VITE_', 'NEXT_PUBLIC_SUPABASE_'],
  build: { chunkSizeWarningLimit: 1000 },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
