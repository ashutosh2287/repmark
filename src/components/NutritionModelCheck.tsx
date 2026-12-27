"use client";
import { useState } from "react";

export default function NutritionModelCheck() {
  const [sample,setSample] = useState(1);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  async function run() {
    setBusy(true);
    try {
      const response = await fetch("/api/model-preview/nutrition?sample="+sample);
      if (!response.ok) throw new Error();
      const {weight,intake} = await response.json();
      setMessage(`Predicted weekly change: ${weight.toFixed(2)} kg. Estimated stable-weight intake: ${Math.round(intake)} kcal/day.`);
    } catch {setMessage("Nutrition model unavailable.");}
    finally {setBusy(false);}
  }
  return <details className="gym-card"><summary>Repmark Nutrition model · development preview</summary>
    <p className="my-3">Test the trained predictors on simulated records. Your daily targets use the calculator.</p>
    <label>Simulated sample <select disabled={busy} value={sample} onChange={e=>{setSample(Number(e.target.value));setMessage("");}}>
      {[1,2,3].map(n=><option key={n}>{n}</option>)}</select></label>{" "}
    <button type="button" className="gym-secondary" disabled={busy} onClick={run}>Run Nutrition model</button>
    <p role="status">{message}</p></details>;
}
