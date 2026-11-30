import { getPlaces, LIBRARIES, FLOORS, type Place, type Preferences } from "./data.ts";

export type Scene =
  | "entrance"
  | "reception"
  | "lamp"
  | "map"
  | "waiting"
  | "navigation"
  | "matched"
  | "study"
  | "completed";
export type RequestStatus =
  | "pending"
  | "approved"
  | "connecting"
  | "arrived"
  | "declined"
  | "canceled";
export type DemoStudent = {
  id: string;
  name: string;
  verified: boolean;
  preferences: Preferences;
  scene: Scene;
  floor: number;
  destination: Place | null;
  sessionId: string | null;
  requestId: string | null;
  startedAt: number | null;
  groupStartedAt: number | null;
  phaseAt: number | null;
  noticeUntil: number | null;
  lampLitAt: number | null;
  exitingAt: number | null;
  exitIntent: "change" | "finish" | null;
  lastSession: { durationMs: number; schoolGroupId: string; major: string; area: string; endedAt: number } | null;
  toast: { text: string; until: number } | null;
};
export type StudyGroup = {
  id: string;
  library: string;
  floor: number;
  place: Place;
  leaderId: string | null;
  memberIds: string[];
  capacity: number;
  open: boolean;
  mode: number;
  subject: string;
  social: boolean;
  creatorSchoolGroupId: string;
  studyModeLevel: number;
  major: string;
  currentCourse: string;
};
export type JoinRequest = {
  id: string;
  groupId: string;
  requesterId: string;
  status: RequestStatus;
  createdAt: number;
  approvedAt: number | null;
};
export type World = {
  activeId: string;
  students: Record<string, DemoStudent>;
  groups: Record<string, StudyGroup>;
  requests: Record<string, JoinRequest>;
  sequence: number;
  now: number;
};
export type Action =
  | { type: "GO"; scene: Scene; actorId: string }
  | { type: "PREFERENCES"; preferences: Preferences; actorId: string }
  | { type: "FLOOR"; floor: number; actorId: string }
  | { type: "LIGHT"; actorId: string; now: number }
  | { type: "NAVIGATE_SEAT"; place: Place }
  | { type: "JOIN_GROUP"; groupId: string }
  | { type: "REQUEST"; groupId: string }
  | { type: "CANCEL_REQUEST" }
  | { type: "EXPLORE" }
  | { type: "DECIDE"; requestId: string; approve: boolean }
  | { type: "CANCEL_NAVIGATION" }
  | { type: "ARRIVE" }
  | { type: "RETURN_TO_STUDY" }
  | { type: "SWAP_TABLE"; placeId: string; floor: number; now: number }
  | { type: "TICK"; now: number }
  | { type: "EXIT"; now: number }
  | { type: "CHANGE_TABLE"; now: number }
  | { type: "END_STUDY"; now: number }
  | { type: "SWITCH"; actorId: string }
  | { type: "EXPLORE_AS_VISITOR" }
  | { type: "SIMULATE_REQUEST" };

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
function newStudent(id: string, name: string, preferences = defaultPreferences()): DemoStudent {
  return {
    id,
    name,
    verified: true,
    preferences,
    scene: "map",
    floor: 1,
    destination: null,
    sessionId: null,
    requestId: null,
    startedAt: null,
    groupStartedAt: null,
    phaseAt: null,
    noticeUntil: null,
    lampLitAt: null,
    exitingAt: null,
    exitIntent: null,
    lastSession: null,
    toast: null,
  };
}
export function createWorld(now = Date.now()): World {
  const world: World = {
    activeId: "you",
    students: {
      you: { ...newStudent("you", "Your student"), scene: "entrance" },
      visitor: newStudent("visitor", "Another student"),
    },
    groups: {},
    requests: {},
    sequence: 1,
    now,
  };
  for (const library of LIBRARIES)
    for (const {id: floor} of FLOORS) {
      for (const [placeIndex, place] of getPlaces(floor, library).filter((p) => p.kind === "partner").entries()) {
        const id = `group-${place.id}`;
        const memberIds = Array.from(
          { length: placeIndex === 2 ? 4 : 2 },
          (_, i) => `${id}-${i === 0 ? "leader" : `member-${i}`}`,
        );
        world.groups[id] = {
          id,
          library,
          floor,
          place,
          leaderId: memberIds[0],
          memberIds,
          capacity: place.capacity ?? 4,
          open: true,
          mode: place.mode,
          subject: place.subject,
          social: placeIndex % 2 === 0,
          creatorSchoolGroupId: place.schoolGroupId,
          studyModeLevel: place.studyModeLevel,
          major: place.major,
          currentCourse: place.currentCourse,
        };
        const startedAt = now - (24 + floor * 7) * 60_000;
        memberIds.forEach((memberId, i) => {
          world.students[memberId] = {
            ...newStudent(memberId, i === 0 ? "Group Leader" : "Group Member", {
              ...defaultPreferences(),
              library,
              schoolGroupId: place.schoolGroupId,
              major: place.major,
              currentCourse: place.currentCourse,
              studyModeLevel: place.studyModeLevel,
              mode: place.mode,
              maxGroupSize: placeIndex === 3 && i === 1 ? 2 : 4,
              subjects: [place.subject],
              social: placeIndex % 2 === 0,
              group: true,
            }),
            scene: "study",
            floor,
            sessionId: id,
            startedAt,
            groupStartedAt: startedAt,
          };
        });
      }
    }
  return world;
}
export function seatsRemaining(_world: World, group: StudyGroup) {
  return Math.max(0, group.capacity - group.memberIds.length);
}
export function joinEligibility(world: World, group: StudyGroup, studentId: string, swapping = false): {allowed: boolean; reason: string; availableSeats: number} {
  const availableSeats = seatsRemaining(world, group);
  const result = (reason: string) => ({allowed: !reason, reason, availableSeats});
  const student = world.students[studentId];
  if (group.memberIds.includes(studentId)) return result("Already joined");
  if (!student) return result("Student unavailable");
  if (student.sessionId && !swapping) return result("Already joined another group");
  if (!group.open) return result("Group is closed");
  if (student.preferences.maxGroupSize === 1) return result("Just Me");
  if (availableSeats === 0) return result("No seats available");
  if (group.library !== student.preferences.library) return result("Choose this library first");
  return result("");
}
export function floorPlaces(world: World, library: string, floor: number): Place[] {
  const student=world.students[world.activeId];
  const swapping=student.scene==="map" && student.startedAt!==null && !!student.sessionId;
  return getPlaces(floor, library).map(place => {
    const group = Object.values(world.groups).find(g => g.place.id===place.id && g.library===library && g.floor===floor);
    if (!group) return {...place,kind:"seat",members:0,capacity:place.capacity ?? 4,availableSeats:place.capacity ?? 4,joinable:!student.sessionId || swapping,occupants:[]};
    const eligibility = joinEligibility(world,group,world.activeId,swapping);
    const fullReason = seatsRemaining(world,group)===0 ? "No seats available" : !group.open ? "Group is closed" : undefined;
    const occupants = group.memberIds.map(id => {
      const p = world.students[id]?.preferences;
      return {id,schoolGroupId:p?.schoolGroupId ?? group.creatorSchoolGroupId,major:p?.major ?? group.major,currentCourse:p?.currentCourse ?? group.currentCourse,studyModeLevel:p?.studyModeLevel ?? group.studyModeLevel,social:p?.social ?? false};
    });
    return {...place,kind:group.open?"partner":"unavailable",groupId:group.id,mode:group.mode,studyModeLevel:group.studyModeLevel,schoolGroupId:group.creatorSchoolGroupId,major:group.major,currentCourse:group.currentCourse,subject:group.subject,social:occupants.some(person => person.social),group:group.open,members:group.memberIds.length,capacity:group.capacity,availableSeats:eligibility.availableSeats,affiliation:"University of Pennsylvania",isOwn:group.memberIds.includes(world.activeId),joinable:eligibility.allowed,fullReason:fullReason ?? (!eligibility.allowed && !group.memberIds.includes(world.activeId) ? eligibility.reason : undefined),occupants};
  });
}
export function contextGroup(world: World, student: DemoStudent) {
  const request = student.requestId ? world.requests[student.requestId] : undefined;
  const id = student.sessionId ?? request?.groupId ?? student.destination?.groupId;
  return id ? world.groups[id] : undefined;
}
export function pendingRequests(world: World, group: StudyGroup | undefined) {
  return group
    ? Object.values(world.requests).filter((r) => r.groupId === group.id && r.status === "pending")
    : [];
}
function cloneWorld(world: World): World {
  return {
    ...world,
    students: Object.fromEntries(Object.entries(world.students).map(([id, s]) => [id, { ...s }])),
    groups: Object.fromEntries(
      Object.entries(world.groups).map(([id, g]) => [id, { ...g, memberIds: [...g.memberIds] }]),
    ),
    requests: Object.fromEntries(Object.entries(world.requests).map(([id, r]) => [id, { ...r }])),
  };
}
function joinGroup(world: World, student: DemoStudent, group: StudyGroup) {
  if (student.scene !== "map") return;
  const alreadyJoined = student.sessionId === group.id && group.memberIds.includes(student.id);
  if (!alreadyJoined && !joinEligibility(world,group,student.id).allowed) return;
  if (!alreadyJoined) group.memberIds.push(student.id);
  student.sessionId=group.id;
  student.requestId=null;
  student.destination={...group.place,kind:"partner",groupId:group.id,schoolGroupId:group.creatorSchoolGroupId,major:group.major,currentCourse:group.currentCourse,studyModeLevel:group.studyModeLevel,mode:group.mode};
  student.floor=group.floor;
  student.scene="navigation";
}
function cancelRequest(_world: World, student: DemoStudent) {
  student.requestId=null;
  // A joined student retains the destination so navigation can be resumed.
  if (!student.sessionId) student.destination=null;
  student.scene="map";
}
function leaveSession(world: World, student: DemoStudent, nextScene: Scene = "lamp") {
  const group = student.sessionId ? world.groups[student.sessionId] : undefined;
  if (group) {
    group.memberIds = group.memberIds.filter((id) => id !== student.id);
    if (group.memberIds.length === 0) {
      delete world.groups[group.id];
      Object.values(world.requests)
        .filter(
          (r) => r.groupId === group.id && ["pending", "approved", "connecting"].includes(r.status),
        )
        .forEach((r) => {
          r.status = "declined";
          const requester = world.students[r.requesterId];
          requester.scene = "waiting";
          requester.startedAt = null;
          requester.groupStartedAt = null;
        });
    } else if (group.leaderId === student.id) {
      group.leaderId = group.memberIds[0];
    }
  }
  Object.assign(student, {
    scene: nextScene,
    sessionId: null,
    requestId: null,
    destination: null,
    startedAt: null,
    groupStartedAt: null,
    phaseAt: null,
    noticeUntil: null,
    lampLitAt: null,
    exitingAt: null,
    exitIntent: null,
    toast: null,
  });
}
export function worldReducer(previous: World, action: Action): World {
  const world = cloneWorld(previous);
  const student = world.students[world.activeId];
  if (student.exitingAt !== null && ["GO", "JOIN_GROUP", "REQUEST", "NAVIGATE_SEAT", "ARRIVE", "CANCEL_NAVIGATION", "RETURN_TO_STUDY", "SWAP_TABLE"].includes(action.type)) return previous;
  switch (action.type) {
    case "RETURN_TO_STUDY": {
      const group=student.sessionId ? world.groups[student.sessionId] : undefined;
      if (!group?.memberIds.includes(student.id) || student.startedAt===null) return previous;
      student.scene="study";
      student.floor=group.floor;
      student.toast=null;
      break;
    }
    case "SWAP_TABLE": {
      const original=student.sessionId ? world.groups[student.sessionId] : undefined;
      if (student.scene!=="map" || !original?.memberIds.includes(student.id) || student.startedAt===null) return previous;
      const target=floorPlaces(world,student.preferences.library,action.floor).find(p=>p.id===action.placeId);
      // Validate first so a stale/full target can never release the current seat.
      if (!target?.joinable || target.isOwn) {
        student.toast={text:"That table is no longer available. Your current seat and timer are unchanged.",until:action.now+6000};
        break;
      }
      student.lastSession={
        durationMs:Math.max(0,action.now-student.startedAt),
        schoolGroupId:original.creatorSchoolGroupId,major:original.major,
        area:original.place.area,endedAt:action.now,
      };
      leaveSession(world,student,"map");
      world.now=action.now;
      student.floor=action.floor;
      student.lampLitAt=action.now;
      if (target.groupId) joinGroup(world,student,world.groups[target.groupId]);
      else {student.destination=target;student.scene="navigation";}
      return worldReducer(world,{type:"ARRIVE"});
    }
    case "GO": {
      const target = world.students[action.actorId];
      if (target && (["entrance", "reception", "lamp", "map"].includes(action.scene) || (action.scene === "navigation" && target.sessionId && target.destination)))
        target.scene = action.scene;
      break;
    }
    case "PREFERENCES": {
      const target = world.students[action.actorId];
      if (target) {
        const p = action.preferences;
        const level = Math.max(1,Math.min(5,Math.round(p.studyModeLevel ?? p.mode+1)));
        const maxGroupSize = Math.max(1,Math.min(4,Math.round(p.maxGroupSize ?? (p.group ? 4 : 1))));
        target.preferences={...p,studyModeLevel:level,mode:level-1,maxGroupSize,group:maxGroupSize>1,subjects:p.subjects??[]};
      }
      break;
    }
    case "FLOOR":
      if (FLOORS.some(f=>f.id===action.floor) && world.students[action.actorId]) world.students[action.actorId].floor=action.floor;
      break;
    case "LIGHT":
      world.students[action.actorId].lampLitAt = action.now;
      break;
    case "NAVIGATE_SEAT": {
      const actual = floorPlaces(world, student.preferences.library, student.floor).find(
        (p) => p.id === action.place.id,
      );
      if (student.scene === "map" && actual?.kind === "seat" && !student.sessionId) {
        student.destination = actual;
        student.requestId = null;
        student.scene = "navigation";
      }
      break;
    }
    case "JOIN_GROUP":
    case "REQUEST": {
      const group = world.groups[action.groupId];
      if (group) joinGroup(world, student, group);
      break;
    }
    case "CANCEL_REQUEST":
    case "EXPLORE":
      if (student.scene === "waiting") cancelRequest(world, student);
      break;
    case "DECIDE":
      // Legacy action is intentionally inert: joins do not require approval.
      break;
    case "CANCEL_NAVIGATION":
      if (student.scene === "navigation") cancelRequest(world, student);
      break;
    case "ARRIVE": {
      if (student.scene !== "navigation" || !student.destination) return previous;
      const joinedGroup = student.sessionId ? world.groups[student.sessionId] : undefined;
      if (joinedGroup?.memberIds.includes(student.id)) {
        // Returning to an existing membership never creates another table or resets clocks.
        student.scene = student.startedAt === null ? "matched" : "study";
        student.phaseAt = student.startedAt === null ? world.now : null;
        student.startedAt ??= world.now;
        student.groupStartedAt ??= world.now;
      } else if (student.destination.kind === "seat") {
        const occupied = Object.values(world.groups).some(
          (g) =>
            g.place.id === student.destination!.id &&
            g.library === student.preferences.library &&
            g.floor === student.floor,
        );
        if (occupied) {
          cancelRequest(world, student);
          break;
        }
        const id = `personal-${world.sequence++}`;
        world.groups[id] = {
          id,
          library: student.preferences.library,
          floor: student.floor,
          place: student.destination,
          leaderId: student.id,
          memberIds: [student.id],
          capacity: student.destination.capacity ?? 4,
          open: student.preferences.maxGroupSize>1,
          mode: student.preferences.mode,
          subject: student.preferences.major || student.preferences.subjects[0] || "Other",
          creatorSchoolGroupId: student.preferences.schoolGroupId,
          studyModeLevel: student.preferences.studyModeLevel,
          major: student.preferences.major,
          currentCourse: student.preferences.currentCourse,
          social: student.preferences.social,
        };
        student.sessionId = id;
        student.scene = "study";
        student.startedAt = world.now;
        student.groupStartedAt = null;
        student.noticeUntil = world.now + 2000;
      } else {
        const group=student.sessionId ? world.groups[student.sessionId] : undefined;
        if (!group || !group.memberIds.includes(student.id)) return previous;
        student.scene="matched";
        student.phaseAt=world.now;
        student.startedAt ??=world.now;
        student.groupStartedAt ??=world.now;
      }
      break;
    }
    case "CHANGE_TABLE":
    case "END_STUDY": {
      if (!student.sessionId || student.exitingAt !== null) return previous;
      const group = world.groups[student.sessionId];
      student.exitIntent = action.type === "CHANGE_TABLE" ? "change" : "finish";
      student.exitingAt = action.now;
      if (action.type === "END_STUDY") student.lastSession = {
        durationMs: student.startedAt === null ? 0 : Math.max(0, action.now - student.startedAt),
        schoolGroupId: group?.creatorSchoolGroupId ?? student.preferences.schoolGroupId,
        major: group?.major ?? student.preferences.major,
        area: group?.place.area ?? student.destination?.area ?? "Your study table",
        endedAt: action.now,
      };
      break;
    }
    case "EXIT":
      if (student.sessionId && student.exitingAt === null) student.exitingAt = action.now;
      break;
    case "SWITCH":
      if (world.students[action.actorId]) world.activeId = action.actorId;
      break;
    case "EXPLORE_AS_VISITOR": {
      const visitor = world.students.visitor;
      if (!visitor.sessionId && !visitor.requestId) {
        visitor.preferences = {
          ...student.preferences,
          subjects: [...student.preferences.subjects],
        };
        visitor.floor = student.floor;
        visitor.scene = "map";
      }
      world.activeId = visitor.id;
      break;
    }
    case "SIMULATE_REQUEST":
      // Retained only for older callers; no simulated approval notifications.
      break;
    case "TICK": {
      world.now = action.now;
      for (const person of Object.values(world.students)) {
        if (person.exitingAt !== null && world.now - person.exitingAt >= 800) {
          leaveSession(world, person, person.exitIntent === "finish" ? "completed" : person.exitIntent === "change" ? "map" : "lamp");
          continue;
        }
        if (person.scene === "matched" && person.phaseAt !== null && world.now-person.phaseAt>=2700) {
          person.scene="study";
          person.phaseAt=null;
        }

      }
      break;
    }
  }
  return world;
}

export function formatStudyTime(milliseconds: number) {
  const minutes = Math.floor(Math.max(0, milliseconds) / 60_000);
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export function formatStudyDuration(milliseconds:number) {
  const seconds=Math.floor(Math.max(0,milliseconds)/1000);
  return `${formatStudyTime(milliseconds)}:${String(seconds%60).padStart(2,"0")}`;
}
