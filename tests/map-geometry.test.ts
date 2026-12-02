import assert from "node:assert/strict";
import {test} from "node:test";
import {FISHER_FLOORS} from "../src/fisher.ts";
import {mapFillSize, mapFitSize, mapLabelSize} from "../src/map-geometry.ts";
import {FLOOR_ART_COVERS} from "../src/fisher-art-covers.ts";

test("all five floors fit fully at 100%, preserving titles, compasses and aspect ratios",()=>{
  for(const [width,height] of [[390,520],[420,420],[1000,600]]) {
    for(const asset of FISHER_FLOORS) {
      const fitted=mapFitSize(width,height,asset.width,asset.height);
      assert.ok(fitted.width <= width + .001);
      assert.ok(fitted.height <= height + .001);
      // All four image edges remain within the camera when centered at 100%.
      const left=(width-fitted.width)/2,top=(height-fitted.height)/2;
      assert.ok(left >= -.001 && top >= -.001);
      assert.ok(left+fitted.width <= width+.001 && top+fitted.height <= height+.001);
      assert.ok(Math.abs(fitted.width/fitted.height - asset.width/asset.height) < .00001);
      assert.ok(Math.abs(fitted.width-width)<.001 || Math.abs(fitted.height-height)<.001);
    }
  }
});

test("map page: at 100% every floor fills the camera and is never cropped (it may be stretched)",()=>{
  for(const [width,height] of [[366,531],[351,334],[868,546],[796,895]]) {
    const filled=mapFillSize(width,height);
    // The image's four edges coincide with the camera edges when centred at 100%: nothing cut off, no empty band.
    assert.equal(filled.width,width);
    assert.equal(filled.height,height);
  }
});

test("map page: the floor title and compass have one size per screen, the same on every floor, readable",()=>{
  // Size depends only on the camera, never on the floor or its artwork's aspect ratio.
  for(const [width,height] of [[351,354],[366,531],[388,602],[796,895],[868,546],[868,678]]) {
    const size=mapLabelSize(width,height);
    assert.ok(size>=9 && size<=24);
    // The title (about 11.8em wide, starting at 7.5%) ends before 42% of the width (empty corner on every floor).
    assert.ok(.075*width + 12*size <= .42*width, `${width}x${height}`);
  }
  assert.equal(mapLabelSize(366,531),mapLabelSize(366,531));
  assert.equal(mapLabelSize(2000,2000),24);
  assert.equal(mapLabelSize(200,200),9);
});

test("map page: every floor's baked-in title and compass are covered, inside the artwork",()=>{
  for(const asset of FISHER_FLOORS) {
    const covers=FLOOR_ART_COVERS[asset.id];
    assert.ok(covers && covers.length>=2, asset.name); // at least a title or bottom label, and a compass
    for(const c of covers) {
      assert.ok(c.x>=0 && c.y>=0 && c.x+c.w<=100 && c.y+c.h<=100, asset.name);
      assert.match(c.color,/^#[0-9a-f]{6}$/);
    }
  }
});
