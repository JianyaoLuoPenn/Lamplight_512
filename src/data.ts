import { TABLE_POSITIONS } from "./fisher.ts";
import { PENN_MAJORS } from "./penn-majors.ts";

export const LIBRARIES = ["Fisher Fine Arts Library", "Van Pelt Library", "Biotech Commons"];
export const SUBJECTS = [
  "Computer Science",
  "Mathematics",
  "Biology",
  "Bioengineering",
  "Business",
  "Psychology",
  "Literature",
  "Languages",
  "Other",
];
export const MODES = [
  "Silent",
  "Very Quiet",
  "Quiet Study",
  "Light Discussion",
  "Active Discussion",
] as const;
export const MODE_DESCRIPTIONS = [
  "Just the sound of turning pages. No conversation.",
  "A brief whisper if needed, then back to the books.",
  "Quiet study with occasional short conversations.",
  "Frequent low-volume discussion and sharing ideas are welcome.",
  "Regular discussion and collaborative study are welcome.",
];
export const SUBJECT_COLORS = [
  "#528b79",
  "#7e83af",
  "#89a366",
  "#b97d50",
  "#b9a15c",
  "#ac7b91",
  "#a45f50",
  "#629da2",
  "#929485",
];

export const SCHOOLS = [
  {id: "arts-sciences", name: "Arts & Sciences", color: "#B49AE7", schools: ["School of Arts & Sciences"]},
  {id: "engineering", name: "Engineering", color: "#5A9FF0", schools: ["School of Engineering and Applied Science"]},
  {id: "health-medicine", name: "Health & Medicine", color: "#6FC5A5", schools: ["Perelman School of Medicine", "School of Nursing", "School of Dental Medicine", "School of Veterinary Medicine"]},
  {id: "business", name: "Business", color: "#E5BD63", schools: ["The Wharton School"]},
  {id: "education-social-policy", name: "Education & Social Policy", color: "#E59479", schools: ["Graduate School of Education", "School of Social Policy & Practice"]},
  {id: "law", name: "Law", color: "#DD86BA", schools: ["Carey Law School"]},
  {id: "design-architecture", name: "Design & Architecture", color: "#7ACCE0", schools: ["Weitzman School of Design"]},
  {id: "communication-media", name: "Communication & Media", color: "#C2CD79", schools: ["Annenberg School for Communication"]},
];
export const FLOORS = [{id: 0, label: "Ground Floor"}, ...[1,2,3,4].map(id => ({id,label: `${id}F`}))];
const SCHOOL_MAJORS: Record<string, readonly string[]> = {
  "engineering": ["computer science", "computer engineering", "engineering", "electrical engineering", "mechanical engineering", "bioengineering", "chemical engineering", "materials science", "systems engineering", "data science"],
  "health-medicine": ["medicine", "nursing", "dentistry", "dental medicine", "veterinary medicine", "public health"],
  "business": ["business", "finance", "accounting", "marketing", "management", "business analytics", "entrepreneurship"],
  "education-social-policy": ["education", "social work", "social policy", "teaching", "higher education"],
  "law": ["law", "legal studies", "juris doctor"],
  "design-architecture": ["architecture", "design", "urban design", "landscape architecture", "city planning", "fine arts"],
  "communication-media": ["communication", "communications", "media studies", "journalism"],
  "arts-sciences": ["mathematics", "math", "biology", "chemistry", "physics", "psychology", "literature", "english", "history", "economics", "political science", "sociology", "philosophy", "languages", "linguistics", "neuroscience", "anthropology"],
};

const SCHOOL_HUES: Record<string, number> = {
  "arts-sciences": 267,
  engineering: 214,
  "health-medicine": 151,
  business: 43,
  "education-social-policy": 17,
  law: 324,
  "design-architecture": 189,
  "communication-media": 67,
};

