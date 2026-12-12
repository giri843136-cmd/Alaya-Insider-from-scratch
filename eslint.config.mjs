import nextConfig from "eslint-config-next";

const eslintConfig = [
  // Local screenshot/browser scratch (Chromium profile dumps) is not source
  // and must not be linted.
  { ignores: ['.tmp/**'] },
  ...nextConfig,
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "@next/next/no-img-element": "off",
    },
  },
];

export default eslintConfig;
