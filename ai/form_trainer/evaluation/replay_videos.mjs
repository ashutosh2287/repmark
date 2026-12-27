// Offline replay of the website's fast MoveNet mode on the supplied 16:9 clips.
// node --experimental-transform-types ai/form_trainer/evaluation/replay_videos.mjs PACKAGE_DIR MODEL_JSON
import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createRequire } from "node:module";
import { RepTracker, jointAngle } from "../../../src/lib/rep-tracking.ts";

const require = createRequire(import.meta.url);
const tf = require("@tensorflow/tfjs");
const wasm = require("@tensorflow/tfjs-backend-wasm");
const pose = require("@tensorflow-models/pose-detection");
const [folder, manifest] = process.argv.slice(2);
const graph = JSON.parse(await fs.readFile(manifest, "utf8"));
const shards = [];
for (const group of graph.weightsManifest) {
  for (const name of group.paths) shards.push(await fs.readFile(path.join(path.dirname(manifest), name)));
}
const modelUrl = tf.io.fromMemory({
  modelTopology: graph.modelTopology,
  weightSpecs: graph.weightsManifest.flatMap(g => g.weights),
  weightData: Uint8Array.from(Buffer.concat(shards)).buffer,
});
wasm.setThreadsCount(1);
await tf.setBackend("wasm");
const width = 384, height = 216, fps = 15;
async function replay(file) {
  const detector = await pose.createDetector(pose.SupportedModels.MoveNet, {
    modelType: pose.movenet.modelType.SINGLEPOSE_LIGHTNING, enableSmoothing: true, modelUrl,
  });
  const tracker = new RepTracker({low: 105, high: 150});
  const decoded = spawn("ffmpeg", ["-nostdin", "-v", "error", "-xerror", "-i", file,
    "-an", "-vf", `fps=${fps},scale=${width}:${height}`, "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"],
    {stdio: ["ignore", "pipe", "inherit"], windowsHide: true});
  const done = once(decoded, "close");
  const frame = Buffer.alloc(width * height * 3);
  const frames = [];
  let filled = 0, side, lastTracked = 0, count = 0, trackedFrames = 0;
  try {
    for await (const chunk of decoded.stdout) {
      let offset = 0;
      while (offset < chunk.length) {
        const used = chunk.copy(frame, filled, offset, offset + frame.length - filled);
        offset += used;
        filled += used;
        if (filled !== frame.length) continue;
        filled = 0;
        const ms = Math.round(frames.length * 1000 / fps);
        const image = tf.tensor3d(new Uint8Array(frame), [height,width,3], "int32");
        let detection;
        try { [detection] = await detector.estimatePoses(image, {}, ms); }
        finally { image.dispose(); }
        const points = detection?.keypoints ?? [];
        frames.push({ms, points: Array.from({length:17}, (_, i) =>
          points[i] ? [points[i].x, points[i].y, points[i].score] : [0,0,0])});
        const options = [[5,7,9],[6,8,10]].map((ids, index) => ({
          index, joints: ids.map(i => points[i]), score: Math.min(...ids.map(i => points[i]?.score ?? 0)),
        })).filter(c => c.score >= .35).sort((a,b) => b.score-a.score);
        const tracked = options.find(c => c.index === side && c.score >= options[0].score-.15) ?? options[0];
        if (!tracked) {
          if (ms-lastTracked > 1000) { tracker.resetMovement(); side = undefined; }
          continue;
        }
        const angle = jointAngle(...tracked.joints);
        if (angle === null) continue;
        if (side !== undefined && tracked.index !== side) tracker.resetMovement();
        side = tracked.index;
        lastTracked = ms;
        trackedFrames++;
        if (tracker.update({angle,time:ms,confidence:tracked.score}).rep) count++;
      }
    }
    const [code] = await done;
    if (code !== 0 || filled || !frames.length) throw new Error("Incomplete video decode");
    return {clip:path.basename(file), tracker_count:count, trackedFrames, frames};
  } finally { decoded.kill(); detector.dispose(); }
}
const dir = path.join(folder, "form/videos");
const results = [];
for (const name of (await fs.readdir(dir)).filter(n => n.endsWith(".mp4")).sort()) {
  results.push(await replay(path.join(dir, name)));
  console.log("Replayed", name);
}
await fs.writeFile(path.join(folder,"pose_replay.json"), JSON.stringify(results));
