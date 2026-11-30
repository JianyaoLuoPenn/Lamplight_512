import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as session from '../src/session.ts';
import {LIBRARIES} from '../src/data.ts';
const NOW=1700000000000;
const run=(w:session.World,...actions:session.Action[])=>actions.reduce(session.worldReducer,w);
function discover(){return run(session.createWorld(NOW),{type:'GO',actorId:'you',scene:'map'});}
function first(w:session.World){return Object.values(w.groups).find(g=>g.library===LIBRARIES[0]&&g.floor===1)!;}
function solo(maxGroupSize=4){let w=discover();w=run(w,{type:'PREFERENCES',actorId:'you',preferences:{...w.students.you.preferences,maxGroupSize,group:maxGroupSize>1,schoolGroupId:'engineering',major:'Computer Science',currentCourse:'CIS 1200'}});const place=session.floorPlaces(w,LIBRARIES[0],1).find(p=>p.kind==='seat')!;return run(w,{type:'NAVIGATE_SEAT',place},{type:'ARRIVE'});}
test('JOIN_GROUP reserves actual membership immediately, without requests or approvals',()=>{const w=discover(),g=first(w);const next=run(w,{type:'JOIN_GROUP',groupId:g.id});assert.equal(next.students.you.scene,'navigation');assert.equal(next.students.you.sessionId,g.id);assert.equal(next.groups[g.id].memberIds.length,g.memberIds.length+1);assert.deepEqual(next.requests,{});assert.equal(next.students.you.requestId,null);});
test('duplicate join and navigation cancel cannot release a successful membership',()=>{let w=discover();const g=first(w);w=run(w,{type:'JOIN_GROUP',groupId:g.id},{type:'JOIN_GROUP',groupId:g.id},{type:'CANCEL_NAVIGATION'});assert.equal(w.students.you.scene,'map');assert.equal(w.groups[g.id].memberIds.filter(id=>id==='you').length,1);assert.equal(w.students.you.sessionId,g.id);assert.equal(session.joinEligibility(w,w.groups[g.id],'you').reason,'Already joined');w=run(w,{type:'EXIT',now:NOW},{type:'TICK',now:NOW+800});assert.ok(!w.groups[g.id].memberIds.includes('you'));});
test('open tables with seats remain joinable despite partner-count preferences',()=>{const w=discover(),g=first(w);w.students[g.memberIds[1]].preferences.maxGroupSize=2;w.students.you.preferences.maxGroupSize=2;assert.equal(session.joinEligibility(w,g,'you').allowed,true);const p=session.floorPlaces(w,g.library,g.floor).find(p=>p.groupId===g.id)!;assert.equal(p.joinable,true);assert.equal(p.fullReason,undefined);assert.equal(p.availableSeats,2);const next=run(w,{type:'JOIN_GROUP',groupId:g.id});assert.ok(next.groups[g.id].memberIds.includes('you'));});
test('physical full, closed and Just Me reject joins',()=>{let w=discover();const g=first(w);g.capacity=g.memberIds.length;assert.equal(session.joinEligibility(w,g,'you').reason,'No seats available');g.capacity=4;g.open=false;assert.equal(session.joinEligibility(w,g,'you').reason,'Group is closed');g.open=true;w.students.you.preferences.maxGroupSize=1;assert.equal(session.joinEligibility(w,g,'you').reason,'Just Me');w=solo(1);const own=w.groups[w.students.you.sessionId!];assert.equal(own.capacity,4);assert.equal(own.open,false);w=run(w,{type:'EXPLORE_AS_VISITOR'});assert.equal(session.joinEligibility(w,own,'visitor').reason,'Group is closed');});
test('arriving transitions to study while preserving creator time and frozen metadata',()=>{let w=solo();const id=w.students.you.sessionId!,start=w.students.you.startedAt;w=run(w,{type:'EXPLORE_AS_VISITOR'},{type:'JOIN_GROUP',groupId:id},{type:'ARRIVE'},{type:'TICK',now:NOW+3000});assert.equal(w.students.visitor.scene,'study');assert.equal(w.students.you.startedAt,start);assert.equal(w.groups[id].creatorSchoolGroupId,'engineering');assert.equal(w.groups[id].major,'Computer Science');assert.equal(w.groups[id].currentCourse,'CIS 1200');w=run(w,{type:'SWITCH',actorId:'you'},{type:'EXIT',now:NOW+4000},{type:'TICK',now:NOW+4800});assert.equal(w.groups[id].creatorSchoolGroupId,'engineering');assert.equal(w.groups[id].leaderId,'visitor');assert.equal(w.students.visitor.startedAt,NOW);});
test('GO and canceled navigation retain membership; empty navigation cancellation creates none',()=>{let w=discover();const seat=session.floorPlaces(w,LIBRARIES[0],1).find(p=>p.kind==='seat')!;w=run(w,{type:'NAVIGATE_SEAT',place:seat},{type:'CANCEL_NAVIGATION'});assert.equal(w.students.you.sessionId,null);const g=first(w);w=run(w,{type:'JOIN_GROUP',groupId:g.id},{type:'GO',scene:'map',actorId:'you'});assert.ok(w.groups[g.id].memberIds.includes('you'));});
test('consecutive joins cannot overbook a table',()=>{let w=discover();const g=first(w);w=run(w,{type:'JOIN_GROUP',groupId:g.id},{type:'EXPLORE_AS_VISITOR'},{type:'JOIN_GROUP',groupId:g.id});assert.equal(w.groups[g.id].memberIds.length,4);assert.equal(session.seatsRemaining(w,w.groups[g.id]),0);assert.equal(session.joinEligibility(w,w.groups[g.id],g.memberIds[0]).reason,'Already joined');});
test('all five simulated floors have mutually exclusive places',()=>{const w=session.createWorld(NOW);for(const library of LIBRARIES)for(const floor of [0,1,2,3,4]){const ps=session.floorPlaces(w,library,floor);assert.ok(ps.length>0);assert.equal(new Set(ps.map(p=>`${p.x},${p.y}`)).size,ps.length);assert.ok(ps.some(p=>p.kind==='seat'));assert.ok(ps.some(p=>p.kind==='partner'));}});
test('clock formats elapsed hours/minutes',()=>{assert.equal(session.formatStudyTime(3661000),'01:01');assert.equal(session.formatStudyTime(-1),'00:00');});
test('a canceled joined route can resume and return without creating a second group',()=>{let w=discover();const g=first(w);w=run(w,{type:'JOIN_GROUP',groupId:g.id},{type:'CANCEL_NAVIGATION'},{type:'GO',actorId:'you',scene:'navigation'});assert.equal(w.students.you.scene,'navigation');w=run(w,{type:'ARRIVE'},{type:'TICK',now:NOW+3000});const start=w.students.you.startedAt;w=run(w,{type:'GO',actorId:'you',scene:'map'},{type:'GO',actorId:'you',scene:'navigation'},{type:'ARRIVE'});assert.equal(w.students.you.sessionId,g.id);assert.equal(w.students.you.startedAt,start);assert.equal(w.groups[g.id].memberIds.filter(id=>id==='you').length,1);});
test('a solo table route can resume after returning to map',()=>{let w=solo();const id=w.students.you.sessionId!,count=Object.keys(w.groups).length;w=run(w,{type:'GO',actorId:'you',scene:'map'},{type:'GO',actorId:'you',scene:'navigation'});assert.equal(w.students.you.scene,'navigation');w=run(w,{type:'ARRIVE'});assert.equal(w.students.you.scene,'study');assert.equal(w.students.you.sessionId,id);assert.equal(Object.keys(w.groups).length,count);});
test('JOIN_GROUP on an existing membership returns to that table without duplicating it',()=>{let w=discover();const g=first(w);w=run(w,{type:'JOIN_GROUP',groupId:g.id},{type:'CANCEL_NAVIGATION'},{type:'FLOOR',actorId:'you',floor:4},{type:'JOIN_GROUP',groupId:g.id});assert.equal(w.students.you.scene,'navigation');assert.equal(w.students.you.floor,g.floor);assert.equal(w.students.you.destination?.id,g.place.id);assert.equal(w.groups[g.id].memberIds.filter(id=>id==='you').length,1);});
test('six-seat tables use physical capacity rather than hidden member limits',()=>{const w=discover(),g=first(w);g.capacity=6;g.memberIds.push('visitor');w.students.visitor.sessionId=g.id;g.memberIds.push('fourth');w.students.fourth={...w.students.visitor,id:'fourth',preferences:{...w.students.visitor.preferences,maxGroupSize:3}};assert.equal(session.joinEligibility(w,g,'you').allowed,true);g.capacity=4;assert.equal(session.joinEligibility(w,g,'you').reason,'No seats available');});
test('editing an existing member preference cannot silently close an explicitly open table',()=>{
  const w=discover(),g=first(w);
  w.students[g.memberIds[0]].preferences.maxGroupSize=1;
  assert.equal(g.open,true);
  assert.equal(session.joinEligibility(w,g,'you').allowed,true);
  const next=run(w,{type:'JOIN_GROUP',groupId:g.id});
  assert.equal(next.groups[g.id].memberIds.includes('you'),true);
});
test('every floor demonstrates physically full and joinable tables',()=>{const w=discover();for(const floor of [0,1,2,3,4]){const ps=session.floorPlaces(w,LIBRARIES[0],floor);assert.ok(ps.some(p=>p.fullReason==='No seats available'));assert.ok(ps.some(p=>p.kind==='partner'&&p.joinable));assert.ok(ps.some(p=>p.capacity===6));assert.ok(!ps.some(p=>p.fullReason==='Group size limit reached'));}});

