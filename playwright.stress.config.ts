import { defineConfig } from '@playwright/test';
import functional from './playwright.config';

export default defineConfig(functional,{
  testIgnore: [],
  testMatch: '**/*.stress.spec.ts',
  timeout: 120000,
  reporter:'list',
  use:{trace:'off',screenshot:'off',video:'off'},
});
