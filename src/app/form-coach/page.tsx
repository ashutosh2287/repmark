"use client";

import AnimatedSelect from "@/components/AnimatedSelect";
import { useEffect, useRef, useState } from "react";
import { useSession } from "@supabase/auth-helpers-react";
import { supabase } from "@/lib/supabase";
import { pushupArm, RepTracker, jointAngle, reviewSession, type RepMeasurement } from "@/lib/rep-tracking";
import { normalizedLandmarks, type PoseFrame } from "@/lib/data-collection";
import { predict, type Ridge } from "@/lib/starter-inference";
import { sideViewFeatures } from "@/lib/form-candidate";
import { calibrate, poseFeatures, motionFeatures, trainClassifier, identify, formCue, type Example, type Calibration, type FormRecord } from "@/lib/form-intelligence";
import type { Pose, PoseDetector, Keypoint } from "@tensorflow-models/pose-detection";

const exercises = {
  squat: { label: "Squat", joints: ["hip", "knee", "ankle"], low: 100, high: 155, tip: "Stand side-on, keep your whole body in view, and move at a comfortable pace." },
  pushup: { label: "Push-up", joints: ["shoulder", "elbow", "wrist"], low: 105, high: 150, tip: "Place the camera low and side-on, with your shoulder, elbow and wrist visible throughout the push-up. Begin with arms extended." },
  deadlift: { label: "Deadlift", joints: ["shoulder", "hip", "knee"], low: 105, high: 155, tip: "Use a clear side view so your hips and shoulders are visible." },
  benchpress: { label: "Bench press", joints: ["shoulder", "elbow", "wrist"], low: 95, high: 155, tip: "Use a side view with the bench and arm visible." },
  overheadpress: { label: "Overhead press", joints: ["shoulder", "elbow", "wrist"], low: 100, high: 155, tip: "Allow enough space above your head for the full movement." },
  bentoverrow: { label: "Bent-over row", joints: ["shoulder", "elbow", "wrist"], low: 85, high: 145, tip: "Place the camera side-on with your torso and arm visible." },
};

type Exercise = keyof typeof exercises;
type Status = "idle" | "starting" | "active" | "finished";