test('Change Table releases membership and restores map without ending on a summary',()=>{
  let w=solo();const id=w.students.you.sessionId!,prefs=w.students.you.preferences;
  w=run(w,{type:'FLOOR',actorId:'you',floor:4});
  w=run(w,{type:'CHANGE_TABLE',now:NOW+60000},{type:'TICK',now:NOW+60800});
  assert.equal(w.students.you.scene,'map');assert.equal(w.students.you.floor,4);
  assert.equal(w.students.you.sessionId,null);assert.equal(w.groups[id],undefined);
  assert.deepEqual(w.students.you.preferences,prefs);
  const seat=session.floorPlaces(w,LIBRARIES[0],4).find(p=>p.kind==='seat')!;
  w=run(w,{type:'NAVIGATE_SEAT',place:seat},{type:'ARRIVE'});
  assert.equal(w.students.you.scene,'study');assert.notEqual(w.students.you.sessionId,id);
});

test('End Study snapshots duration, releases seat, and enters a stable lamp-off completion scene',()=>{
  let w=solo();const id=w.students.you.sessionId!;
  w=run(w,{type:'END_STUDY',now:NOW+125000});
  assert.equal(w.students.you.exitingAt,NOW+125000);
  w=run(w,{type:'TICK',now:NOW+125800});
  assert.equal(w.students.you.scene,'completed');assert.equal(w.students.you.sessionId,null);
  assert.equal(w.groups[id],undefined);assert.equal(w.students.you.lampLitAt,null);
  assert.equal(w.students.you.lastSession?.durationMs,125000);
  assert.equal(w.students.you.lastSession?.schoolGroupId,'engineering');
  w=run(w,{type:'TICK',now:NOW+999999});assert.equal(w.students.you.lastSession?.durationMs,125000);
});

