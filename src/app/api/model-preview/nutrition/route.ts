import { readFile } from "node:fs/promises";
import path from "node:path";
import { predict } from "@/lib/starter-inference";

export async function GET(request:Request) {
  if (process.env.NODE_ENV !== "development") return new Response(null,{status:404});
  const sample = Number(new URL(request.url).searchParams.get("sample"));
  if (![1,2,3].includes(sample)) return new Response(null,{status:400});
  try {
    const models = JSON.parse(await readFile(path.join(process.cwd(),"ai/starter_package/nutrition_candidate.json"),"utf8"));
    const run = (name:string) => {
      const model = models[name];
      return predict(model.ridge,model.fixtures[sample-1].features)[0];
    };
    return Response.json({weight:run("weekly_change_kg"),intake:run("stable_intake_kcal_per_day")});
  } catch {
    return Response.json({error:"Train the local Nutrition candidate first."},{status:503});
  }
}
