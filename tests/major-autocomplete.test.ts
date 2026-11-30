import assert from "node:assert/strict";
import {test} from "node:test";
import {academicLampColor, schoolForMajor, suggestPennMajors} from "../src/data.ts";
import {PENN_MAJORS, PENN_MAJOR_SOURCES} from "../src/penn-majors.ts";

test("Co suggests both Computer Science and Cognitive Science across schools",()=>{
  for(const school of ["","engineering","arts-sciences"]) {
    const names=suggestPennMajors("Co",school).map(p=>p.name);
    assert.ok(names.includes("Computer Science"));
    assert.ok(names.includes("Cognitive Science"));
  }
});
test("Penn suggestions support aliases, department codes, case and partial names",()=>{
  assert.equal(suggestPennMajors("comp sci")[0].name,"Computer Science");
  assert.equal(suggestPennMajors("CS")[0].name,"Computer Science");
  assert.equal(suggestPennMajors("cogs")[0].name,"Cognitive Science");
  assert.equal(suggestPennMajors("PPE")[0].name,"Philosophy, Politics and Economics");
  assert.ok(suggestPennMajors("neuro").some(p=>p.name==="Neuroscience"));
  assert.equal(schoolForMajor("Cognitive Science"),"arts-sciences");
  assert.equal(schoolForMajor("Chemical and Biomolecular Engineering"),"engineering");
  assert.equal(academicLampColor("engineering","Chemical and Biomolecular Engineering"),academicLampColor("engineering","chem eng"));
  assert.equal(academicLampColor("arts-sciences","COGS"),academicLampColor("arts-sciences","Cognitive Science"));
  assert.deepEqual(suggestPennMajors(" "),[]);
  assert.deepEqual(suggestPennMajors("My custom graduate program"),[]);
});
test("Penn reference is unique, school-aware, sourced and distinguishes concentrations",()=>{
  assert.ok(PENN_MAJORS.length>80);
  assert.equal(new Set(PENN_MAJORS.map(p=>`${p.schoolGroupId}:${p.name}`)).size,PENN_MAJORS.length);
  assert.equal(PENN_MAJORS.find(p=>p.name==="Finance")?.kind,"Concentration");
  assert.equal(PENN_MAJORS.find(p=>p.name==="Nursing")?.schoolGroupId,"health-medicine");
  assert.ok(PENN_MAJOR_SOURCES.every(source=>new URL(source.url).hostname.endsWith(".upenn.edu")));
  assert.ok(!PENN_MAJORS.some(p=>p.name.includes("(minor)")));
});
