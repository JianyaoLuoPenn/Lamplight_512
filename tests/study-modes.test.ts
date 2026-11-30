import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as data from '../src/data.ts';
import {createWorld,defaultPreferences,floorPlaces,worldReducer} from '../src/session.ts';
test('five one-based levels use exact labels and default to Quiet Study',()=>{assert.deepEqual([...data.MODES],['Silent','Very Quiet','Quiet Study','Light Discussion','Active Discussion']);assert.equal(defaultPreferences().studyModeLevel,3);assert.equal(defaultPreferences().mode,2);assert.equal(data.MODE_DESCRIPTIONS.length,5);});
test('match labels reflect all distances',()=>{assert.equal(data.matchReason(3,3),'Excellent Match');assert.equal(data.matchReason(3,4),'Good Match');assert.equal(data.matchReason(1,3),'Different Preferences');assert.equal(data.matchReason(1,4),'Poor Match');assert.equal(data.matchReason(1,5),'Poor Match');});
test('schools have exact colors and major mapping leaves ambiguous majors unassigned',()=>{assert.equal(data.SCHOOLS.length,8);assert.equal(data.SCHOOLS.find(s=>s.id==='engineering')?.color,'#5A9FF0');assert.equal(data.schoolForMajor('Computer Science'),'engineering');assert.equal(data.schoolForMajor('Psychology'),'arts-sciences');assert.equal(data.schoolForMajor('Undeclared'),'');});
test('all floor/mode combinations offer nearby compatible simulated partners',()=>{for(const floor of [0,1,2,3,4])for(let studyModeLevel=1;studyModeLevel<=5;studyModeLevel++){const ps=data.getPlaces(floor,data.LIBRARIES[0]);assert.ok(ps.some(p=>data.isCompatible(p,{...defaultPreferences(),studyModeLevel,mode:studyModeLevel-1})));}});
test('all study levels and max sizes persist through solo arrival',()=>{for(let studyModeLevel=1;studyModeLevel<=5;studyModeLevel++){let w=createWorld(1000);w=worldReducer(w,{type:'PREFERENCES',actorId:'you',preferences:{...defaultPreferences(),studyModeLevel,maxGroupSize:2}});w=worldReducer(w,{type:'GO',actorId:'you',scene:'map'});const seat=floorPlaces(w,data.LIBRARIES[0],1).find(p=>p.kind==='seat')!;w=worldReducer(w,{type:'NAVIGATE_SEAT',place:seat});w=worldReducer(w,{type:'ARRIVE'});const g=w.groups[w.students.you.sessionId!];assert.equal(g.studyModeLevel,studyModeLevel);assert.equal(g.mode,studyModeLevel-1);assert.equal(g.capacity,4);}});
test('place positions and labels correspond exactly to visible artwork furniture',async()=>{const {TABLE_POSITIONS}=await import('../src/fisher.ts');for(const floor of [0,1,2,3,4]){const ps=data.getPlaces(floor,data.LIBRARIES[0]);assert.equal(ps.length,TABLE_POSITIONS[floor].length);assert.deepEqual(ps.map(({x,y,area})=>({x,y,area})),TABLE_POSITIONS[floor]);assert.ok(ps.filter(p=>p.kind==='partner').length>=5);assert.ok(ps.some(p=>p.kind==='seat'));}});
test('every floor includes every exact study level among simulated partners',()=>{for(const floor of [0,1,2,3,4])for(const library of data.LIBRARIES){const levels=new Set(data.getPlaces(floor,library).filter(p=>p.kind==='partner').map(p=>p.studyModeLevel));assert.deepEqual([...levels].sort(),[1,2,3,4,5]);}});

test('every school retains creator metadata independently from major and current course',()=>{
  assert.deepEqual(data.SCHOOLS.map(s=>s.color),['#B49AE7','#5A9FF0','#6FC5A5','#E5BD63','#E59479','#DD86BA','#7ACCE0','#C2CD79']);
  for(const school of data.SCHOOLS){
    let w=createWorld(1000);
    w=worldReducer(w,{type:'PREFERENCES',actorId:'you',preferences:{...defaultPreferences(),schoolGroupId:school.id,major:'Computer Science',currentCourse:'MATH 2400',studyModeLevel:1,maxGroupSize:4}});
    w=worldReducer(w,{type:'GO',actorId:'you',scene:'map'});
    const seat=floorPlaces(w,data.LIBRARIES[0],1).find(p=>p.kind==='seat')!;
    w=worldReducer(w,{type:'NAVIGATE_SEAT',place:seat});w=worldReducer(w,{type:'ARRIVE'});
    const group=w.groups[w.students.you.sessionId!];
    assert.equal(group.creatorSchoolGroupId,school.id);assert.equal(group.major,'Computer Science');assert.equal(group.currentCourse,'MATH 2400');assert.equal(group.studyModeLevel,1);
    const place=floorPlaces(w,group.library,group.floor).find(p=>p.id===seat.id)!;
    assert.equal(place.schoolGroupId,school.id);assert.equal(place.currentCourse,'MATH 2400');
  }
});


