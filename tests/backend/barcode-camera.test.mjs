import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const context=vm.createContext({});
vm.runInContext(await readFile(new URL('../../barcode-camera.js',import.meta.url),'utf8'),context);
const open=context.LivrariaBarcodeCamera.open;
test('ZXing reader enables TRY_HARDER and preserves EAN-13 and other catalog formats',()=>{
  let hints,interval;
  class Reader {constructor(value,delay){hints=value;interval=delay;}}
  const zxing={BarcodeFormat:{EAN_13:1,EAN_8:2,UPC_A:3,UPC_E:4,CODE_128:5,CODE_39:6,ITF:7},DecodeHintType:{POSSIBLE_FORMATS:2,TRY_HARDER:3},BrowserMultiFormatReader:Reader};
  const reader=context.LivrariaBarcodeCamera.createReader(zxing);
  assert.deepEqual(Array.from(hints.get(2)),[1,2,3,4,5,6,7]);assert.equal(hints.get(3),true);assert.equal(interval,250);assert.equal(reader.timeBetweenDecodingAttempts,250);
});
test('routine decode failures are distinguished from real camera errors',()=>{
  class NotFoundException extends Error {} class ChecksumException extends Error {} class FormatException extends Error {}
  const zxing={NotFoundException,ChecksumException,FormatException},expected=context.LivrariaBarcodeCamera.isExpectedDecodeError;
  for(const ErrorType of [NotFoundException,ChecksumException,FormatException])assert.equal(expected(new ErrorType(),zxing),true);
  assert.equal(expected({name:'NotFoundException'},zxing),true);assert.equal(expected(new Error('video failure'),zxing),false);
});
function camera(id='rear', modes=['continuous']) {
  const track={stopped:false, constraints:null, stop(){this.stopped=true;},getSettings(){return {deviceId:id};},getCapabilities(){return {focusMode:modes};},async applyConstraints(value){this.constraints=value;}};
  return {track,getTracks:()=>[track],getVideoTracks:()=>[track]};
}
test('camera falls back on rejected constraints and enables continuous focus',async()=>{
  const stream=camera(),calls=[];
  const media={async getUserMedia(request){calls.push(request);if(calls.length===1)throw Object.assign(new Error(),{name:'OverconstrainedError'});return stream;}};
  assert.equal(await open(media),stream);assert.equal(calls.length,2);assert.equal(calls[1].video.facingMode.ideal,'environment');assert.equal(stream.track.constraints.advanced[0].focusMode,'continuous');
});
test('camera prefers explicitly identified main rear over ultra-wide and releases old stream',async()=>{
  const wide=camera('wide'),main=camera('main'),calls=[];
  const media={async getUserMedia(request){calls.push(request);return calls.length===1?wide:main;},async enumerateDevices(){return [{kind:'videoinput',deviceId:'wide',label:'Back ultra wide'},{kind:'videoinput',deviceId:'main',label:'Back main camera'}];}};
  assert.equal(await open(media),main);assert.equal(wide.track.stopped,true);assert.equal(calls[1].video.deviceId.exact,'main');
});
test('unsupported focus and missing device enumeration do not break capture',async()=>{
  const stream=camera();stream.track.applyConstraints=async()=>{throw Error('unsupported');};
  assert.equal(await open({getUserMedia:async()=>stream}),stream);
});
test('failed main-lens switch falls back to environment camera',async()=>{
  const wide=camera('wide'),fallback=camera('fallback',[]);let calls=0;
  const media={async getUserMedia(){calls++;if(calls===2)throw Object.assign(new Error(),{name:'OverconstrainedError'});return calls===1?wide:fallback;},async enumerateDevices(){return [{kind:'videoinput',deviceId:'wide',label:'Back macro'},{kind:'videoinput',deviceId:'main',label:'Back main'}];}};
  assert.equal(await open(media),fallback);assert.equal(calls,3);assert.equal(wide.track.stopped,true);
});
test('cancelled permission request releases the camera',async()=>{
  const stream=camera();assert.equal(await open({getUserMedia:async()=>stream},()=>false),null);assert.equal(stream.track.stopped,true);
});
test('permission denial does not trigger repeated prompts',async()=>{
  let calls=0;await assert.rejects(open({getUserMedia:async()=>{calls++;throw Object.assign(new Error('denied'),{name:'NotAllowedError'});}}),{name:'NotAllowedError'});assert.equal(calls,1);
});