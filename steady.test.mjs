import test from 'node:test';
import assert from 'node:assert/strict';
import {createSteady} from './steady.mjs';
class P{constructor(x=0,y=0,z=0){Object.assign(this,{x,y,z});}copy(v){Object.assign(this,v);return this;}}
const hand=()=>Array.from({length:21},(_,i)=>new P(i*.08,i*.07,0));
test('static jitter does not update the target',()=>{
 const s=createSteady();assert.ok(s.update(hand(),0));
 for(let i=1;i<=60;i++){const p=hand();p.forEach((v,j)=>v.x+=Math.sin(j+i)*.021);assert.equal(s.update(p,33*i),null);}
});
test('deliberate single-finger curl moves promptly while palm stays fixed',()=>{
 const s=createSteady();s.update(hand(),0);
 const p=hand();p[16].z=.26;
 const out=s.update(p,33);
 assert.ok(out[16].z>.17);
 assert.deepEqual(out[0],p[0]);
});
test('sustained movement crosses the small-motion gate',()=>{
 const s=createSteady();s.update(hand(),0);
 const p=hand();p[12].x+=.055;
 assert.equal(s.update(p,33),null);
 assert.ok(s.update(p,66)[12].x>hand()[12].x);
});
test('after disappearance it starts at the reacquired pose',()=>{
 const s=createSteady();s.update(hand(),0);const p=hand();p[0].y=.5;
 assert.equal(s.update(p,620)[0].y,.5);
});
test('2D tracking dots ignore sub-percent shake without relying on predicted depth',()=>{
 const f=createSteady({overlay:true});
 const xs=()=>Array.from({length:21},(_,i)=>({x:.4+i*.008,y:.37+i*.007,z:0}));
 f.update(xs(),0);
 for(let j=1;j<40;j++){const p=xs();p.forEach((v,i)=>v.x+=Math.sin(i+j)*.004);assert.equal(f.update(p,33*j),null);}
 const moved=xs();moved[8].x+=.055;
 const state=f.update(moved,33*40);
 assert.ok(state[8].x>xs()[8].x+.038);
 assert.deepEqual(state[1],xs()[1]);
});
