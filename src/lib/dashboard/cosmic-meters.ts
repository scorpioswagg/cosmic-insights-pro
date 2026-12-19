import type { BirthInput, BodyName, BodyPosition, ChartCalculation } from "@/lib/astrology/types";
import { normalizeDeg } from "@/lib/astrology/zodiac";

export const METER_METHOD = "Method v1: start at 50. Compare current Sun–Pluto positions with each topic's natal planets. Use conjunction, sextile, square, trine, and opposition within a 3° orb. Trines add 8, sextiles add 6, squares subtract 8, oppositions subtract 6. Conjunctions add 6 for Sun, Venus, or Jupiter; subtract 6 for Saturn, Neptune, or Pluto; otherwise add 0. Multiply each contribution by (1 − orb/3), average across the topic's natal planets, then round and limit to 0–100. Higher means relatively more ease, not more energy or better outcomes. No matching aspects means a neutral 50. Unknown birth time excludes the uncertain natal Moon; Moon-only indicators are unavailable. Houses and angles are not used in scoring.";

export const METER_TOPICS: { id: string; label: string; targets: BodyName[]; prompt: string }[] = [
  { id: "emotion", label: "Emotional Energy", targets: ["Moon"], prompt: "Possible emotional themes today: name a feeling without judging it." },
  { id: "vitality", label: "Physical Vitality", targets: ["Sun", "Mars"], prompt: "Reflect on your preferred pace; this does not measure health or physical capacity." },
  { id: "focus", label: "Mental Focus", targets: ["Mercury"], prompt: "Choose one task and notice what supports your attention." },
  { id: "creativity", label: "Creativity", targets: ["Venus", "Neptune"], prompt: "Make room for an experiment without needing a perfect result." },
  { id: "communication", label: "Communication", targets: ["Mercury", "Venus"], prompt: "Try a clear question instead of assuming someone else's meaning." },
  { id: "relationships", label: "Relationship Harmony", targets: ["Venus", "Moon"], prompt: "Reflect on mutual needs; this score cannot predict another person's behavior." },
  { id: "social", label: "Social Energy", targets: ["Venus", "Jupiter"], prompt: "Consider the balance between connection and personal space." },
  { id: "career", label: "Career Momentum", targets: ["Sun", "Saturn"], prompt: "Choose a practical next step, not a promised career outcome." },
  { id: "intuition", label: "Intuition and Reflection", targets: ["Moon", "Neptune"], prompt: "Write down an impression, then distinguish it from verified facts." },
  { id: "growth", label: "Personal Growth", targets: ["Jupiter", "Saturn"], prompt: "Pair an expansive idea with a realistic commitment." },
  { id: "confidence", label: "Confidence", targets: ["Sun", "Mars", "Jupiter"], prompt: "Practice agency with one manageable choice." },
  { id: "rest", label: "Rest and Reflection", targets: ["Moon", "Saturn"], prompt: "Give yourself permission to pause; this is not a sleep or wellness assessment." },
];
export interface MeterEvidence { description: string; contribution: number }
export interface CosmicMeter { id: string; label: string; score: number | null; tone: string; prompt: string; evidence: MeterEvidence[]; natalEvidence: string[]; uncertainty: string | null }
const ASPECTS = [ { angle: 0, name: "conjunction", weight: 0 }, { angle: 60, name: "sextile", weight: 6 }, { angle: 90, name: "square", weight: -8 }, { angle: 120, name: "trine", weight: 8 }, { angle: 180, name: "opposition", weight: -6 } ];
export function buildCosmicMeters(chart: ChartCalculation, transits: BodyPosition[]): CosmicMeter[] {
  return METER_TOPICS.map(topic => {
    const targets = chart.bodies.filter(b => topic.targets.includes(b.name) && !(chart.input.timeUnknown && b.name === "Moon") && Number.isFinite(b.longitude));
    const evidence: MeterEvidence[] = [];
    for (const natal of targets) for (const transit of transits) {
      if (!["Sun", "Moon", "Mercury", "Venus", "Mars", "Jupiter", "Saturn", "Uranus", "Neptune", "Pluto"].includes(transit.name) || !Number.isFinite(transit.longitude)) continue;
      const difference = normalizeDeg(transit.longitude - natal.longitude);
      const separation = Math.min(difference, 360 - difference);
      const aspect = ASPECTS.find(a => Math.abs(separation - a.angle) < 3);
      if (!aspect) continue;
      const orb = Math.abs(separation - aspect.angle);
      const weight = aspect.angle === 0 ? (["Sun", "Venus", "Jupiter"].includes(transit.name) ? 6 : ["Saturn", "Neptune", "Pluto"].includes(transit.name) ? -6 : 0) : aspect.weight;
      evidence.push({ description: `Transiting ${transit.name} ${transit.sign} ${transit.signDegree.toFixed(1)}° ${aspect.name} natal ${natal.name} ${natal.sign} ${natal.signDegree.toFixed(1)}° · orb ${orb.toFixed(2)}°`, contribution: weight * (1 - orb / 3) / targets.length });
    }
    const score = targets.length && transits.length ? Math.max(0, Math.min(100, Math.round(50 + evidence.reduce((s, e) => s + e.contribution, 0)))) : null;
    return { ...topic, score, tone: score === null ? "Unavailable" : score >= 56 ? "More ease" : score <= 44 ? "More tension" : "Mixed / neutral", evidence, natalEvidence: targets.map(b => `Natal ${b.name} in ${b.sign} ${b.signDegree.toFixed(1)}°`), uncertainty: chart.input.timeUnknown && topic.targets.includes("Moon") ? "Birth time unknown: the uncertain natal Moon is excluded. Remaining natal positions are noon estimates." : null };
  });
}
export function moonPhase(bodies: BodyPosition[]) {
  const sun = bodies.find(b => b.name === "Sun");
  const moon = bodies.find(b => b.name === "Moon");
  if (!sun || !moon) return null;
  const angle = normalizeDeg(moon.longitude - sun.longitude);
  const names = ["New Moon", "Waxing Crescent", "First Quarter", "Waxing Gibbous", "Full Moon", "Waning Gibbous", "Last Quarter", "Waning Crescent"];
  return { name: names[Math.floor((angle + 22.5) / 45) % 8], illumination: Math.round((1 - Math.cos(angle * Math.PI / 180)) * 50) };
}

/** Use the actual instant, independent of browser or birthplace wall-clock time. */
export function currentSkyInput(profile: BirthInput, now: Date): BirthInput {
  const iso = now.toISOString();
  return { ...profile, name: "Current Sky", date: iso.slice(0, 10), time: iso.slice(11, 16), timezone: "UTC", tzOffsetHours: 0, timeUnknown: false };
}