const MAJOR_ALIASES: Record<string, readonly string[]> = {
  "computer science": ["comp sci", "compsci", "cs", "computer sciences"],
  "computer engineering": ["comp eng", "computer eng", "ce"],
  "electrical engineering": ["electrical eng", "ee"],
  "bioengineering": ["bio engineering", "bioeng"],
  "data science": ["data sci"],
  "mathematics": ["math", "maths"],
  "communication": ["communications", "comm", "comms"],
  "dental medicine": ["dentistry", "dental"],
  "veterinary medicine": ["vet med", "veterinary med"],
  "higher education": ["higher ed", "higher educ", "higher education administration"],
  "education": ["educ"],
  "social work": ["sw"],
  "public health": ["pub health"],
  "political science": ["poli sci", "polisci", "political sci", "political sciences"],
  "psychology": ["psych"],
  "biology": ["bio", "biological sciences"],
  "chemistry": ["chem"],
  "economics": ["econ"],
  "neuroscience": ["neuro", "neurosciences"],
  "business": ["business administration", "business admin"],
  "urban design": ["urban des"],
  "city planning": ["urban planning"],
  "landscape architecture": ["landscape arch"],
  "architecture": ["arch"],
  "legal studies": ["legal study"],
  "juris doctor": ["jd", "j d"],
  "cognitive science": ["cog sci", "cogsci", "cogs"],
  "chemical engineering": ["chemical eng", "chem eng", "chemical and biomolecular engineering"],
  "materials science": ["materials sci", "material science", "materials science and engineering"],
  "mechanical engineering": ["mechanical eng", "mech eng", "me", "mechanical engineering and applied mechanics"],
  "systems engineering": ["systems science and engineering", "systems eng"],
};

// Explicit aliases avoid fuzzy matches that could merge distinct disciplines.
export function normalizeMajor(major: string): string {
  const value = major.normalize("NFKC").trim().toLowerCase()
    .replace(/[._-]/g, " ").replace(/\s+/g, " ").trim();
  return Object.entries(MAJOR_ALIASES).find(([canonical, aliases]) =>
    canonical === value || aliases.includes(value))?.[0] ?? value;
}

export function schoolForMajor(major: string): string {
  const value = normalizeMajor(major);
  return Object.entries(SCHOOL_MAJORS).find(([, majors]) => majors.some(entry => normalizeMajor(entry) === value))?.[0]
    ?? PENN_MAJORS.find(entry => normalizeMajor(entry.name) === value)?.schoolGroupId ?? "";
}

export function suggestPennMajors(query:string, schoolId="") {
  const value = normalizeMajor(query);
  if (!value) return [];
  return PENN_MAJORS.map(major => {
    const name = normalizeMajor(major.name);
    const code = major.code?.toLowerCase() ?? "";
    const rank = name===value || code===value ? 0 : name.startsWith(value) || code.startsWith(value) ? 1 : name.includes(value) ? 2 : 3;
    return {major,rank};
  }).filter(entry => entry.rank < 3)
    .sort((a,b) => a.rank-b.rank || Number(b.major.schoolGroupId===schoolId)-Number(a.major.schoolGroupId===schoolId) || a.major.name.localeCompare(b.major.name))
    .slice(0,8).map(entry => entry.major);
}

export function academicLampColor(schoolId: string, major = ""): string | undefined {
  const school = SCHOOLS.find((entry) => entry.id === schoolId);
  const normalized = normalizeMajor(major);
  if (!school || !normalized || normalized === "other") return school?.color;

  const majors = SCHOOL_MAJORS[schoolId] ?? [];
  const knownIndex = majors.findIndex(entry => normalizeMajor(entry) === normalized);
  const hash = Array.from(normalized).reduce((n, char) => (Math.imul(n, 31) + char.codePointAt(0)!) >>> 0, 0);
  const shade = knownIndex < 0 ? hash % 16 : knownIndex;
  const lightness = [68, 47, 58, 76][shade % 4];
  const saturation = [84, 64, 94, 52][Math.floor(shade / 4) % 4];
  return `hsl(${SCHOOL_HUES[schoolId]} ${saturation}% ${lightness}%)`;
}

