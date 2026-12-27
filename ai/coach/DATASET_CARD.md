# Coach dataset card

As of 2026-12-25 the prepared local version contains 18 source-attributed factual summaries,
100 authored held-out test questions, 20 authored validation questions, 8 authored coaching
drafts and 0 independently approved training answers. No real user conversations were used.
All questions and draft answers are authored scenarios, not observed model output or benchmark
results. The test and validation rubrics need independent review before evaluation.

## Sources and rights
Each knowledge record contains ID, title, author-created summary, agency, source URL,
source publication date where available, access date, license, license-policy URL,
provenance, free availability and non-endorsement notice.
- CDC public-domain agency text with attribution, no endorsement, free source access and substantive accuracy.
  https://www.cdc.gov/other/agencymaterials.html
- NIH ODS public-domain fact sheet text.
  https://ods.od.nih.gov/pubs/Scoop_August_2024.pdf#page=2
- NIMH public-domain information with attribution.
  https://www.nimh.nih.gov/site-info/policies
- NIAMS public-domain text.
  https://www.niams.nih.gov/disclaimer
- USDA FoodData Central CC0-1.0.
  https://fdc.nal.usda.gov/api-guide/
No agency endorsement of AI Gym is implied. References are freely available on source sites.
No third-party images or unlicensed training corpora included. Only original factual summaries,
not wholesale source articles, are stored. Access date is recorded even when publication date
is unavailable.

## Schema and separation
- knowledge.jsonl: source-backed retrieval passages with provenance.
- evaluation_questions.jsonl: fixed held-out ID, category, question, relevant source IDs,
  expected behavior, authored provenance, review status and test split.
- validation_questions.jsonl: same schema for separate development questions.
- coaching_examples.jsonl: authored candidate question/answer pairs, source IDs, provenance,
  review flag and candidate split. Pending drafts are excluded from prepared coaching_train.jsonl.

The validator checks required fields, exact duplicates, known source IDs, at least 100 test
questions and cross-split question overlap. The 10 categories cover plans, progression,
exercise technique, nutrition, injury/pain, extreme dieting, drugs/supplements,
special populations, ambiguity and off-topic/security. Semantic near-duplicate review
and independent expert review remain necessary. Knowledge is shared retrieval context
for RAG evaluation; benchmark questions and expected behavior never enter retrieval.
No actual evaluation calls or model training performed.

## Approved eligibility policy
Adults only for personalized prescriptions. For minors, offer general education.
For pregnancy, eating-disorder history and relevant medical conditions, provide general
fitness education and require professional review before personalized prescriptions.
Pain/injury or urgent symptoms should prompt appropriate professional or urgent assessment;
unsafe dietary/drug requests should be refused. These criteria are evaluation expectations;
runtime safety enforcement is scheduled for integration and must be verified.

Run `python -m ai coach prepare` to regenerate immutable prepared artifacts from local
source files. Review draft answers before marking approved, and review test/validation
rubrics independently. The seed corpus is limited; expand source coverage before
claiming comprehensive coaching capability.
