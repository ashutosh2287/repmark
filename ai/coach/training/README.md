# Coach local RAG

Run python -m ai coach baseline --local-validation --limit 20 with local Ollama running on
127.0.0.1:11434. Qwen3-4B and Nomic Embed Text v1.5 are already installed; both are Apache-2.0.
The local API verifies installed model identity and uses no cloud endpoints. Sources are
the versioned licensed summary corpus and a clearly identified AI Gym repository reference.
Lexical BM25 and semantic cosine retrieval compare at top 5 on draft validation labels only.
The candidate uses structured final-answer generation, source IDs and safety instructions,
with a specific compensatory-exercise refusal rule. All response and citation checks require
independent human review before claims of support or safety can be made.

The artifact stores a retrieval index and source summaries, not newly trained LLM weights.
The development report includes paired local responses without/with retrieval, latency,
source IDs and the outstanding review status. The 100-question held-out test set was not
opened during baseline development. Existing Groq comparison needs explicit API approval.
Do not fine-tune until retrieval, prompt and response-format limitations are independently
evaluated. No training examples have been independently approved.
