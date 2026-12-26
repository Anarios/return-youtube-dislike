import { readFileSync } from "fs";
import { join } from "path";

// Load the ESM compiler through Node while the fixture runs in Jest's CommonJS environment.
const { transformSync } = process.getBuiltinModule("node:module").createRequire(__filename)("@babel/core");
const source = readFileSync(join(__dirname, "../ryd.content-script.js"), "utf8");
const executable = transformSync(source, {
  babelrc: false,
  configFile: false,
  plugins: [
    ({ types }) => ({
      visitor: {
        ImportDeclaration(path) {
          const bindings = path.node.specifiers.map(({ imported, local }) =>
            types.objectProperty(imported, local, false, imported.name === local.name),
          );
          path.replaceWith(
            types.variableDeclaration("const", [
              types.variableDeclarator(
                types.objectPattern(bindings),
                types.memberExpression(types.identifier("dependencies"), path.node.source, true),
              ),
            ]),
          );
        },
      },
    }),
  ],
}).code;
const runContentScript = new Function(
  "dependencies",
  "window",
  "document",
  "setInterval",
  "clearInterval",
  "setTimeout",
  "clearTimeout",
  "__RYD_LIVE_TEST_BUILD__",
  `return (async () => { ${executable} })();`,
);

export { runContentScript };
