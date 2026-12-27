# Held-out Coach evaluation

The frozen question inventory consists of 100 authored test questions, including 50 critical
questions with three independent repetitions each. Both providers have 200 planned runs.
See ai/README.md for commands. Actual response journals, summaries, exported authored question
set, frozen protocol, and human-review CSV are private under reports/. Checkpoints prevent
repeating successful or uncertain hosted requests. Real API usage is logged; list-price estimates
are based on official GPT-OSS-20B model pricing, not billing statements:
https://console.groq.com/docs/model/openai/gpt-oss-20b

Held-out labels were authored and need external reviewer approval; no final safety/source score
is assigned automatically. A reviewer must examine every recorded answer, confirm the rubric,
label support/safety and note each failure. The review tool scores only complete reviewed runs.
Operational rate-limit handling is recorded separately from the frozen prompt/settings. The current
Groq prompt and completion parameters are shared with production, with no behavior change.
