// Run from the repository root with node --test tests/model.test.cjs
// AI-assisted regression tests. Analytic cases check model behavior only.
// They do not establish the accuracy of a real ephemeris or landing prediction.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Load the actual browser script without starting its interface or downloading data.
const src = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const model = vm.runInNewContext(src + '\n;({altitudeAt, unwrapDeg, astroAt, dvCapability, fuelForDV, setData(data){ephData=data}})',
  { document: { addEventListener() {} } }, { timeout: 2000, filename: 'app.js' });
function near(actual, expected, tolerance=1e-9) {
  assert.ok(Math.abs(actual-expected)<=tolerance, 'Expected '+expected+' but received '+actual);
}

for (const [name,coords,expected] of [
  ['overhead', [0,0,0,0], 90],
  ['geometric horizon', [0,0,0,90], 0],
  ['opposite hemisphere', [0,0,0,180], -90],
  ['north pole', [90,30,20,-80],20],
  ['south pole', [-90,50,20,60],-20],
  ['longitude seam', [0,179,0,-179],88],
  ['same meridian', [35,50,-15,50],40]
]) test('Altitude in degrees / '+name,()=>near(model.altitudeAt(...coords),expected));

test('Longitude interpolation crosses zero in both directions',()=>{
  near(model.unwrapDeg(359,1),361);
  near(model.unwrapDeg(1,359),-1);
});

test('Half-hour interpolation uses the short arc and linear distance',()=>{
  const start='2027-01-01T00:00:00Z';
  model.setData({start,stepHours:1,rows:[[359,0,1,-2,380000],[1,4,359,2,382000]]});
  const r=model.astroAt(new Date(Date.parse(start)+1800000));
  near(r[0]%360,0);
  near(r[1],2);
  near(r[2],0);
  near(r[3],0);
  near(r[4],381000);
  assert.equal(model.astroAt(new Date(Date.parse(start)-1)),null);
  assert.equal(model.astroAt(new Date(Date.parse(start)+7200000)),null);
  model.setData(null);
});

test('No propellant and zero velocity change',()=>{
  near(model.dvCapability({dry:500,fuel:0,isp:300}),0);
  near(model.fuelForDV(0,500,300),0);
});
test('Mass ratio two gives 2.039 km/s at 300 s specific impulse',()=>{
  near(model.dvCapability({dry:500,fuel:500,isp:300}),2.03923554,0.00001);
});
test('Forward and inverse propellant calculations agree over 27 cases',()=>{
  for(const dry of [50,500,5000]) for(const ratio of [0.1,1,3]) for(const isp of [250,320,450]){
    const fuel=dry*ratio;
    const dv=model.dvCapability({dry,fuel,isp});
    near(model.fuelForDV(dv,dry+fuel,isp),fuel,1e-8);
  }
});
