"use client";

import { useEffect, useRef, useState } from "react";
import * as poseDetection from "@tensorflow-models/pose-detection";

// TFJS core + backends
import * as tf from "@tensorflow/tfjs-core";
import "@tensorflow/tfjs-backend-webgl";
import "@tensorflow/tfjs-backend-cpu";

type KP = { x: number; y: number; score?: number };
type Frame = Record<string, KP>;

function angle(a: KP, b: KP, c: KP) {
  const ab = { x: a.x - b.x, y: a.y - b.y };
  const cb = { x: c.x - b.x, y: c.y - b.y };
  const dot = ab.x * cb.x + ab.y * cb.y;
  const mag = Math.hypot(ab.x, ab.y) * Math.hypot(cb.x, cb.y);
  return Math.acos(Math.min(1, Math.max(-1, dot / (mag || 1)))) * 180 / Math.PI;
}

function squatHeuristics(p: Frame) {
  // Minimal cues to start; refine later
  const hip = angle(p.shoulder, p.hip, p.knee);
  const spine = angle(p.hip, p.shoulder, p.ear ?? p.nose);

  const depthOk = hip < 60;
  const spineFlexion = Math.max(0, 180 - spine);

  const cues: string[] = [];
  if (!depthOk) cues.push("Aim for hip crease near/below knee. Control descent.");
  if (spineFlexion > 20) cues.push("Brace core, keep chest up, neutral spine.");

  const formScore = Math.max(0, 1 - spineFlexion / 90);
  return { cues, formScore: Number(formScore.toFixed(2)) };
}

export default function PoseCanvas() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [cues, setCues] = useState<string[]>([]);
  const [score, setScore] = useState<number>(0);

  useEffect(() => {
    let detector: poseDetection.PoseDetector | null = null;
    let raf = 0;
    let stream: MediaStream | null = null;
    let mounted = true;

    (async () => {
      try {
        // 0) Init TFJS backend (prefer WebGL; fallback to CPU)
        await tf.setBackend("webgl").catch(() => tf.setBackend("cpu"));
        await tf.ready();

        // 1) Get camera ONCE
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user" }, // use "environment" for rear camera on phones
          audio: false,
        });
        if (!mounted || !videoRef.current) return;
        const video = videoRef.current;

        if (!video.srcObject) video.srcObject = stream;

        // 2) Wait for metadata BEFORE play() to avoid AbortError
        await new Promise<void>((resolve) => {
          if (video.readyState >= 1) return resolve(); // HAVE_METADATA
          video.onloadedmetadata = () => resolve();
        });

        // 3) Now play (may require a user click on some browsers)
        try {
          await video.play();
        } catch (e) {
          console.warn("Video play() blocked; click the page then retry.", e);
        }

        // 4) Create detector with correct MoveNet enum
        detector = await poseDetection.createDetector(
          poseDetection.SupportedModels.MoveNet,
          {
            modelType: poseDetection.movenet.modelType.SINGLEPOSE_LIGHTNING,
            enableSmoothing: true,
          }
        );

        // 5) Render loop
        const loop = async () => {
          if (!mounted || !videoRef.current || !canvasRef.current || !detector) return;

          const video = videoRef.current;
          const canvas = canvasRef.current;
          const ctx = canvas.getContext("2d")!;

          const poses = await detector.estimatePoses(video);

          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

          if (poses[0]) {
            const kp = poses[0].keypoints.reduce<Frame>((acc, k) => {
              if (!k.name) return acc;
              acc[k.name] = {
                x: k.x / canvas.width,
                y: k.y / canvas.height,
                score: k.score,
              };
              return acc;
            }, {});
            const { cues, formScore } = squatHeuristics({
              hip: kp["left_hip"] || kp["right_hip"],
              knee: kp["left_knee"] || kp["right_knee"],
              ankle: kp["left_ankle"] || kp["right_ankle"],
              shoulder: kp["left_shoulder"] || kp["right_shoulder"],
              ear: kp["left_ear"] || kp["right_ear"],
              nose: kp["nose"],
            });
            setCues(cues);
            setScore(formScore);
          }

          raf = requestAnimationFrame(loop);
        };

        raf = requestAnimationFrame(loop);
      } catch (err) {
        console.error(err);
      }
    })();

    // Cleanup on unmount
    return () => {
      mounted = false;
      if (raf) cancelAnimationFrame(raf);
      if (stream) stream.getTracks().forEach((t) => t.stop());
      detector?.dispose();
    };
  }, []);

  return (
    <div className="grid gap-3">
      <canvas ref={canvasRef} className="w-full rounded-xl shadow" />
      <video ref={videoRef} className="hidden" />
      <div className="p-3 rounded-xl bg-gray-900 text-sm">
        <div className="font-semibold">Form score: {score}</div>
        <ul className="list-disc pl-5">
          {cues.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
