import assert from "node:assert/strict";
import {test} from "node:test";
import {FISHER_FLOORS} from "../src/fisher.ts";
import {mapFitSize} from "../src/map-geometry.ts";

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
