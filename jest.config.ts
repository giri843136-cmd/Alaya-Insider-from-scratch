import type { Config } from 'jest';

const config: Config = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/__tests__/**/*.ts', '**/*.test.ts'],
  // The persistent-root resolver treats $HOME as a candidate; keep it in a temp dir.
  setupFiles: ['<rootDir>/testing/jest-home-sandbox.js'],
  moduleNameMapper: {
    // '~/testing/*' is deliberately unmatchable by '^@/(.*)$' (different prefix)
    '^~/testing/(.*)$': '<rootDir>/testing/$1',
    '^@/(.*)
    // Archive server-render guard imports real page components, which
    // transitively import CSS modules — jest has no CSS pipeline and the
    // class names are irrelevant to link-presence assertions.
    '\\.(css|module\\.css)$': '<rootDir>/testing/css-stub.js',
  },
};

export default config;
: '<rootDir>/src/$1',
    '^uuid
    // Archive server-render guard imports real page components, which
    // transitively import CSS modules — jest has no CSS pipeline and the
    // class names are irrelevant to link-presence assertions.
    '\\.(css|module\\.css)$': '<rootDir>/testing/css-stub.js',
  },
};

export default config;
: '<rootDir>/testing/uuid-jest.cjs',
    // Archive server-render guard imports real page components, which
    // transitively import CSS modules — jest has no CSS pipeline and the
    // class names are irrelevant to link-presence assertions.
    '\\.(css|module\\.css)$': '<rootDir>/testing/css-stub.js',
  },
};

export default config;
