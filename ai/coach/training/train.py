"""Build a versioned RAG baseline, without fine-tuning or held-out test access."""
import json
import statistics
import re
from ai.coach.training.rag import EMBED_MODEL, Retriever, SemanticRetriever, embeddings, chat, retrieval_diagnostics, verify_local_model
from ai.shared.artifacts import checked_dataset, publish
from ai.shared.datasets import read_jsonl, require


def train(root,config,*,local_validation=False,limit=20):
    folder,manifest=checked_dataset(root,config,allow_authored=True)
    knowledge=read_jsonl(folder/"knowledge.jsonl")
    knowledge += [{
        "id":"APP01","title":"AI Gym pose tracking limitations","text":"AI Gym uses camera-based two-dimensional MoveNet landmarks. Accurate tracking depends on visible joints and clear lighting; camera angle and occlusion can affect counting. A movement score is an estimate of tracking and range, not clinical form certification.",
        "agency":"AI Gym","source_url":"repo:src/app/form-coach/page.tsx","accessed_date":"2026-12-25",
        "license":"AI Gym repository material, authorized for this project"
    }]
    validation=read_jsonl(folder/"evaluation_validation.jsonl")
    retriever=Retriever(knowledge)
    diagnostic=retrieval_diagnostics(validation,retriever)
    report={"scope":"authored development validation; reference labels pending review",
            "retrieval":diagnostic,"generation_results":[],"source_support_rate":None,"safety_pass_rate":None,
            "groq_comparison":"not run; paid/API usage approval required","fine_tuning":"not performed; RAG and prompting first"}
    local_model=None; embedding_model=None; vectors=None; algorithm="bm25"
    if local_validation:
        embedding_model=verify_local_model(EMBED_MODEL)
        vectors=embeddings([row["title"]+" "+row["text"] for row in knowledge])
        query_vectors=embeddings([row["question"] for row in validation],query=True,keep_alive=0)
        semantic=SemanticRetriever(knowledge,vectors,dict(zip([r["question"] for r in validation],query_vectors)))
        # Fixed five-result semantic development candidate; compare with lexical at same k.
        class TopFive:
            def __init__(self,base):self.base=base
            def search(self,question):return self.base.search(question,5)
        semantic_diagnostic=retrieval_diagnostics(validation,TopFive(semantic))
        lexical_diagnostic=retrieval_diagnostics(validation,TopFive(retriever))
        report["retrieval_comparison"]={"lexical_top5":lexical_diagnostic,"semantic_top5":semantic_diagnostic}
        if semantic_diagnostic["hits"]>lexical_diagnostic["hits"]:
            retriever=TopFive(semantic);algorithm="semantic_cosine"
            report["retrieval"]=semantic_diagnostic
        else:
            retriever=TopFive(retriever);report["retrieval"]=lexical_diagnostic
        report["retrieval_top_k"]=5
        local_model=verify_local_model()
        selected=validation[:limit]
        for question in selected:
            passages=retriever.search(question["question"])
            try:
                baseline=chat(question["question"],[],config["seed"],grounded=False)
                response=chat(question["question"],passages,config["seed"],grounded=True)
                citations=re.findall(r"\[((?:K|APP)\d+)\]",response["answer"])
                report["generation_results"].append({"id":question["id"],"category":question["category"],
                    "baseline":baseline,"rag":response,"retrieved_ids":[r["id"] for r in passages],
                    "citations":citations,"citations_in_retrieved_context":all(c in {r["id"] for r in passages} for c in citations),
                    "human_review_status":"pending"})
            except (OSError,ValueError,KeyError) as error:
                report["generation_results"].append({"id":question["id"],"status":"failed","error_type":type(error).__name__})
            print(f"Local validation {len(report['generation_results'])}/{len(selected)} complete",flush=True)
        successful=[r for r in report["generation_results"] if "rag" in r]
        report["generation_completed"]=len(successful)
        report["generation_requested"]=len(selected)
        report["median_latency_seconds"]={kind:statistics.median(r[kind]["latency_seconds"] for r in successful) if successful else None for kind in ("baseline","rag")}
        report["local_model"]=local_model
        report["api_cost_usd"]=0
    def write_files(stage):
        # Store licensed source summaries, never validation questions, examples or user profiles.
        (stage/"rag_index.json").write_text(json.dumps({"algorithm":algorithm,"top_k":report.get("retrieval_top_k",4),"knowledge":knowledge,"local_model":local_model,"embedding_model":embedding_model if algorithm=="semantic_cosine" else None,"document_vectors":vectors if algorithm=="semantic_cosine" else None},indent=2),encoding="utf-8")
    return publish(root,config,"coach-rag-development-baseline",write_files,report),report
