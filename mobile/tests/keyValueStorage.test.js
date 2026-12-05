const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const typescript = require("typescript");

const sourcePath = join(__dirname, "..", "src", "services", "keyValueStorage.ts");
const compiled = typescript.transpileModule(readFileSync(sourcePath, "utf8"), {
  compilerOptions: {
    module: typescript.ModuleKind.CommonJS,
    target: typescript.ScriptTarget.ES2020,
    esModuleInterop: true,
  },
}).outputText;

test("uses browser localStorage for web without calling native SecureStore", async () => {
  const values = new Map();
  const previousWindow = global.window;
  global.window = {
    localStorage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: (key) => values.delete(key),
    },
  };
  const secureStore = {
    getItemAsync: () => assert.fail("Web must not call native SecureStore"),
    setItemAsync: () => assert.fail("Web must not call native SecureStore"),
    deleteItemAsync: () => assert.fail("Web must not call native SecureStore"),
  };
  const testModule = { exports: {} };

  try {
    new Function("exports", "require", "module", compiled)(
      testModule.exports,
      (moduleName) => {
        if (moduleName === "react-native") return { Platform: { OS: "web" } };
        if (moduleName === "expo-secure-store") return secureStore;
        return require(moduleName);
      },
      testModule
    );

    const { keyValueStorage } = testModule.exports;
    await keyValueStorage.setItem("token", "abc");
    assert.equal(await keyValueStorage.getItem("token"), "abc");
    await keyValueStorage.removeItem("token");
    assert.equal(await keyValueStorage.getItem("token"), null);
  } finally {
    if (previousWindow === undefined) delete global.window;
    else global.window = previousWindow;
  }
});
