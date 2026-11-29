import { skillScore } from "../ai/progression.ts";
import type { Weights } from "../ai/coaching.ts";

self.onmessage = ({ data }: MessageEvent<{ weights: Weights; points: number }>) => {
  self.postMessage(skillScore(data.weights, data.points));
};