test('Changing tables leaves other students, their clock and creator color intact',()=>{
  let w=solo();const id=w.students.you.sessionId!;
  w=run(w,{type:'EXPLORE_AS_VISITOR'},{type:'JOIN_GROUP',groupId:id},{type:'ARRIVE'},{type:'TICK',now:NOW+3000});
  const visitorStart=w.students.visitor.startedAt;
  w=run(w,{type:'SWITCH',actorId:'you'},{type:'CHANGE_TABLE',now:NOW+5000},{type:'TICK',now:NOW+5800});
  assert.deepEqual(w.groups[id].memberIds,['visitor']);assert.equal(w.groups[id].creatorSchoolGroupId,'engineering');
  assert.equal(w.students.visitor.startedAt,visitorStart);assert.equal(w.students.visitor.scene,'study');
});

test('Browse Map and Return to current study session preserve membership and elapsed time',()=>{
  let w=solo();const id=w.students.you.sessionId!,start=w.students.you.startedAt;
  w=run(w,{type:'GO',actorId:'you',scene:'map'},{type:'FLOOR',actorId:'you',floor:4},{type:'TICK',now:NOW+61000});
  const options=session.floorPlaces(w,LIBRARIES[0],4);
  assert.ok(options.some(p=>p.kind==='seat'&&p.joinable));
  assert.ok(options.some(p=>p.kind==='partner'&&p.joinable));
  assert.equal(w.students.you.sessionId,id);
  assert.equal(w.students.you.startedAt,start);
  assert.ok(w.groups[id].memberIds.includes('you'));
  w=run(w,{type:'RETURN_TO_STUDY'});
  assert.equal(w.students.you.scene,'study');
  assert.equal(w.students.you.floor,w.groups[id].floor);
  assert.equal(w.students.you.startedAt,start);
  assert.equal(session.formatStudyDuration(w.now-w.students.you.startedAt!),'00:01:01');
});

