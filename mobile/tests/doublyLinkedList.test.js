const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const typescript = require("typescript");

const sourcePath = join(__dirname, "..", "src", "utils", "DoublyLinkedList.ts");
const source = readFileSync(sourcePath, "utf8");
const compiled = typescript.transpileModule(source, {
  compilerOptions: {
    module: typescript.ModuleKind.CommonJS,
    target: typescript.ScriptTarget.ES2020,
  },
}).outputText;
const listModule = { exports: {} };
new Function("exports", "require", "module", compiled)(
  listModule.exports,
  require,
  listModule
);
const { DoublyLinkedList } = listModule.exports;

test("converts a playlist stack to a top-first doubly linked list", () => {
  const list = DoublyLinkedList.fromStack(["bottom", "middle", "top"]);

  assert.equal(list.head.value, "top");
  assert.equal(list.head.next.value, "middle");
  assert.equal(list.tail.value, "bottom");
  assert.equal(list.tail.previous.value, "middle");
  assert.equal(list.length, 3);
});

test("nodes link in both directions and expose following tracks", () => {
  const list = DoublyLinkedList.from(["one", "two", "three"]);
  const current = list.find((value) => value === "two");

  assert.equal(current.previous.value, "one");
  assert.equal(current.next.value, "three");
  assert.deepEqual(
    list.getNextNodes(current, 2).map((node) => node.value),
    ["three"]
  );
});

test("shuffles a copy into fresh linked-list nodes without changing the source", () => {
  const songs = ["one", "two", "three"];
  const originalList = DoublyLinkedList.from(songs);
  const originalHead = originalList.head;
  const list = DoublyLinkedList.shuffled(songs, () => 0.999);

  assert.deepEqual(songs, ["one", "two", "three"]);
  assert.deepEqual(
    [list.head.value, list.head.next.value, list.tail.value],
    ["two", "three", "one"]
  );
  assert.notEqual(list.head, originalHead);
});

test("guarantees an observable reorder when shuffle randomness returns the original order", () => {
  const songs = ["one", "two", "three"];
  const shuffled = DoublyLinkedList.shuffledValues(songs, () => 0.999);

  assert.notDeepEqual(shuffled, songs);
  assert.deepEqual([...shuffled].sort(), [...songs].sort());
});
