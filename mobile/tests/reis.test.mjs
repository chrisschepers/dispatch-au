import {test} from 'node:test';
import assert from 'node:assert/strict';
import {langsReis} from '../src/reis.ts';
test('journey includes stops and intermediate points but excludes the extended line',()=>{
  const a={lat:-36,lon:145},b={lat:-36,lon:146};
  assert.ok(langsReis(a,[a,a]));
  assert.ok(langsReis({lat:-36.05,lon:145.5},[a,b]));
  assert.equal(langsReis({lat:-36.15,lon:145.5},[a,b]),false);
  assert.equal(langsReis({lat:-36,lon:146.3},[a,b]),false);
  assert.equal(langsReis(a,[]),false);
});
