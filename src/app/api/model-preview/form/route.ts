import { readFile } from "node:fs/promises";
import path from "node:path";

export async function GET() {
  if (process.env.NODE_ENV !== "development") return new Response(null,{status:404});
  try {
    const {classes,ridge} = JSON.parse(await readFile(path.join(process.cwd(),"ai/starter_package/form_candidate.json"),"utf8"));
    return Response.json({classes,ridge});
  } catch {
    return Response.json({error:"Train the local Form candidate first."},{status:503});
  }
}
