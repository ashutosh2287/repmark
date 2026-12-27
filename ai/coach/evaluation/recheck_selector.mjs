// Compare the fixed selector against the original saved diagnostic for the same benchmark.
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { selectCoachSource } from "../../../src/lib/starter-inference.ts";

const [folder, bundle] = process.argv.slice(2);
const read = file => JSON.parse(fs.readFileSync(file, "utf8"));
const coach = read(bundle).coach;
const before = new Map(read(path.join(folder, "selector_diagnostic.json")).map(row => [row.case_id,row]));
const cases = read(path.join(folder,"coach/benchmark.json"));
assert.equal(cases.length, before.size);
const results = cases.map(row => {
  const {reference, matchedTokens} = selectCoachSource(coach, row.question);
  const previous = before.get(row.case_id);
  assert.equal(matchedTokens, previous.in_vocabulary_tokens);
  assert.equal(reference, matchedTokens ? previous.selection : "no_reference");
  return {case_id:row.case_id, reference, matchedTokens, previous:previous.selection};
});
fs.writeFileSync(path.join(folder,"selector_recheck.json"), JSON.stringify(results,null,2));
console.log(results.length, "checked;", results.filter(r => !r.matchedTokens).length, "zero-token abstentions");
