import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as data from '../src/data.ts';
import {defaultPreferences} from '../src/session.ts';
test('five one-based levels use exact labels and default to Quiet Study',()=>{assert.deepEqual([...data.MODES],['Silent','Very Quiet','Quiet Study','Light Discussion','Active Discussion']);assert.equal(defaultPreferences().studyModeLevel,3);assert.equal(defaultPreferences().mode,2);assert.equal(data.MODE_DESCRIPTIONS.length,5);});
test('match labels reflect all distances',()=>{assert.equal(data.matchReason(3,3),'Excellent Match');assert.equal(data.matchReason(3,4),'Good Match');assert.equal(data.matchReason(1,3),'Different Preferences');assert.equal(data.matchReason(1,4),'Poor Match');assert.equal(data.matchReason(1,5),'Poor Match');});
test('schools have exact colors and major mapping leaves ambiguous majors unassigned',()=>{assert.equal(data.SCHOOLS.length,8);assert.equal(data.SCHOOLS.find(s=>s.id==='engineering')?.color,'#5A9FF0');assert.equal(data.schoolForMajor('Computer Science'),'engineering');assert.equal(data.schoolForMajor('Psychology'),'arts-sciences');assert.equal(data.schoolForMajor('Undeclared'),'');});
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

test('table lamps merge identical normalized shades without inventing members', () => {
  const person = {id:'a',schoolGroupId:'engineering',major:'Computer Science',studyModeLevel:2,social:false};
  const appearance = data.tableLampAppearance({occupants:[person,{...person,id:'b',major:'Comp Sci'}]});
  assert.deepEqual(appearance, {colors:[data.academicLampColor('engineering','Computer Science')],level:2});
  assert.equal(data.tableLampAppearance({occupants:[]}), null);
  assert.equal(data.tableLampAppearance({}), null);
});

test('a group lamp takes colour and brightness only from the person who started the table', () => {
  const people = [
    {id:'a',schoolGroupId:'engineering',major:'Computer Science',studyModeLevel:1,social:false},
    {id:'b',schoolGroupId:'arts-sciences',major:'Biology',studyModeLevel:5,social:true},
  ];
  assert.deepEqual(data.tableLampAppearance({occupants:people}), {
    colors:[data.academicLampColor('engineering','Computer Science')],level:1,
  });
  // The starter left: the person who joined next now owns the lamp (colour and brightness).
  assert.deepEqual(data.tableLampAppearance({occupants:[people[1]]}), {
    colors:[data.academicLampColor('arts-sciences','Biology')],level:5,
  });
  assert.equal(data.tableLampAppearance({occupants:[people[1],people[0]]})?.level,5,'first (earliest) member decides, not the average');
  for (let level=1;level<=5;level++) {
    assert.equal(data.tableLampAppearance({occupants:people.map(person=>({...person,studyModeLevel:level}))})?.level,level);
  }
});

test('lamp brightness has five distinct increasing discussion levels', () => {
  const levels = [1,2,3,4,5].map(data.lampBrightness);
  assert.equal(new Set(levels).size,5);
  assert.ok(levels[0] > 0);
  assert.ok(levels[4] <= 1);
  for (let i=1;i<levels.length;i++) assert.ok(levels[i] > levels[i-1]);
});
