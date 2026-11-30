// The simulated in-memory world (createWorld/worldReducer, demo students) was
// removed: all members, seats and timers now come from Supabase. This module
// keeps only scene names, default preferences and time formatting.
import { LIBRARIES, type Preferences } from "./data.ts";

export type Scene =
  | "entrance"
  | "signin"
  | "nickname"
  | "reception"
  | "lamp"
  | "map"
  | "navigation"
  | "matched"
  | "study"
  | "completed";

export const defaultPreferences = (): Preferences => ({
  library: LIBRARIES[0],
  schoolGroupId: "",
  major: "",
  currentCourse: "",
  studyModeLevel: 3,
  maxGroupSize: 4,
  mode: 2,
  subjects: [],
  social: true,
  group: true,
});

export function formatStudyTime(milliseconds: number) {
  const minutes = Math.floor(Math.max(0, milliseconds) / 60_000);
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export function formatStudyDuration(milliseconds: number) {
  const seconds = Math.floor(Math.max(0, milliseconds) / 1000);
  return `${formatStudyTime(milliseconds)}:${String(seconds % 60).padStart(2, "0")}`;
}
