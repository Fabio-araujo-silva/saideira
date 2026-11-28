import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // No Windows o pool de forks às vezes não encerra depois dos testes;
    // threads sai limpo e é mais rápido para funções puras.
    pool: 'threads',
    include: ['src/**/*.test.ts'],
  },
});
