import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const bundle=await build({entryPoints:['src/lib/supabase.ts'],bundle:true,write:false,format:'esm',platform:'browser',define:{'import.meta.env':JSON.stringify({VITE_SUPABASE_URL:'https://cloud-test.invalid',VITE_SUPABASE_ANON_KEY:'test-public-key'})}});
const {loadStoreFromSupabase,syncSnapshotToSupabase}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
test('fresh-device cloud load sends the Owner token to every table and retains core records if an optional table fails',async()=>{
  const original=globalThis.fetch;const calls=[];
  globalThis.fetch=async(url,options)=>{
    const path=new URL(url);calls.push({path,headers:options.headers});
    assert.equal(options.headers.Authorization,'Bearer signed-owner-token');
    assert.equal(path.searchParams.get('owner_id'),'eq.owner-123');
    if(path.pathname.endsWith('/attendance_sessions'))return new Response('Missing optional table',{status:404});
    if(path.pathname.endsWith('/products'))return Response.json([{id:'p1',name:'Oxford Shirt',price:1000,stock:8}]);
    if(path.pathname.endsWith('/customers'))return Response.json([{id:'c1',name:'Customer One'}]);
    if(path.pathname.endsWith('/sales'))return Response.json([{id:'INV-1',total:1000,date:'2026-12-07',sale_items:[]}]);
    return Response.json([]);
  };
  try{
    const result=await loadStoreFromSupabase('owner-123','signed-owner-token');
    assert.equal(calls.length,12);assert.equal(result.products[0].name,'Oxford Shirt');
    assert.equal(result.customers[0].name,'Customer One');assert.equal(result.sales[0].id,'INV-1');
    assert.equal(result.loadWarnings.length,1);assert.match(result.loadWarnings[0],/attendance_sessions.*404/);
  }finally{globalThis.fetch=original;}
});

test('cloud upsert handles empty HTTP 201 PostgREST responses without Unexpected end of JSON input',async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async()=>new Response('',{status:201});
  try{
    await syncSnapshotToSupabase('owner-123',{
      products:[],staff:[],attendance:[],customers:[],suppliers:[],sales:[],
      expenses:[],returns:[],purchases:[],movements:[],held:[],
      settings:{name:'Kyntrix POS',address:'',phone:'',gstin:'',prefix:'INV',gst:5,inclusive:false,upi:'',accent:'#059669',theme:'light',policy:'',logo:'',printer:'80mm',currency:'INR'},
      sequence:1001,
    },'signed-owner-token');
  }finally{globalThis.fetch=original;}
});

test('purchase archive retrieves older years beyond a server-limited first page',async()=>{
  const original=globalThis.fetch;const offsets=[];
  const records=Array.from({length:5},(_,i)=>({id:'purchase-'+i,date:i===4?'2021-07-14':'2026-12-08',quantity:1,price:100,product:'Oxford Shirt'}));
  globalThis.fetch=async(url,options)=>{
    const path=new URL(url);
    assert.equal(options.headers.Authorization,'Bearer signed-owner-token');
    if(!path.pathname.endsWith('/purchases'))return Response.json([]);
    assert.equal(path.searchParams.get('owner_id'),'eq.owner-123');
    assert.equal(path.searchParams.get('order'),'date.desc,id.asc');
    const offset=Number(path.searchParams.get('offset'));offsets.push(offset);
    const page=records.slice(offset,offset+2);
    return Response.json(page,{headers:{'content-range':`${offset}-${offset+page.length-1}/${records.length}`}});
  };
  try{
    const result=await loadStoreFromSupabase('owner-123','signed-owner-token');
    assert.deepEqual(offsets,[0,2,4]);assert.equal(result.purchases.length,5);
    assert.equal(result.purchases.at(-1).date,'2021-07-14');assert.deepEqual(result.loadWarnings,[]);
  }finally{globalThis.fetch=original;}
});
