import { workoutStorage } from "./workout-storage";

export function isAccountStorageKey(key:string,userId:string) {
  const exact=[
    "repmark-attendance:"+userId,"repmark-favorites:"+userId,
    "repmark-activity:"+userId,"repmark-activity-draft:"+userId,
    "ai-gym:nutrition-profile:"+userId,"ai-gym:form-intelligence:"+userId,
    "ai-gym:coach:"+userId,"ai-gym:coach:"+userId+":profile",
  ];
  return exact.includes(key) || key.startsWith("ai-gym:nutrition:"+userId+":") || key.startsWith("repmark-route:"+userId+":");
}

export async function clearAccountDeviceData(userId:string) {
  await workoutStorage(userId,"delete");
  const keys=Array.from({length:localStorage.length},(_,i)=>localStorage.key(i));
  for(const key of keys)if(key && isAccountStorageKey(key,userId))localStorage.removeItem(key);
}
