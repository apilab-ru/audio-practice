import vue from "eslint-plugin-vue";
import skipFormatting from "@vue/eslint-config-prettier/skip-formatting";
import baseConfig from "../../eslint.config.mjs";

const eslintConfig = [
    { ignores: ["public/spike-model/**"] },
    ...baseConfig,
    ...vue.configs["flat/recommended"],
    {
        files: [
            "**/*.vue"
        ],
        languageOptions: {
            parserOptions: {
                parser: await import("@typescript-eslint/parser")
            }
        }
    },
    {
        files: [
            "**/*.ts",
            "**/*.tsx",
            "**/*.js",
            "**/*.jsx",
            "**/*.vue"
        ],
        rules: {
            "vue/multi-word-component-names": "off"
        }
    },
    { ...skipFormatting, files: ["**/*.vue"] }
];

export default eslintConfig;
