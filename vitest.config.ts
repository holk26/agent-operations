import {defineConfig} from "vitest/config";
export default defineConfig({test:{projects:[{test:{name:"unit",include:["**/*.unit.test.ts"],exclude:["**/node_modules/**"]}}, {test:{name:"integration",include:["**/*.integration.test.ts"],exclude:["**/node_modules/**"]}}]}});
