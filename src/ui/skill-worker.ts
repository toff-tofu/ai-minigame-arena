import { skillReport } from "../ai/progression.ts";
import type { Weights } from "../ai/coaching.ts";

self.onmessage = ({ data }: MessageEvent<{ weights: Weights; points: number }>) => {
  self.postMessage(skillReport(data.weights, data.points));
};
