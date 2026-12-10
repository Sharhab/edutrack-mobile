import { defineConfig } from "eslint/config";
import expoConfig from "eslint-config-expo/flat.js";

export default defineConfig([
  expoConfig,
  {
    rules: {
      // Existing screens intentionally load remote data from effects.
      // Keep this pattern while retaining the rest of the Expo lint rules.
      "react-hooks/set-state-in-effect": "off",
    },
  },
]);
