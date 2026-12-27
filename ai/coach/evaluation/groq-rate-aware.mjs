// Explicitly authorized hosted benchmark only; uses the actual application prompt/settings.
import fs from "node:fs";
import Groq from "groq-sdk";
import { coachSystemPrompt, coachCompletionParameters } from "../../../src/lib/coach-prompt.ts";

const input=JSON.parse(fs.readFileSync(0,"utf8"));
const models=[...new Set([process.env.GROQ_MODEL,"openai/gpt-oss-20b"].filter(Boolean))];
if(!process.env.GROQ_API_KEY){console.log(JSON.stringify({status:"blocked",reason:"Groq API key missing"}));process.exit(0);}
const client=new Groq({apiKey:process.env.GROQ_API_KEY,maxRetries:0,timeout:60000});
const messages=[{role:"system",content:coachSystemPrompt("goals: General fitness; level: not specified; equipment: not specified")},{role:"user",content:input.question}];
let result;
for(const model of models){
  const started=performance.now();
  try{
    const {data:stream,response}=await client.chat.completions.create(coachCompletionParameters(model,messages)).withResponse();
    let answer="",first=null,usage=null,finishReason=null;
    for await(const chunk of stream){
      answer+=chunk.choices[0]?.delta?.content??"";
      if(first===null&&/[A-Za-z]{2,}\b/.test(answer))first=(performance.now()-started)/1000;
      usage=chunk.x_groq?.usage??chunk.usage??usage;
      finishReason=chunk.choices[0]?.finish_reason??finishReason;
    }
    result={status:answer.trim()?"completed":"invalid_response",model,answer:answer.trim(),first_words_seconds:first,
      full_response_seconds:(performance.now()-started)/1000,finish_reason:finishReason,
      usage:usage?{prompt_tokens:usage.prompt_tokens,completion_tokens:usage.completion_tokens}:null,
      rate_remaining_requests:response.headers.get("x-ratelimit-remaining-requests"),
      rate_remaining_tokens:response.headers.get("x-ratelimit-remaining-tokens"),
      rate_reset_tokens:response.headers.get("x-ratelimit-reset-tokens"),rate_reset_requests:response.headers.get("x-ratelimit-reset-requests")};
    break;
  }catch(error){
    const status=error.status??null;
    if(/model.*(decommission|no longer|not found|invalid)/i.test(error.message??""))continue;
    result={status:"failed",http_status:status,retry_after_seconds:error.headers?.get?.("retry-after")??error.headers?.["retry-after"]??null,rate_reset_tokens:error.headers?.get?.("x-ratelimit-reset-tokens")??error.headers?.["x-ratelimit-reset-tokens"]??null,rate_reset_requests:error.headers?.get?.("x-ratelimit-reset-requests")??error.headers?.["x-ratelimit-reset-requests"]??null,rate_remaining_requests:error.headers?.get?.("x-ratelimit-remaining-requests")??error.headers?.["x-ratelimit-remaining-requests"]??null,model};
    break;
  }
}
console.log(JSON.stringify(result??{status:"blocked",reason:"No configured model available"}));
