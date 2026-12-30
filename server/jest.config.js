const { createJsWithTsPreset } = require("ts-jest");

// sanitize-html loads these ESM packages through CommonJS under Jest.
const parserModules =
  "htmlparser2|dom-serializer|domhandler|domutils|domelementtype|entities";

/** @type {import("jest").Config} */
module.exports = {
  ...createJsWithTsPreset({ tsconfig: { isolatedModules: true } }),
  transformIgnorePatterns: [
    `/node_modules/\\.pnpm/(?!(${parserModules})@)`,
    `/node_modules/(?!(\\.pnpm|${parserModules})/)`,
  ],
};
