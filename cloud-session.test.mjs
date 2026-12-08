import test from 'node:test';
import assert from 'node:assert/strict';
import {CloudSession,cloudErrorMessage,readCloudTable} from './src/lib/cloud-session.ts';
test('a fresh APK cannot upload its empty cache before the cloud finishes loading',()=>{
  const session=new CloudSession();
  assert.equal(session.canPush('owner','token'),false);
  const request=session.begin('owner','token');
  assert.equal(session.canPush('owner','token'),false);
  session.finish(request);
  assert.equal(session.canPush('owner','token'),true);
});
test('failed load leaves uploads disabled',()=>{
  const session=new CloudSession();const request=session.begin('owner','token');
  session.fail(request);assert.equal(session.canPush('owner','token'),false);
});
test('late requests cannot hydrate or unlock a different account',()=>{
  const session=new CloudSession();const old=session.begin('old','token1');
  const current=session.begin('new','token2');
  assert.equal(session.finish(old),false);
  assert.equal(session.canPush('old','token1'),false);
  session.finish(current);assert.equal(session.canPush('new','token2'),true);
  assert.equal(session.canPush('old','token1'),false);
  session.invalidate();assert.equal(session.canPush('new','token2'),false);
});
test('authentication errors explain how to recover instead of showing an empty store',()=>{
  assert.match(cloudErrorMessage(new Error('Supabase error (401): JWT expired')),/sign in again/);
  assert.match(cloudErrorMessage(new Error('permission denied for table products')),/denied access/);
});
test('a failed secondary table does not discard successfully fetched product records',async()=>{
  const warnings=[];
  const [products,attendance]=await Promise.all([
    readCloudTable('products',async()=>[{id:'product-1'}],warnings),
    readCloudTable('attendance',async()=>{throw new Error('Missing table')},warnings),
  ]);
  assert.deepEqual(products,[{id:'product-1'}]);assert.deepEqual(attendance,[]);
  assert.match(warnings[0],/attendance.*Missing table/);
});
