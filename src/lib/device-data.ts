import { workoutStorage } from "./workout-storage";
import { walkDevice } from "./walk";

export function isAccountStorageKey(key:string,userId:string) {
  const exact=[
    "repmark-attendance:"+userId,"repmark-favorites:"+userId,
    "repmark-activity:"+userId,"repmark-activity-draft:"+userId,
    "repmark-health-steps:"+userId,"repmark-workout-presence:"+userId,
    "ai-gym:nutrition-profile:"+userId,"ai-gym:form-intelligence:"+userId,
    "ai-gym:coach:"+userId,"ai-gym:coach:"+userId+":profile",
  ];
  return exact.includes(key) || key.startsWith("ai-gym:nutrition:"+userId+":") || key.startsWith("repmark-route:"+userId+":");
}

export async function clearAccountDeviceData(userId:string) {
  if(walkDevice){
    const {walk}=await walkDevice.state({user:userId,offset:0});
    if(walk)await walkDevice.command({user:userId,id:walk.id,action:"clear"});
  }
  await workoutStorage(userId,"delete");
  const keys=Array.from({length:localStorage.length},(_,i)=>localStorage.key(i));
  for(const key of keys)if(key && isAccountStorageKey(key,userId))localStorage.removeItem(key);
}
