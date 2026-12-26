const { describe, beforeEach, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

describe("language-regex", () => {
  let editor;

  const fixture = (name) =>
    fs.readFileSync(path.join(__dirname, "../../spec/fixtures", name), "utf8").trimEnd();

  const setUp = async (scopeName, text) => {
    const grammar = lumine.grammars.grammarForScopeName(scopeName);
    editor = await lumine.workspace.open();
    editor.setGrammar(grammar);
    editor.setText(text);
    const languageMode = editor.getBuffer().getLanguageMode();
    await languageMode.ready;
    await languageMode.atTransactionEnd();
  };

  const scopesAt = (needle, offset = 0) => {
    const index = editor.getText().indexOf(needle);
    assert.notEqual(index, -1);
    const point = editor.getBuffer().positionForCharacterIndex(index + offset);
    return editor.scopeDescriptorForBufferPosition(point).getScopesArray();
  };

  beforeEach(async () => {
    await lumine.packages.activatePackage("language-regex");
  });

  it("registers exact pattern and replacement injection names", () => {
    const regex = lumine.grammars.grammarForScopeName("source.regexp");
    const replacement = lumine.grammars.grammarForScopeName("source.regexp.replacement");

    assert.equal(regex.constructor.name, "TreeSitterGrammar");
    assert.deepEqual(regex.injectionNames, ["regex", "regexp"]);
    assert.equal(replacement.constructor.name, "TreeSitterGrammar");
    assert.deepEqual(replacement.injectionNames, ["regex-replacement", "regexp-replacement"]);
    for (const alias of replacement.injectionNames) {
      assert.equal(lumine.grammars.treeSitterGrammarForLanguageString(alias), replacement);
    }
  });

  it("parses and highlights a regular expression", async () => {
    await setUp("source.regexp", fixture("sample.regex"));
    const root = editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => node.parent == null);

    assert.equal(root.hasError, false);
    assert.equal(root.descendantsOfType("named_capturing_group").length, 1);
    assert.ok(scopesAt("^").includes("keyword.control.anchor.regexp"));
    assert.ok(scopesAt("name").includes("variable.other.group-name.regexp"));
    assert.ok(scopesAt("+").includes("keyword.operator.quantifier.regexp"));
    assert.ok(scopesAt("\\k<name>").includes("constant.character.escape.backreference.regexp"));
  });

  it("parses and highlights replacement references without treating literals as references", async () => {
    await setUp("source.regexp.replacement", fixture("sample.regex-replacement"));
    const root = editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => node.parent == null);

    assert.equal(root.hasError, false);
    assert.deepEqual(
      root.descendantsOfType("capture_reference").map((node) => node.text),
      ["$1", "$01", "$99", "$10"],
    );
    assert.ok(scopesAt("$1").includes("variable.regexp.replacement"));
    assert.ok(scopesAt("$&").includes("variable.regexp.replacement"));
    assert.ok(scopesAt("$$").includes("constant.character.escape.dollar.regexp.replacement"));
    assert.ok(scopesAt("\\n").includes("constant.character.escape.backslash.regexp.replacement"));
    assert.ok(!scopesAt("\\$").includes("constant.character.escape.backslash.regexp.replacement"));
    assert.ok(!scopesAt("$0").includes("variable.regexp.replacement"));
  });

  it("highlights named replacement references and reparses incomplete names", async () => {
    await setUp("source.regexp.replacement", "$<name> $<zażółć> $<unfinished");
    assert.ok(scopesAt("$<name>").includes("variable.regexp.replacement"));
    assert.ok(scopesAt("$<zażółć>").includes("variable.regexp.replacement"));
    assert.ok(!scopesAt("$<unfinished").includes("variable.regexp.replacement"));
    editor.setCursorBufferPosition(editor.getBuffer().getEndPosition());
    editor.insertText(">");
    const languageMode = editor.getBuffer().getLanguageMode();
    await languageMode.atTransactionEnd();
    const root = editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => node.parent == null);
    assert.equal(root.hasError, false);
    assert.deepEqual(
      root.descendantsOfType("capture_reference").map((node) => node.text),
      ["$<name>", "$<zażółć>", "$<unfinished>"],
    );
  });
});