function formatTime(seconds: number) {
  return `${Math.floor(seconds / 60).toString().padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;
}

export default function FormTrainer() {
  const session = useSession();
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const tracker = useRef<RepTracker | null>(null);
  const candidate = useRef<{classes:string[]; ridge:Ridge} | null>(null);
  const clip = useRef<{start:number; frames:PoseFrame[]} | null>(null);
  const [candidateMessage,setCandidateMessage] = useState("");
  const [candidateBusy,setCandidateBusy] = useState(false);
  const candidateGeneration = useRef(0);
  async function sampleMovement() {
    const generation = ++candidateGeneration.current;
    setCandidateBusy(true);
    setCandidateMessage("Loading Form model…");
    try {
      if (!candidate.current) {
        const res = await fetch("/api/model-preview/form");
        if (!res.ok) throw new Error();
        candidate.current = await res.json();
      }
      if (candidateGeneration.current !== generation) return;
      clip.current = {start:performance.now(),frames:[]};
      setCandidateMessage("Recording eight seconds of side-view movement…");
    } catch {
      if (generation === candidateGeneration.current) { setCandidateMessage("Form candidate unavailable."); setCandidateBusy(false); }
    }
  }
  const measurements = useRef<RepMeasurement[]>([]);
  const frames = useRef({ tracked: 0, total: 0 });
  const liveSet = useRef(0);
  const resting = useRef(false);
  const restEnd = useRef(0);
  const [sessionConfig, setSessionConfig] = useState<{ exercise: Exercise; targetReps: number; targetSets: number } | null>(null);
  const activeExercise = useRef<Exercise>("squat");
  const effectiveThresholds = useRef<Calibration>({low:100,high:155});
  const calibrationRef = useRef<{ until: number; values: number[] } | null>(null);
  const captureRef = useRef<{ until: number; frames: number[][]; exercise: Exercise } | null>(null);
  const modelRef = useRef<ReturnType<typeof trainClassifier>>([]);
  const [calibrations, setCalibrations] = useState<Partial<Record<Exercise,Calibration>>>({});
  const [examples, setExamples] = useState<Example[]>([]);
  const [model, setModel] = useState<ReturnType<typeof trainClassifier>>([]);
  const [history, setHistory] = useState<FormRecord[]>([]);
  const [historyExercise, setHistoryExercise] = useState<Exercise>("squat");
  const [auto, setAuto] = useState(false);
  const autoPending = useRef(false);
  const [detected, setDetected] = useState("");
  const [learningMessage, setLearningMessage] = useState("");
  const [calibrating, setCalibrating] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [cue, setCue] = useState<string | null>(null);
  const [voice, setVoice] = useState(false);
  const voiceRef = useRef(false);
  const lastSpoken = useRef(0);
  const storageKey = session?.user.id ? "ai-gym:form-intelligence:" + session.user.id : "";
  const [loadedKey, setLoadedKey] = useState("");
  const [targetReps, setTargetReps] = useState(10);
  const [targetSets, setTargetSets] = useState(3);
  const [restTime, setRestTime] = useState(60);
  const [currentSetReps, setSetReps] = useState(0);
  const [sets, setSets] = useState<number[]>([]);
  const [restRemaining, setRestRemaining] = useState(0);
  const [paused, setPaused] = useState(false);
  const [partials, setPartials] = useState(0);
  const [activeModel, setActiveModel] = useState("");
  const [previewArmTracking, setPreviewArmTracking] = useState(false);
  const [modelQuality, setModelQuality] = useState<"accurate" | "fast">("accurate");
  const [cameraFacing, setCameraFacing] = useState<"user" | "environment">("user");
  const [exercise, setExercise] = useState<Exercise>("squat");
  const [status, setStatus] = useState<Status>("idle");
  const [reps, setReps] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [angle, setAngle] = useState<number | null>(null);
  const [bodyAngle, setBodyAngle] = useState<number | null>(null);
  const [confidence, setConfidence] = useState<number | null>(null);
  const [feedback, setFeedback] = useState("Choose an exercise and start your camera.");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const running = status === "starting" || status === "active";
  const selected = exercises[exercise];
  const sessionExercise = sessionConfig ? exercises[sessionConfig.exercise] : selected;
  const sessionTargetReps = sessionConfig?.targetReps ?? targetReps;
  const sessionTargetSets = sessionConfig?.targetSets ?? targetSets;
  const review = reviewSession(measurements.current, frames.current.tracked, frames.current.total, effectiveThresholds.current.low, effectiveThresholds.current.high, partials);
  const completedSets = sets.filter(count => count >= sessionTargetReps).length;

  useEffect(() => {
    if (!storageKey) return;
    try {
      const data = JSON.parse(localStorage.getItem(storageKey) || "{}");
      const storedExamples = Array.isArray(data.examples) ? data.examples : [];
      setExamples(storedExamples); setCalibrations(data.calibrations || {}); setHistory(Array.isArray(data.history) ? data.history : []);
      const trained = Array.isArray(data.trainingExamples) ? trainClassifier(data.trainingExamples) : []; setModel(trained); modelRef.current = trained;
    } catch { setExamples([]); setCalibrations({}); setHistory([]); setModel([]); modelRef.current = []; }
    setLoadedKey(storageKey);
  }, [storageKey]);

  useEffect(() => {
    if (!storageKey || loadedKey !== storageKey) return;
    try { localStorage.setItem(storageKey, JSON.stringify({calibrations,examples,history,trainingExamples:model.flatMap(group=>group.samples.map(features=>({exercise:group.exercise,features})))})); }
    catch { setLearningMessage("Device storage is full. Export or clear examples before collecting more."); }
  }, [storageKey,loadedKey,calibrations,examples,history,model]);

  function speak(message: string, force = false) {
    if (!voiceRef.current || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (!force && Date.now() - lastSpoken.current < 5000) return;
    lastSpoken.current = Date.now();
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(message);
    utterance.rate = 1; window.speechSynthesis.speak(utterance);
  }

  function startCalibration() {
    if (status !== "active" || autoPending.current || captureRef.current || calibrationRef.current || liveSet.current || paused || measurements.current.length) return;
    calibrationRef.current = {until:performance.now()+8000,values:[]};
    setCalibrating(true); tracker.current?.resetMovement();
    setLearningMessage("Perform two or three comfortable movements for eight seconds. Calibration movements are excluded from your workout.");
    speak("Begin calibration",true);
  }

  function startCapture() {
    if (status !== "active" || autoPending.current || calibrationRef.current || liveSet.current || paused) return;
    captureRef.current = {until:performance.now()+5000,frames:[],exercise:activeExercise.current};
    setCapturing(true); tracker.current?.resetMovement();
    setLearningMessage("Perform the selected exercise for five seconds with your full body visible. Training movements are excluded from your workout.");
  }

  function train() {
    const trained = trainClassifier(examples);
    setModel(trained); modelRef.current = trained;
    setLearningMessage(trained.length >= 2 ? "Model trained for "+trained.length+" exercises. Automatic identification is available." : "Collect at least three motion examples per exercise for at least two exercises.");
  }

  function exportLearning() {
    const blob=new Blob([JSON.stringify({version:1,examples,model},null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob);
    const link=document.createElement("a");link.href=url;link.download="repmark-exercise-model.json";link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  function resumeSet() {
    resting.current = false;
    setPaused(false);
    setRestRemaining(0);
    tracker.current?.resetMovement();
    setFeedback("Get into your starting position.");
  }

  function finishSet() {
    if (!liveSet.current || resting.current) return;
    const finishedReps = liveSet.current;
    setSets(previous => [...previous, finishedReps]);
    liveSet.current = 0;
    setSetReps(0);
    resting.current = true;
    setPaused(true);
    restEnd.current = Date.now() + restTime * 1000;
    setRestRemaining(restTime);
    tracker.current?.resetMovement();
    setFeedback("Set recorded. Rest or start the next set when ready.");
    speak("Set complete. Rest now.",true);
  }

  function endSession() {
    candidateGeneration.current++; clip.current=null; setCandidateBusy(false);
    if (candidateBusy) setCandidateMessage("Sample ended before completion.");
    if (liveSet.current) {
      const finishedReps = liveSet.current;
    setSets(previous => [...previous, finishedReps]);
      liveSet.current = 0;
      setSetReps(0);
    }
    calibrationRef.current = null; captureRef.current = null; setCalibrating(false); setCapturing(false);
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    setStatus("finished");
    setFeedback("Session ended. Review your results and save your workout.");
  }

  useEffect(() => {
    if (status !== "active") return;
    const started = Date.now();
    const timer = setInterval(() => {
      setSeconds(Math.floor((Date.now() - started) / 1000));
      if (resting.current) setRestRemaining(Math.max(0, Math.ceil((restEnd.current - Date.now()) / 1000)));
    }, 250);
    return () => clearInterval(timer);
  }, [status]);

  // Snapshot the setup when Start is pressed. Camera, pose model and rep
  // targets belong to that session and should not restart on other renders.
  const cameraSetup=useRef<{
    cameraFacing:typeof cameraFacing; modelQuality:typeof modelQuality;
    calibrations:typeof calibrations; targetReps:number; targetSets:number;
    previewArmTracking:boolean; finishSet:()=>void; endSession:()=>void;
  }>(null);

  useEffect(() => {
    const element=video.current;
    const setup=cameraSetup.current;
    if (!running || !element || !setup) return;
    const {cameraFacing,modelQuality,calibrations,targetReps,targetSets,previewArmTracking,finishSet,endSession}=setup;
    let disposed = false;
    let stream: MediaStream | undefined;
    let detector: PoseDetector | undefined;
    let frame = 0;
    let lastFrame = 0;
    let lastTracked = 0;
    let trackedSide: string | undefined;
    
    let lastVideoTime = -1;
    let motionWindow: number[][] = [];
    let lastFeatureTime = 0;
    let lastPrediction: Exercise | null = null;
    let predictionStreak = 0;
    let lastPredictionTime = 0;
    let cueSince = 0;
    let previousCue: string | null = null;
    const confidenceThreshold = 0.35;

    function draw(pose?: Pose) {
      const ctx = canvas.current?.getContext("2d");
      if (!ctx) return;
      ctx.canvas.width = element.videoWidth;
      ctx.canvas.height = element.videoHeight;
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      if (!pose) return;
      ctx.strokeStyle = "#fb923c";
      ctx.lineWidth = 3;
      const points = new Map(pose.keypoints.map(point => [point.name, point]));
      for (const side of ["left", "right"]) {
        for (const [from, to] of [["shoulder","elbow"],["elbow","wrist"],["shoulder","hip"],["hip","knee"],["knee","ankle"]]) {
          const a = points.get(side + "_" + from), b = points.get(side + "_" + to);
          if (!a || !b || (a.score ?? 0) < confidenceThreshold || (b.score ?? 0) < confidenceThreshold) continue;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
      ctx.fillStyle = "#fb923c";
      for (const point of pose.keypoints) {
        if ((point.score ?? 0) < confidenceThreshold) continue;
        ctx.beginPath();
        ctx.arc(point.x, point.y, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera access requires a supported browser.");
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: cameraFacing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
        if (disposed) { stream.getTracks().forEach(track => track.stop()); return; }
        element.srcObject = stream;
        await element.play();
        const tf = await import("@tensorflow/tfjs");
        const poseDetection = await import("@tensorflow-models/pose-detection");
        if (!await tf.setBackend("webgl").catch(() => false)) await tf.setBackend("cpu");
        await tf.ready();
        if (disposed) return;
        const useThunder = modelQuality === "accurate" && tf.getBackend() === "webgl";
        try {
          detector = await poseDetection.createDetector(poseDetection.SupportedModels.MoveNet, {
            modelType: useThunder ? poseDetection.movenet.modelType.SINGLEPOSE_THUNDER : poseDetection.movenet.modelType.SINGLEPOSE_LIGHTNING,
            enableSmoothing: true,
          });
          if (!disposed) setActiveModel(useThunder ? "Thunder" : "Lightning");
        } catch (error) {
          if (!useThunder || disposed) throw error;
          detector = await poseDetection.createDetector(poseDetection.SupportedModels.MoveNet, {
            modelType: poseDetection.movenet.modelType.SINGLEPOSE_LIGHTNING, enableSmoothing: true,
          });
          if (!disposed) setActiveModel("Lightning (fallback)");
        }
        if (disposed) { detector.dispose(); return; }
        setStatus("active");
        setFeedback(autoPending.current?"Perform one of your learned exercises to identify it.":"Move into the camera frame.");

        async function infer(timestamp: number) {
          if (disposed || !detector) return;
          if (timestamp - lastFrame < 33 || element.readyState < 2 || element.currentTime === lastVideoTime) { frame = requestAnimationFrame(infer); return; }
          lastFrame = timestamp;
          lastVideoTime = element.currentTime;
          try {
            const poses = await detector.estimatePoses(element);
            if (disposed) return;
            const pose = poses[0];
            draw(pose);
            const sample = clip.current;
            if (sample) {
              const ms = Math.max(0,Math.round(timestamp-sample.start));
              sample.frames.push({ms,joints:normalizedLandmarks(pose?.keypoints ?? [])});
              if (ms>=8000 && candidate.current) {
                clip.current=null;
                const visible=sample.frames.filter(f=>f.joints.filter(j=>j[0]!==null).length>=6).length;
                if (visible<sample.frames.length/2 || visible<12) setCandidateMessage("Too few visible joints. Try another side-view sample.");
                else {
                  const scores=predict(candidate.current.ridge,sideViewFeatures(sample.frames));
                  const cycles=Math.max(0,Math.round(scores.pop()!));
                  const label=candidate.current.classes[scores.indexOf(Math.max(...scores))].replaceAll("_"," ");
                  setCandidateMessage(`Form candidate: ${label} · ${cycles} predicted movement cycles in this clip.`);
                }
                setCandidateBusy(false);
              }
            }
            const feature = pose && timestamp - lastFeatureTime >= 150 ? poseFeatures(pose.keypoints) : null;
            if (feature) {
              lastFeatureTime = timestamp;
              motionWindow.push(feature);
              if (motionWindow.length > 24) motionWindow.shift();
              if (captureRef.current) captureRef.current.frames.push(feature);
            }
            if (captureRef.current && timestamp >= captureRef.current.until) {
              const captured = captureRef.current; captureRef.current = null; setCapturing(false);
              const vector = motionFeatures(captured.frames);
              if (vector && vector.some((value,i)=>i%2===1 && value>.08)) {
                setExamples(previous=>[...previous,{exercise:captured.exercise,features:vector}].slice(-300));
                setLearningMessage("Training example captured. Collect three varied examples per exercise.");
              } else setLearningMessage("Not enough visible movement. Try another capture with your full body in view.");
              tracker.current?.resetMovement();
            }
            if (autoPending.current) {
              if (timestamp-lastFeatureTime > 1000) { motionWindow=[]; predictionStreak=0; lastPrediction=null; }
              if (timestamp-lastPredictionTime >= 600 && motionWindow.length >= 16) {
                lastPredictionTime=timestamp;
                const vector=motionFeatures(motionWindow);
                const prediction=vector && vector.some((value,i)=>i%2===1 && value>.08) ? identify(vector,modelRef.current) : null;
                if (prediction && prediction.exercise===lastPrediction) predictionStreak++; else predictionStreak=prediction?1:0;
                lastPrediction=prediction?.exercise ?? null;
                if (prediction && predictionStreak>=3) {
                  activeExercise.current=prediction.exercise;
                  const config=exercises[prediction.exercise];
                  effectiveThresholds.current=calibrations[prediction.exercise]??{low:config.low,high:config.high};
                  tracker.current=new RepTracker({...effectiveThresholds.current,reverse:prediction.exercise==="overheadpress"});
                  setSessionConfig({exercise:prediction.exercise,targetReps,targetSets});
                  setDetected(exercises[prediction.exercise].label+" · matched");
                  setFeedback("Exercise identified. Return to the starting position to begin counting.");
                  autoPending.current=false; speak(exercises[prediction.exercise].label+" detected",true);
                  motionWindow=[]; trackedSide=undefined;
                } else setDetected(prediction ? "Checking "+exercises[prediction.exercise].label+"..." : "Uncertain — perform a learned movement");
              }
              frame=requestAnimationFrame(infer); return;
            }
            const active=activeExercise.current;
            const config=exercises[active];
            if (!resting.current && !captureRef.current && !calibrationRef.current) frames.current.total++;
            const points = new Map(pose?.keypoints.map(point => [point.name, point]));
            const candidates = ["left", "right"].map(side => {
              const joints = config.joints.map(joint => points.get(side + "_" + joint));
              return { side, joints, score: Math.min(...joints.map(point => point?.score ?? 0)) };
            }).filter(candidate => candidate.score >= confidenceThreshold)
              .sort((a, b) => b.score - a.score);
            const tracked = previewArmTracking && active === "pushup" ? pushupArm(candidates, trackedSide, timestamp-lastTracked) : candidates.find(candidate => candidate.side === trackedSide && candidate.score >= candidates[0].score - 0.15) ?? candidates[0];
            if (!tracked) {
              setAngle(null); setBodyAngle(null); setConfidence(null);
              // A brief occlusion must not erase a rep in progress.
              if (timestamp - lastTracked > 1000) {
                tracker.current?.resetMovement();
                trackedSide = undefined;
              }
              setCue(null); previousCue=null;
              if (!resting.current && !captureRef.current && !calibrationRef.current) setFeedback("Tracking lost. Keep the selected joints in view.");
            } else {
              const [a,b,c] = tracked.joints as Keypoint[];
              const measured = jointAngle(a,b,c);
              if (active === "pushup") {
                const alignment = ["shoulder","hip","ankle"].map(joint => points.get(tracked.side + "_" + joint));
                setBodyAngle(alignment.every(point => point && (point.score ?? 0) >= confidenceThreshold)
                  ? jointAngle(...alignment as [Keypoint, Keypoint, Keypoint]) : null);
              }
              setConfidence(Math.round(tracked.score * 100));
              if (measured !== null) {
                if (trackedSide && trackedSide !== tracked.side) tracker.current?.resetMovement();
                trackedSide = tracked.side;
                lastTracked = timestamp;
                if (calibrationRef.current) {
                  setAngle(Math.round(measured));
                  calibrationRef.current.values.push(measured);
                } else if (captureRef.current || resting.current) {
                  setAngle(Math.round(measured));
                } else if (tracker.current) {
                  frames.current.tracked++;
                  const result = tracker.current.update({ angle: measured, time: timestamp, confidence: tracked.score });
                  setAngle(Math.round(result.angle));
                  setPartials(tracker.current.partials);
                  const nextCue=formCue(active,pose?.keypoints??[],tracked.side,tracker.current.phase==="moving"||tracker.current.phase==="target");
                  if(nextCue!==previousCue){previousCue=nextCue;cueSince=timestamp;}
                  if(!nextCue){setCue(null);} else if(timestamp-cueSince>400){setCue(nextCue);speak(nextCue);}
                  if (result.rep) {
                    measurements.current.push(result.rep);
                    setReps(count => count + 1);
                    liveSet.current++;
                    setSetReps(liveSet.current);
                    setFeedback("Rep counted!");
                    if (liveSet.current < targetReps) speak(String(liveSet.current),true);
                    if (liveSet.current >= targetReps) finishSet();
                  } else {
                    const current = tracker.current.phase;
                    const reverse = active === "overheadpress";
                    setFeedback(current === "waiting" ? (reverse ? "Start with elbows bent." : "Start with the tracked joint extended.") :
                      current === "target" ? "Return to the starting position to complete the rep." :
                      current === "moving" ? "Continue through the movement." : "Ready for the next rep.");
                  }
                }
              }
            }
            if (calibrationRef.current && timestamp >= calibrationRef.current.until) {
              const result=calibrate(calibrationRef.current.values);
              calibrationRef.current=null;setCalibrating(false);
              if(result){
                setCalibrations(previous=>({...previous,[active]:result}));
                effectiveThresholds.current=result;
                const partialCount=tracker.current?.partials??0;
                tracker.current=new RepTracker({...result,reverse:active==="overheadpress"});
                tracker.current.partials=partialCount;
                setLearningMessage("Calibration saved: "+result.low+"° to "+result.high+"°.");
                speak("Calibration complete",true);
              } else setLearningMessage("Calibration needs more clearly tracked movement. Try again.");
              tracker.current?.resetMovement();
            }
            frame = requestAnimationFrame(infer);
          } catch (error) {
            if (!disposed) { setError("Pose tracking stopped: " + (error instanceof Error ? error.message : "Restart the camera to try again.")); endSession(); }
          }
        }
        frame = requestAnimationFrame(infer);
      } catch (error) {
        if (!disposed) { setError(error instanceof Error ? error.message : "Unable to start camera."); setStatus("idle"); }
      }
    }
    void start();
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach(track => track.stop());
      detector?.dispose();
      if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
      element.srcObject = null;
    };
  }, [running]);

  function begin() {
    cameraSetup.current={cameraFacing,modelQuality,calibrations,targetReps,targetSets,previewArmTracking,finishSet,endSession};
    setCandidateMessage("");
    setReps(0); setSeconds(0); setAngle(null); setBodyAngle(null); setConfidence(null); setError(""); setSaved(false);
    activeExercise.current=exercise;
    autoPending.current=auto && modelRef.current.length>=2;
    setDetected(autoPending.current?"Waiting for learned movement":"");
    setCue(null);setLearningMessage("");calibrationRef.current=null;captureRef.current=null;
    setSessionConfig({ exercise, targetReps, targetSets });
    effectiveThresholds.current=calibrations[exercise]??{low:selected.low,high:selected.high};
    tracker.current = new RepTracker({ ...effectiveThresholds.current, reverse: exercise === "overheadpress" });
    measurements.current = [];
    frames.current = { tracked: 0, total: 0 };
    liveSet.current = 0;
    resting.current = false;
    setActiveModel(""); setSets([]); setSetReps(0); setPartials(0); setPaused(false); setRestRemaining(0);
    setStatus("starting");
    setFeedback("Loading camera and pose model…");
  }

  async function save() {
    if (!session || saving || saved || autoPending.current) return;
    setSaving(true); setError("");
    const { error } = await supabase.from("exercise_progress").insert({ user_id: session.user.id, exercise: sessionConfig?.exercise ?? exercise, reps, duration: seconds });
    if (error) setError(error.message);
    else {
      setSaved(true);
      if(review.rating!==null && review.range!==null) setHistory(previous=>[...previous,{date:new Date().toISOString(),exercise:sessionConfig?.exercise??exercise,rating:review.rating!,reps,sets:sets.length,range:review.range!,coverage:review.coverage}].slice(-200));
    }
    setSaving(false);
  }

  return <div className="space-y-6">
    <div><h1 className="gym-title">AI Form Trainer</h1><p className="gym-subtitle">Live pose tracking, rep counting and movement feedback.</p></div>
    {process.env.NODE_ENV === "development" && <section className="gym-card space-y-2"><h2>Repmark Form model · development preview</h2>
      <p>Start the camera, then perform a side-view squat, push-up or biceps curl. The model analyzes an eight-second clip on this device.</p>
      <button className="gym-secondary" disabled={status!=="active" || candidateBusy} onClick={sampleMovement}>Analyze movement with trained model</button>
      <p role="status">{candidateMessage}</p></section>}
    {error && <div role="alert" className="gym-error">{error}</div>}
    <div className="gym-form-layout grid xl:grid-cols-[1.7fr_1fr] gap-4">
      <section className="gym-card space-y-4"><div className="flex items-center justify-between"><h2>Camera preview</h2><span className={`text-xs rounded-full px-3 py-1 ${status === "active" ? "gym-live-badge bg-emerald-900 text-emerald-300" : "bg-zinc-800 text-zinc-400"}`}>{status === "active" ? "● Live · " + activeModel : status === "starting" ? "Starting…" : "Camera off"}</span></div>
        <label className="gym-field">Exercise<AnimatedSelect label="Exercise" value={exercise} disabled={running || (status === "finished" && !saved && seconds > 0)} onValueChange={selectedValue => setExercise(selectedValue as Exercise)}>{Object.entries(exercises).map(([key,value]) => <option key={key} value={key}>{value.label}</option>)}</AnimatedSelect></label><p className="text-sm text-zinc-400">{selected.tip}</p>
        <div className="gym-form-camera relative aspect-video bg-[#101113] rounded-xl overflow-hidden grid place-items-center">
          <video ref={video} muted playsInline className="absolute inset-0 w-full h-full object-contain scale-x-[-1]"/><canvas ref={canvas} className="absolute inset-0 w-full h-full object-contain scale-x-[-1] pointer-events-none"/>
          {status !== "active" && <div className="relative text-center text-zinc-400 p-5"><div className="text-4xl mb-3">{status === "starting" ? <span className="gym-spinner" role="status" aria-label="Loading camera"/> : "⌖"}</div>{status === "starting" ? "Loading pose model…" : "Camera is off"}</div>}
        </div>
        <div className="flex flex-wrap gap-2">{running ? <button className="gym-secondary" onClick={endSession}>End session</button> : <button className="gym-primary" onClick={begin} disabled={status === "finished" && !saved && saving}>{status === "finished" ? "Start new session" : "Start camera"}</button>}{status === "finished" && <button className="gym-primary" onClick={save} aria-busy={saving} disabled={saved || saving || autoPending.current || (seconds === 0 && reps === 0)}>{saved ? "Saved ✓" : saving ? "Saving…" : "Save workout"}</button>}</div>
      </section>
      <div className="gym-form-controls space-y-4" data-running={running}><section className="gym-card space-y-4"><h2>Training setup</h2>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={running || model.length<2} checked={auto} onChange={e=>setAuto(e.target.checked)}/> Automatically identify learned exercises</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={voice} onChange={e=>{setVoice(e.target.checked);voiceRef.current=e.target.checked;if(e.target.checked)speak("Voice coaching enabled",true);else if("speechSynthesis" in window)window.speechSynthesis.cancel();}}/> Voice coaching</label>
          {detected && <p className="text-orange-300 text-sm" role="status">{detected}</p>}
          <div className="grid grid-cols-2 gap-3"><label className="gym-field">Sets<input type="number" min={1} max={20} disabled={running} value={targetSets} onChange={e=>setTargetSets(Math.max(1,Math.min(20,Number(e.target.value)||1)))}/></label><label className="gym-field">Reps per set<input type="number" min={1} max={100} disabled={running} value={targetReps} onChange={e=>setTargetReps(Math.max(1,Math.min(100,Number(e.target.value)||1)))}/></label></div>
          <label className="gym-field">Rest between sets<AnimatedSelect label="Rest between sets" disabled={running} value={restTime} onValueChange={selectedValue =>setRestTime(Number(selectedValue))}>{[30,60,90,120,180].map(value=><option key={value} value={value}>{value} seconds</option>)}</AnimatedSelect></label>
          {process.env.NODE_ENV === "development" && exercise === "pushup" && <label className="flex gap-2 text-sm"><input type="checkbox" disabled={running} checked={previewArmTracking} onChange={e=>setPreviewArmTracking(e.target.checked)}/>Preview stable-arm tracking</label>}
          <details className="gym-disclosure"><summary>Camera and pose settings</summary><div className="space-y-3 mt-2">
          <label className="gym-field">Pose model<AnimatedSelect label="Pose model" disabled={running} value={modelQuality} onValueChange={selectedValue =>setModelQuality(selectedValue as typeof modelQuality)}><option value="accurate">Thunder (higher accuracy)</option><option value="fast">Lightning (faster devices)</option></AnimatedSelect></label>
          <label className="gym-field">Camera<AnimatedSelect label="Camera" disabled={running} value={cameraFacing} onValueChange={selectedValue =>setCameraFacing(selectedValue as typeof cameraFacing)}><option value="user">Front / webcam</option><option value="environment">Rear camera</option></AnimatedSelect></label></div></details></section>
        <section className="gym-card"><h2>Session stats</h2>
          <div className="grid grid-cols-2 gap-3 mt-4"><div className="rounded-lg bg-zinc-900 p-3"><p className="text-xs text-zinc-400">Completed sets</p><p className="text-xl font-bold">{completedSets} / {sessionTargetSets}</p></div><div className="rounded-lg bg-zinc-900 p-3"><p className="text-xs text-zinc-400">Current set</p><p className="text-xl font-bold">{currentSetReps} / {sessionTargetReps}</p></div></div>
          {sets.length > 0 && <p className="text-xs text-zinc-400 mt-3">{sets.map((count,index)=>"Set "+(index+1)+": "+count+" reps").join(" · ")}</p>}
          {status === "active" && (paused ? <div className="mt-4 space-y-2"><p className="text-orange-300 font-semibold">{completedSets >= targetSets ? "Set goal reached" : "Rest · "+formatTime(restRemaining)}</p><button className="gym-primary w-full" onClick={resumeSet}>Start next set</button></div> : <button className="gym-secondary mt-4 w-full" disabled={!currentSetReps} onClick={finishSet}>Finish current set</button>)}<div className="grid grid-cols-2 gap-2 sm:gap-4 mt-4"><div><p className="text-zinc-400 text-xs">Reps</p><p className="gym-metric"><span key={reps} className="gym-rep-pop">{reps}</span></p></div><div><p className="text-zinc-400 text-xs">Duration</p><p className="gym-metric">{formatTime(seconds)}</p></div><div><p className="text-zinc-400 text-xs">Joint angle</p><p className="text-xl font-bold">{angle === null ? "—" : angle+"°"}</p></div><div><p className="text-zinc-400 text-xs">Tracking confidence</p><p className="text-xl font-bold">{confidence === null ? "—" : confidence+"%"}</p></div></div></section>
        <section className="gym-card"><h2>Live feedback</h2><p className="mt-3 text-sm text-orange-300" role="status">{feedback}</p>{saved && <div role="status" className="gym-feedback-enter mt-3 rounded-lg border border-emerald-700 bg-emerald-950/40 p-3 text-sm text-emerald-300">✓ Session saved to your dashboard</div>}{(running ? activeExercise.current : exercise) === "pushup" && <div className="rounded-lg bg-zinc-900 p-3 mt-3"><p className="text-xs text-zinc-400">Shoulder–hip–ankle angle</p><p className="font-bold">{bodyAngle === null ? "—" : Math.round(bodyAngle) + "°"}</p><p className="text-xs text-zinc-400">{bodyAngle === null ? "Full side view required for body alignment." : bodyAngle < 155 ? "Body line appears bent. Check your alignment." : "Body line appears approximately straight."}</p></div>}{cue && <p className="text-orange-300 text-sm mt-3" role="status">{cue}</p>}<p className="text-xs text-zinc-400 mt-3">Rep thresholds: bend ≤ {running ? effectiveThresholds.current.low : (calibrations[exercise]?.low??selected.low)}° · extend ≥ {running ? effectiveThresholds.current.high : (calibrations[exercise]?.high??selected.high)}°.</p><p className="text-xs text-zinc-400 mt-4">Angles are 2D estimates. Keep the camera side-on to reduce perspective error.</p></section>
      </div>
    </div>
    {status === "finished" && <section className="gym-card space-y-4 gym-feedback-enter"><h2>Session review</h2>
      <div className="grid sm:grid-cols-3 gap-3"><div className="rounded-xl bg-zinc-900 p-4"><p className="text-xs text-zinc-400">Movement rating</p><p className="gym-metric text-orange-400">{review.rating === null ? "—" : review.rating + "/100"}</p><p className="text-xs text-zinc-400">Range, completed movements and tracking quality</p></div><div className="rounded-xl bg-zinc-900 p-4"><p className="text-xs text-zinc-400">Average angle range</p><p className="text-xl font-bold">{review.range === null ? "—" : review.range + "°"}</p><p className="text-xs text-zinc-400">Bent {review.averageLow ?? "—"}° · Extended {review.averageHigh ?? "—"}°</p></div><div className="rounded-xl bg-zinc-900 p-4"><p className="text-xs text-zinc-400">Tracking coverage</p><p className="text-xl font-bold">{Math.round(review.coverage * 100)}%</p><p className="text-xs text-zinc-400">Average rep {review.averageDuration?.toFixed(1) ?? "—"} sec</p></div></div>
      <p className="text-sm text-zinc-300">{reps} detected reps · {sets.length} recorded sets · {partials} incomplete movements</p>
      <h3 className="font-semibold">Next session suggestions</h3><ul className="text-sm text-zinc-300 space-y-2 list-disc pl-5">
      {review.rating === null && <li>Complete a few clearly tracked repetitions to receive a rating.</li>}
      {review.coverage < .8 && <li>Improve lighting and reposition the camera so the tracked joints stay in frame.</li>}
      {partials > 0 && <li>Return to the starting position after reaching the movement threshold; incomplete movements were excluded from reps.</li>}
      {review.range !== null && review.range < sessionExercise.high - sessionExercise.low + 15 && <li>Use a comfortable, controlled range of motion. Stop if you experience pain.</li>}
      {completedSets < sessionTargetSets && <li>Build toward your selected set goal as your training allows.</li>}
      {review.rating !== null && review.coverage >= .8 && partials === 0 && <li>Keep the same camera position to compare tracking and movement range next time.</li>}
      </ul><p className="text-xs text-zinc-400">This is a movement-and-tracking rating based on measured angles, not a clinical or overall exercise-form assessment.</p>
    </section>}
    <details className="gym-card gym-disclosure space-y-4"><summary>Personal calibration &amp; exercise learning</summary>
      <p className="text-sm text-zinc-400">Start the camera in manual exercise mode. Calibrate your comfortable movement range, or record labeled motion examples to train your device-local recognition model.</p>
      <div className="flex flex-wrap gap-2"><button className="gym-secondary" disabled={status!=="active"||autoPending.current||calibrating||capturing||paused||!!currentSetReps||reps>0} onClick={startCalibration}>{calibrating?"Calibrating…":"Calibrate movement (8s)"}</button><button className="gym-secondary" disabled={running||!calibrations[exercise]} onClick={()=>setCalibrations(previous=>{const next={...previous};delete next[exercise];return next;})}>Reset calibration</button><button className="gym-secondary" disabled={status!=="active"||autoPending.current||calibrating||capturing||paused||!!currentSetReps} onClick={startCapture}>{capturing?"Recording example…":"Record exercise example (5s)"}</button><button className="gym-primary" disabled={running||examples.length<6} onClick={train}>Train recognition model</button></div>
      {autoPending.current && status==="active" && <button className="gym-secondary" onClick={()=>{autoPending.current=false;setDetected("Manual mode: "+exercises[activeExercise.current].label);tracker.current?.resetMovement();}}>Use selected exercise manually</button>}
      <div className="grid sm:grid-cols-3 gap-2">{Object.entries(exercises).map(([id,config])=><div key={id} className="bg-zinc-900 rounded-lg p-3 text-sm"><p className="font-semibold">{config.label}</p><p className="text-xs text-zinc-400">{examples.filter(example=>example.exercise===id).length} examples · {calibrations[id as Exercise]?"Calibrated":"Default range"}</p></div>)}</div>
      <button className="gym-secondary" disabled={!examples.length} onClick={exportLearning}>Export training data and model</button>
      <p className="text-sm text-zinc-400">{model.length} learned exercises. At least three examples per exercise and two exercise classes are required. Recognition uses normalized motion features and a trained prototype classifier. Uncertain movements remain unclassified.</p>
      {learningMessage&&<p className="text-sm text-orange-300" role="status">{learningMessage}</p>}
      <p className="text-xs text-zinc-400">Calibration, labeled motion features and ratings are stored in this browser for your account. Camera video is processed locally.</p>
    </details>
    <details className="gym-card gym-disclosure space-y-4"><summary>Form rating history</summary><label className="gym-field">Exercise<AnimatedSelect label="Exercise" value={historyExercise} onValueChange={selectedValue =>setHistoryExercise(selectedValue as Exercise)}>{Object.entries(exercises).map(([id,config])=><option key={id} value={id}>{config.label}</option>)}</AnimatedSelect></label>
      {history.filter(item=>item.exercise===historyExercise).length===0?<p className="text-sm text-zinc-400">Save a rated workout to see your progress here.</p>:<div className="space-y-3">{history.filter(item=>item.exercise===historyExercise).slice(-12).reverse().map((item)=><div key={item.date} className="grid grid-cols-[80px_1fr_55px] items-center gap-3 text-xs"><span>{new Date(item.date).toLocaleDateString()}</span><div className="h-5 bg-zinc-800 rounded overflow-hidden" title={item.reps+" reps · "+item.sets+" sets · "+item.range+"° range"}><div className="bg-orange-500 h-full rounded gym-progress-fill" style={{width:item.rating+"%"}}/></div><span className="font-semibold">{item.rating}/100</span></div>)}</div>}
    </details>
  </div>;
}

