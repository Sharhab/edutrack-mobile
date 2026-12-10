import { defineConfig } from "eslint/config";
import expoConfig from "eslint-config-expo/flat.js";

export default defineConfig([
  expoConfig,
  {
    rules: {
      // Existing screens intentionally load remote data from effects.
      "react-hooks/set-state-in-effect": "off",
      // Existing callbacks use narrower dependencies than the React Compiler infers.
      "react-hooks/preserve-manual-memoization": "off",
    },
  },
]);
