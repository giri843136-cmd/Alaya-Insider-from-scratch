import type { Config } from 'jest';

const config: Config = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/__tests__/**/*.ts', '**/*.test.ts'],
  setupFiles: ['<rootDir>/testing/jest-home-sandbox.js'],
  moduleNameMapper: {
    '^~/testing/(.*)$': '<rootDir>/testing/$1',
    '^@/(.*)$': '<rootDir>/src/$1',
    '^uuid$': '<rootDir>/testing/uuid-jest.cjs',
    '\\.(css|module\\.css)$': '<rootDir>/testing/css-stub.js',
  },
};

export default config;