test('confirmed swap to an empty six-seat table snapshots the old session and starts a new timer',()=>{
  let w=solo();const old=w.students.you.sessionId!;
  w=run(w,{type:'GO',actorId:'you',scene:'map'},{type:'FLOOR',actorId:'you',floor:4});
  const seat=session.floorPlaces(w,LIBRARIES[0],4).find(p=>p.kind==='seat'&&p.capacity===6)!;
  w=run(w,{type:'SWAP_TABLE',placeId:seat.id,floor:4,now:NOW+65000});
  const next=w.groups[w.students.you.sessionId!];
  assert.equal(w.groups[old],undefined);
  assert.notEqual(next.id,old);
  assert.equal(next.place.id,seat.id);
  assert.equal(next.capacity,6);
  assert.equal(w.students.you.lastSession?.durationMs,65000);
  assert.equal(w.students.you.lastSession?.endedAt,NOW+65000);
  assert.equal(w.students.you.startedAt,NOW+65000);
  assert.equal(w.students.you.scene,'study');
  assert.equal(next.memberIds.filter(id=>id==='you').length,1);
});

test('confirmed group swap preserves everyone else and does not reset the destination group clocks',()=>{
  let w=solo();const old=w.students.you.sessionId!;
  w=run(w,{type:'EXPLORE_AS_VISITOR'},{type:'JOIN_GROUP',groupId:old},{type:'ARRIVE'},{type:'TICK',now:NOW+3000},{type:'SWITCH',actorId:'you'},{type:'GO',actorId:'you',scene:'map'});
  const visitorStart=w.students.visitor.startedAt;
  const target=session.floorPlaces(w,LIBRARIES[0],4).find(p=>p.kind==='partner'&&p.joinable)!;
  const group=w.groups[target.groupId!],leader=group.leaderId!,leaderStart=w.students[leader].startedAt,count=group.memberIds.length;
  w=run(w,{type:'SWAP_TABLE',placeId:target.id,floor:4,now:NOW+90000});
  assert.deepEqual(w.groups[old].memberIds,['visitor']);
  assert.equal(w.students.visitor.startedAt,visitorStart);
  assert.equal(w.groups[old].leaderId,'visitor');
  assert.equal(w.students.you.sessionId,group.id);
  assert.equal(w.groups[group.id].memberIds.length,count+1);
  assert.equal(w.students[leader].startedAt,leaderStart);
  assert.equal(w.students.you.startedAt,NOW+90000);
  assert.equal(w.students.you.groupStartedAt,NOW+90000);
  w=run(w,{type:'TICK',now:NOW+93000});
  assert.equal(w.students.you.scene,'study');
  const repeated=run(w,{type:'SWAP_TABLE',placeId:target.id,floor:4,now:NOW+95000});
  assert.equal(repeated.groups[group.id].memberIds.filter(id=>id==='you').length,1);
});

test('stale, closed, invalid and current-table swap targets never release the current seat',()=>{
  for(const kind of ['full','closed','invalid','own'] as const){
    let w=solo();const old=w.students.you.sessionId!,start=w.students.you.startedAt;
    w=run(w,{type:'GO',actorId:'you',scene:'map'});
    const group=first(w);
    if(kind==='full')group.capacity=group.memberIds.length;
    if(kind==='closed')group.open=false;
    const id=kind==='invalid'?'missing':kind==='own'?w.groups[old].place.id:group.place.id;
    w=run(w,{type:'SWAP_TABLE',placeId:id,floor:1,now:NOW+20000});
    assert.equal(w.students.you.sessionId,old);
    assert.equal(w.students.you.startedAt,start);
    assert.ok(w.groups[old].memberIds.includes('you'));
    assert.equal(w.students.you.lastSession,null);
    assert.equal(w.students.you.scene,'map');
    assert.ok(w.students.you.toast?.text.includes('unchanged'));
  }
});

test('study duration shows hours, minutes and seconds and never counts backwards',()=>{
  assert.equal(session.formatStudyDuration(3661000),'01:01:01');
  assert.equal(session.formatStudyDuration(59000),'00:00:59');
  assert.equal(session.formatStudyDuration(-1),'00:00:00');
});
