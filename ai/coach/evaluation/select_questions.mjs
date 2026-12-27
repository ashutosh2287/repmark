// Read questions only; selection uses the same frozen weights as the development page.
import fs from "node:fs";
import { selectCoachSource } from "../../../src/lib/starter-inference.ts";
const bundle = JSON.parse(fs.readFileSync("ai/starter_package/coach_candidate.json","utf8"));
const questions = JSON.parse(fs.readFileSync(0,"utf8"));
console.log(JSON.stringify(questions.map(question => {
  const start = performance.now();
  return {...selectCoachSource(bundle,question), selection_ms: performance.now()-start};
})));
