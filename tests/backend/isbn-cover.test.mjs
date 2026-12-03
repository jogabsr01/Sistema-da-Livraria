import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {resolveIsbnCover} from '../../backend/isbn-cover.mjs';

const primary={url:'https://books.google.com/books/content?id=1',source:'Google'},secondary={url:'https://covers.openlibrary.org/b/isbn/9780306406157-M.jpg?default=false',source:'Open Library'};
const image=async(width,height)=>sharp({create:{width,height,channels:3,background:'#557744'}}).png().toBuffer();
const response=bytes=>new Response(bytes,{headers:{'content-type':'image/png'}});
test('valid primary image is chosen and re-encoded',async()=>{
 const valid=await image(100,150),cover=await resolveIsbnCover([primary,secondary],{fetchImpl:async()=>response(valid)});
 assert.equal(cover.source,'Google');assert.ok(cover.url.startsWith('https://'));assert.equal((await sharp(Buffer.from(cover.photo,'base64')).metadata()).format,'jpeg');
});
test('fallback is used for failed or 1x1 primary images',async()=>{
 const pixel=await image(1,1),valid=await image(100,150);
 for(const first of [()=>new Response('',{status:404}),()=>response(pixel)]){
  const cover=await resolveIsbnCover([primary,secondary],{fetchImpl:async url=>url===primary.url?first():response(valid)});assert.equal(cover.source,'Open Library');
 }
});
test('no cover is returned for invalid or unsafe images and redirects',async()=>{
 let calls=0;const pixel=await image(1,1);
 const result=await resolveIsbnCover([{url:'https://127.0.0.1/private',source:'unsafe'},primary,secondary],{fetchImpl:async url=>{calls++;return url===primary.url?new Response('',{status:302,headers:{location:'https://127.0.0.1/private'}}):response(pixel);}});
 assert.equal(result,null);assert.equal(calls,2);
});
test('timeouts do not prevent another provider from supplying a cover',async()=>{
 const valid=await image(100,150),result=await resolveIsbnCover([primary,secondary],{timeoutMs:20,fetchImpl:async url=>url===primary.url?new Promise(()=>{}):response(valid)});
 assert.equal(result.source,'Open Library');
});