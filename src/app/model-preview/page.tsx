import { readFile } from "node:fs/promises";
import path from "node:path";
import Link from "next/link";
import PreviewCoachAnswer from "@/components/PreviewCoachAnswer";
import { predict, selectCoachSource, type Ridge } from "@/lib/starter-inference";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

type Candidate<F> = { ridge: Ridge; train_count: number; fixtures: F[] };
type Input = { features: number[] };
type Bundle = {
  version: number;
  development_only: boolean;
  form: Candidate<Input & { name: string; label: string; cycles: number }> & { classes: string[] };
  nutrition: Record<"weekly_change_kg" | "stable_intake_kcal_per_day", Candidate<Input & { label: number }>>;
  coach: Candidate<Input & { question: string }> & { classes: string[]; titles: Record<string, string>; vocabulary: string[] };
};

export default async function ModelPreview({ searchParams }: { searchParams: Promise<{ sample?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const sample = (await searchParams).sample;
  const index = sample === "2" ? 1 : sample === "3" ? 2 : 0;
  let bundle: Bundle;
  try {
    bundle = JSON.parse(await readFile(path.join(process.cwd(), "ai/starter_package/development_candidates.json"), "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return <main className="p-8">Train the preview models with <code>python -m ai.train_starter_candidates</code>.</main>;
  }
  if (!bundle.development_only || bundle.version !== 1) throw new Error("Unsupported candidate bundle");
  const form = bundle.form.fixtures[index];
  const formScores = predict(bundle.form.ridge, form.features);
  const cycles = Math.max(0, Math.round(formScores.pop()!));
  const label = bundle.form.classes[formScores.indexOf(Math.max(...formScores))].replaceAll("_", " ");
  const coach = bundle.coach.fixtures[index];
  const { reference } = selectCoachSource(bundle.coach, coach.question);

  return <main className="mx-auto max-w-3xl space-y-5 p-6">
    <h1 className="text-3xl font-bold">Model preview</h1>
    <p>Run the trained candidates on simulated movement and nutrition records and draft Coach questions.</p>
    <nav aria-label="Validation samples" className="flex gap-4">
      {[1, 2, 3].map(n => <Link className="underline" key={n} aria-current={n === index + 1 ? "page" : undefined}
        href={`/model-preview?sample=${n}`}>Sample {n}</Link>)}
    </nav>
    <section className="gym-card space-y-2"><h2>Form Trainer</h2>
      <p>Predicted {label} · {cycles} movement cycles</p>
      <p>Simulation label: {form.label.replaceAll("_", " ")} · {form.cycles} cycles</p>
    </section>
    <section className="gym-card space-y-2"><h2>Nutrition</h2>
      {(["weekly_change_kg", "stable_intake_kcal_per_day"] as const).map(key => {
        const candidate = bundle.nutrition[key];
        const record = candidate.fixtures[index];
        const weekly = key === "weekly_change_kg";
        const unit = weekly ? "kg" : "kcal/day";
        const precision = weekly ? 2 : 0;
        return <p key={key}>{weekly ? "Weekly weight change" : "Stable-weight intake"}:
          {" "}{predict(candidate.ridge, record.features)[0].toFixed(precision)} {unit}
          {" "}(simulated observation {record.label.toFixed(precision)} {unit})</p>;
      })}
    </section>
    <section className="gym-card space-y-2"><h2>AI Coach source selection</h2>
      <p>{coach.question}</p>
      <p>{reference === "no_reference" ? "Model selected no reference" :
        `Suggested draft passage: ${reference} · ${bundle.coach.titles[reference]}`}</p>
      <PreviewCoachAnswer key={index} sample={index+1} />
    </section>
  </main>;
}