export type Preferences = {
  library: string;
  schoolGroupId: string;
  major: string;
  currentCourse: string;
  studyModeLevel: number;
  maxGroupSize: number;
  mode: number;
  subjects: string[];
  social: boolean;
  group: boolean;
};
export type Place = {
  id: string;
  kind: "partner" | "seat" | "unavailable";
  x: number; y: number;
  mode: number; subject: string; area: string;
  group: boolean; social: boolean; verified: boolean;
  schoolGroupId: string; major: string; currentCourse: string; studyModeLevel: number;
  groupId?: string; members?: number; capacity?: number; availableSeats?: number;
  affiliation?: string; isOwn?: boolean; joinable?: boolean; fullReason?: string;
  occupants?: { id: string; schoolGroupId: string; major: string; currentCourse?: string; studyModeLevel: number; social: boolean }[];
};
export function lampBrightness(level: number) {
  return [0.3, 0.46, 0.64, 0.82, 1][Math.max(0, Math.min(4, Math.round(level) - 1))];
}
export function tableLampAppearance(place: Pick<Place, "occupants">) {
  const people = place.occupants ?? [];
  if (!people.length) return null;
  return {
    colors: [...new Set(people.map(person => academicLampColor(person.schoolGroupId, person.major) ?? "#3f6d50"))],
    level: Math.round(people.reduce((sum, person) => sum + person.studyModeLevel, 0) / people.length),
  };
}

export function tableMatchesMajor(place: Place, preferences: Preferences) {
  const major = normalizeMajor(preferences.major);
  return !!major && (place.occupants ?? []).some(person =>
    person.schoolGroupId === preferences.schoolGroupId && normalizeMajor(person.major) === major);
}

export function floorSummary(places: Place[]) {
  return {
    emptySeats: places.reduce((sum, place) => sum + (place.kind === "seat" || place.joinable ? place.availableSeats ?? 0 : 0), 0),
    socialTables: places.filter(place => place.kind === "partner" && place.joinable && place.social).length,
  };
}
export function getPlaces(floor: number, library: string): Place[] {
  if (!FLOORS.some(f => f.id === floor)) return [];
  const offset = Math.max(0, LIBRARIES.indexOf(library));
  // Simulated table positions and occupancy, never live library availability.
  const coordinates = TABLE_POSITIONS[floor] ?? [];
  const partnerCount = [6,6,8,5,6][floor];
  return coordinates.map(({x,y,area},i) => {
    const mode = (i + floor + offset) % MODES.length;
    const major = SUBJECTS[(i * 2 + floor + offset) % SUBJECTS.length];
    return {id: `${offset}-${floor}-${i}`,kind: i < partnerCount ? "partner" : "seat",x,y,mode,studyModeLevel:mode+1,subject:major,major,schoolGroupId:schoolForMajor(major),currentCourse:["CIS 1200","MATH 1400","BIO 1010"][i%3],area,capacity:i % 5 === 4 ? 6 : 4,group:true,social:false,verified:true};
  });
}
export function matchReason(a: number, b: number) {
  const difference = Math.abs(a-b);
  return difference===0 ? "Excellent Match" : difference===1 ? "Good Match" : difference===2 ? "Different Preferences" : "Poor Match";
}
export function isCompatible(place: Place, preferences: Preferences) {
  return place.kind === "partner" && Math.abs(place.studyModeLevel-preferences.studyModeLevel)<=1;
}

// A deliberately simulated corridor route, not indoor positioning.
export function routePoint(progress: number, place: Place) {
  const points = [
    [50, 94],
    [50, 90],
    [58, 90],
    [58, place.y + 7],
    [place.x, place.y + 7],
    [place.x, place.y],
  ];
  const segment = Math.min(points.length - 2, Math.floor((progress / 100) * (points.length - 1)));
  const local = Math.min(1, (progress / 100) * (points.length - 1) - segment);
  return {
    x: points[segment][0] + (points[segment + 1][0] - points[segment][0]) * local,
    y: points[segment][1] + (points[segment + 1][1] - points[segment][1]) * local,
  };
}