test('major shades vary within a school and keep its hue separate', () => {
  const cs = data.academicLampColor('engineering', 'Computer Science');
  const bio = data.academicLampColor('engineering', 'Bioengineering');
  assert.notEqual(cs, bio);
  assert.match(cs ?? '', /^hsl\(214 /);
  assert.match(bio ?? '', /^hsl\(214 /);
  assert.match(data.academicLampColor('design-architecture', 'Architecture') ?? '', /^hsl\(189 /);
  assert.equal(data.academicLampColor('engineering', ' COMPUTER  SCIENCE '), cs);
  assert.equal(data.academicLampColor('engineering'), '#5A9FF0');
});

test('official and colloquial major names share school suggestions and shades', () => {
  for (const [school, official, aliases] of [
    ['engineering', 'Computer Science', ['comp sci', 'Comp-Sci', 'Comp. Sci.', 'compsci', 'CS', 'computer sciences']],
    ['education-social-policy', 'Higher Education', ['higher ed', 'higher-ed', 'higher educ']],
    ['arts-sciences', 'Political Science', ['poli sci', 'polisci', 'political sciences']],
    ['arts-sciences', 'Mathematics', ['math', 'maths']],
    ['business', 'Business', ['business administration', 'business admin']],
    ['health-medicine', 'Dental Medicine', ['dentistry', 'dental']],
  ] as const) {
    for (const alias of aliases) {
      assert.equal(data.schoolForMajor(alias), school);
      assert.equal(data.normalizeMajor(alias), data.normalizeMajor(official));
      assert.equal(data.academicLampColor(school, alias), data.academicLampColor(school, official));
    }
  }
  assert.notEqual(data.normalizeMajor('Computer Science'), data.normalizeMajor('Computer Engineering'));
  assert.notEqual(data.normalizeMajor('Education'), data.normalizeMajor('Higher Education'));
  assert.equal(data.schoolForMajor('Undeclared'), '');
});

test('three partner preferences preserve solo/open table choice and social choice', () => {
  for (const maxGroupSize of [1, 2, 4]) {
    for (const social of [true, false]) {
      let w = createWorld(1000);
      w = worldReducer(w, {type:'PREFERENCES', actorId:'you', preferences:{...defaultPreferences(), maxGroupSize, social}});
      assert.equal(w.students.you.preferences.social, social);
      assert.equal(w.students.you.preferences.maxGroupSize, maxGroupSize);
      assert.equal(w.students.you.preferences.group, maxGroupSize > 1);
      w = worldReducer(w, {type:'GO', actorId:'you', scene:'map'});
      const seat = floorPlaces(w, data.LIBRARIES[0], 1).find(p => p.kind === 'seat')!;
      assert.equal(seat.members, 0);
      w = worldReducer(w, {type:'NAVIGATE_SEAT', place:seat});
      w = worldReducer(w, {type:'ARRIVE'});
      const group = w.groups[w.students.you.sessionId!];
      assert.equal(group.social, social);
      assert.equal(group.open, maxGroupSize > 1);
      assert.equal(w.students.you.preferences.social, social);
    }
  }
});

test('map member details update on join and departure, including individual courses', () => {
  let w = createWorld(1000);
  w = worldReducer(w, {type:'GO',actorId:'you',scene:'map'});
  const group = Object.values(w.groups).find(g => g.floor === 1 && g.library === data.LIBRARIES[0] && g.memberIds.length < g.capacity)!;
  w = worldReducer(w, {type:'PREFERENCES',actorId:'you',preferences:{...defaultPreferences(),schoolGroupId:'engineering',major:'Comp Sci',currentCourse:'CIS 1200',studyModeLevel:1,social:true}});
  w = worldReducer(w, {type:'JOIN_GROUP',groupId:group.id});
  let place = floorPlaces(w, group.library, group.floor).find(p => p.groupId === group.id)!;
  assert.equal(place.members, w.groups[group.id].memberIds.length);
  assert.equal(place.occupants?.length, place.members);
  assert.equal(place.availableSeats, place.capacity! - place.members!);
  const ownLamp = place.occupants!.find(p => p.id === 'you')!;
  assert.deepEqual(ownLamp, {id:'you',schoolGroupId:'engineering',major:'Comp Sci',currentCourse:'CIS 1200',studyModeLevel:1,social:true});
  assert.equal(data.tableMatchesMajor(place, {...defaultPreferences(),schoolGroupId:'engineering',major:'Computer Science'}), true);
  assert.equal(data.tableMatchesMajor(place, {...defaultPreferences(),schoolGroupId:'business',major:'Computer Science'}), false);
  w = worldReducer(w, {type:'ARRIVE'});
  w = worldReducer(w, {type:'CHANGE_TABLE',now:2000});
  w = worldReducer(w, {type:'TICK',now:2800});
  place = floorPlaces(w, group.library, group.floor).find(p => p.groupId === group.id)!;
  assert.equal(place.occupants?.some(p => p.id === 'you'), false);
  assert.equal(place.occupants?.length, place.members);
});

test('table lamps merge identical normalized shades without inventing members', () => {
  const person = {id:'a',schoolGroupId:'engineering',major:'Computer Science',studyModeLevel:2,social:false};
  const appearance = data.tableLampAppearance({occupants:[person,{...person,id:'b',major:'Comp Sci'}]});
  assert.deepEqual(appearance, {colors:[data.academicLampColor('engineering','Computer Science')],level:2});
  assert.equal(data.tableLampAppearance({occupants:[]}), null);
  assert.equal(data.tableLampAppearance({}), null);
});

test('mixed tables keep each distinct shade and a five-level combined brightness', () => {
  const people = [
    {id:'a',schoolGroupId:'engineering',major:'Computer Science',studyModeLevel:1,social:false},
    {id:'b',schoolGroupId:'arts-sciences',major:'Biology',studyModeLevel:5,social:true},
  ];
  assert.deepEqual(data.tableLampAppearance({occupants:people}), {
    colors:[data.academicLampColor('engineering','Computer Science'),data.academicLampColor('arts-sciences','Biology')],level:3,
  });
  for (let level=1;level<=5;level++) {
    assert.equal(data.tableLampAppearance({occupants:people.map(person=>({...person,studyModeLevel:level}))})?.level,level);
  }
});

test('floor summaries count available seats and joinable social tables from member preferences', () => {
  const w = createWorld(1000);
  for (const floor of [0,1,2,3,4]) {
    const places = floorPlaces(w, data.LIBRARIES[0], floor);
    const summary = data.floorSummary(places);
    assert.equal(summary.emptySeats, places.filter(p => p.kind === 'seat' || p.joinable).reduce((sum,p) => sum + p.availableSeats!,0));
    assert.equal(summary.socialTables, places.filter(p => p.kind === 'partner' && p.joinable && p.occupants?.some(person => person.social)).length);
    assert.ok(summary.socialTables > 0);
    assert.ok(places.filter(p => p.kind === 'seat').every(p => p.occupants?.length === 0 && p.members === 0));
  }
  const group = Object.values(w.groups).find(g => g.floor === 1 && g.open && g.memberIds.length < g.capacity)!;
  group.memberIds.forEach(id => {w.students[id].preferences.social = false;});
  let p = floorPlaces(w, group.library, group.floor).find(p => p.groupId === group.id)!;
  assert.equal(p.social,false);
  w.students[group.memberIds[0]].preferences.social = true;
  p = floorPlaces(w, group.library, group.floor).find(p => p.groupId === group.id)!;
  assert.equal(p.social,true);
  group.open=false;
  p = floorPlaces(w, group.library, group.floor).find(p => p.groupId === group.id)!;
  assert.equal(p.joinable,false);
  assert.equal(p.fullReason,'Group is closed');
});

test('lamp brightness has five distinct increasing discussion levels', () => {
  const levels = [1,2,3,4,5].map(data.lampBrightness);
  assert.equal(new Set(levels).size,5);
  assert.ok(levels[0] > 0);
  assert.ok(levels[4] <= 1);
  for (let i=1;i<levels.length;i++) assert.ok(levels[i] > levels[i-1]);
});

test('six-seat furniture keeps its capacity when emptied and reoccupied', () => {
  let w = createWorld(1000);
  w = worldReducer(w, {type:'GO',actorId:'you',scene:'map'});
  const seat = floorPlaces(w,data.LIBRARIES[0],1).find(p => p.kind==='seat' && p.capacity===6)!;
  assert.ok(seat);
  assert.equal(seat.availableSeats,6);
  w = worldReducer(w,{type:'NAVIGATE_SEAT',place:seat});
  w = worldReducer(w,{type:'ARRIVE'});
  let p = floorPlaces(w,data.LIBRARIES[0],1).find(p => p.id===seat.id)!;
  assert.equal(p.capacity,6);
  assert.equal(p.members,1);
  assert.equal(p.availableSeats,5);
  w = worldReducer(w,{type:'CHANGE_TABLE',now:2000});
  w = worldReducer(w,{type:'TICK',now:2800});
  p = floorPlaces(w,data.LIBRARIES[0],1).find(p => p.id===seat.id)!;
  assert.equal(p.capacity,6);
  assert.equal(p.members,0);
  assert.equal(p.availableSeats,6);
});
