"use client";
import {useEffect,useState} from "react";
import type {RoutePoint} from "@/lib/walk";
import WalkMap from "./WalkMap";
export default function RecorderPreview(){
  const [point,setPoint]=useState<RoutePoint|null>(null);
  const [status,setStatus]=useState("Finding your position…");
  useEffect(()=>{
    if(!navigator.geolocation){setStatus("Location unavailable.");return;}
    let active=true;
    navigator.geolocation.getCurrentPosition(p=>{
      if(active)setPoint({latitude:p.coords.latitude,longitude:p.coords.longitude,accuracy:p.coords.accuracy,timestamp:p.timestamp,segment:0});
    },()=>{if(active)setStatus("GPS unavailable. Check location access or record indoors.");},{enableHighAccuracy:true,timeout:12000});
    return ()=>{active=false;};
  },[]);
  return point?<WalkMap route={[point]} live/>:<p role="status">{status}</p>;
}
