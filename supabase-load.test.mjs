import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const bundle=await build({entryPoints:['src/lib/supabase.ts'],bundle:true,write:false,format:'esm',platform:'browser',define:{'import.meta.env':JSON.stringify({VITE_SUPABASE_URL:'https://cloud-test.invalid',VITE_SUPABASE_ANON_KEY:'test-public-key'})}});
const {loadStoreFromSupabase,loadStoreForStaffPublic,recordStaffSalePublic,syncSnapshotToSupabase,deleteProductFromSupabase,deleteStaffFromSupabase,dedupeCloudSaleItems,saveSaleToSupabase}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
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

test('syncSnapshotToSupabase commits sales and products before sale_items and uses unique item UUIDs',async()=>{
  const original=globalThis.fetch;
  const order=[];
  const uploadedBodies={};
  globalThis.fetch=async(url,options)=>{
    const path=new URL(url).pathname.replace('/rest/v1/','');
    if(options.method==='POST'){
      order.push(path);
      if(options.body)uploadedBodies[path]=JSON.parse(options.body);
    }else if(options.method==='DELETE'){
      order.push('DELETE:'+path);
    }
    return new Response('',{status:201});
  };
  try{
    const itemA={id:'prod-l',name:'CHECKED SHIRT',category:'Formal shirts',brand:'',size:'L',color:'',price:635,mrp:635,cost:300,gst:0,stock:7,min:5,sku:'KYN-068936-L',image:'',supplier:'',hsn:''};
    await syncSnapshotToSupabase('owner-123',{
      products:[itemA],
      staff:[],attendance:[],customers:[{id:'c1',name:'9544469453',phone:'9544469453',email:'',address:''}],suppliers:[],
      sales:[
        {id:'INV-10001',date:'2026-12-21T08:09:00Z',customer:'9544469453',items:[{product:itemA,qty:1,discount:135}],mrpTotal:635,subtotal:635,discount:135,afterDiscount:500,tax:0,total:500,payment:'Cash',cashier:'Store Owner'},
        {id:'INV-21001',date:'2026-12-21T08:15:00Z',customer:'9544469453',items:[{product:itemA,qty:1,discount:0}],mrpTotal:635,subtotal:635,discount:0,afterDiscount:635,tax:0,total:635,payment:'UPI',cashier:'Store Owner'},
      ],
      expenses:[],returns:[{id:'ret-1',invoice:'INV-10001',date:'2026-12-21',productId:'prod-l',product:'CHECKED SHIRT',qty:1}],purchases:[],movements:[],held:[],
      settings:{name:'HITLER',address:'',phone:'',gstin:'',prefix:'INV',gst:0,inclusive:true,upi:'',accent:'#059669',theme:'light',policy:'',logo:'',printer:'80mm',currency:'INR'},
      sequence:1003,
    },'signed-owner-token');
    assert.ok(order.indexOf('products')<order.indexOf('sales'));
    assert.ok(order.indexOf('sales')<order.indexOf('sale_items'));
    assert.ok(order.indexOf('sales')<order.indexOf('returns'));
    assert.ok(order.includes('DELETE:sale_items'));
    assert.equal(uploadedBodies.sale_items.length,2);
    assert.equal(uploadedBodies.sale_items[0].unit_cost,300);
    assert.notEqual(uploadedBodies.sale_items[0].id,uploadedBodies.sale_items[1].id);
  }finally{globalThis.fetch=original;}
});

test('syncSnapshotToSupabase preserves existing cloud sale_items UUIDs so re-sync never duplicates lines',async()=>{
  const original=globalThis.fetch;
  let syncedItems=[];
  globalThis.fetch=async(url,options)=>{
    const path=new URL(url).pathname.replace('/rest/v1/','');
    if(path==='sale_items'&&options.method==='POST')syncedItems=JSON.parse(options.body);
    return new Response('',{status:201});
  };
  try{
    const prod={id:'prod-l',name:'CHECKED SHIRT',category:'Shirts',brand:'',size:'L',color:'',price:635,mrp:635,cost:300,gst:0,stock:7,min:5,sku:'KYN-L',image:'',supplier:'',hsn:''};
    await syncSnapshotToSupabase('owner-123',{
      products:[prod],staff:[],attendance:[],customers:[],suppliers:[],
      sales:[{id:'INV-1001',date:'2026-12-21',customer:'Walk-in',items:[{id:'db-existing-uuid-1',product:prod,qty:1,discount:135}],mrpTotal:635,subtotal:635,discount:135,afterDiscount:500,tax:0,total:500,payment:'Cash',cashier:'Owner'}],
      expenses:[],returns:[],purchases:[],movements:[],held:[],
      settings:{name:'HITLER',address:'',phone:'',gstin:'',prefix:'INV',gst:0,inclusive:true,upi:'',accent:'#059669',theme:'light',policy:'',logo:'',printer:'80mm',currency:'INR'},
      sequence:1002,
    },'signed-owner-token');
    assert.equal(syncedItems.length,1);
    assert.equal(syncedItems[0].id,'db-existing-uuid-1');
  }finally{globalThis.fetch=original;}
});

test('deleteProductFromSupabase and deleteStaffFromSupabase issue owner-scoped DELETE requests',async()=>{
  const original=globalThis.fetch;
  const requests=[];
  globalThis.fetch=async(url,options)=>{
    requests.push({url:String(url),method:options.method,auth:options.headers.Authorization});
    return new Response(null,{status:204});
  };
  try{
    assert.equal(await deleteProductFromSupabase('owner-1','prod-1','tok-1'),true);
    assert.equal(await deleteStaffFromSupabase('owner-1','staff-1','tok-1'),true);
    assert.equal(requests[0].method,'DELETE');
    assert.match(requests[0].url,/\/rest\/v1\/products\?owner_id=eq\.owner-1&id=eq\.prod-1/);
    assert.equal(requests[1].method,'DELETE');
    assert.match(requests[1].url,/\/rest\/v1\/staff_members\?owner_id=eq\.owner-1&id=eq\.staff-1/);
  }finally{globalThis.fetch=original;}
});

test('dedupeCloudSaleItems repairs duplicate INV-1001 rows when summed MRP exceeds invoice MRP',()=>{
  const raw=[
    {id:'rand-uuid-1',sale_id:'INV-1001',product_id:'prod-l',sku:'KYN-068936-L',size:'L',qty:1,unit_mrp:635,unit_price:635,discount:135},
    {id:'rand-uuid-2',sale_id:'INV-1001',product_id:'prod-l',sku:'KYN-068936-L',size:'L',qty:1,unit_mrp:635,unit_price:635,discount:135},
  ];
  const fixed=dedupeCloudSaleItems('INV-1001',635,raw);
  assert.equal(fixed.repaired,true);
  assert.equal(fixed.items.length,1);

  const validMulti=dedupeCloudSaleItems('INV-1002',1270,raw);
  assert.equal(validMulti.repaired,false);
  assert.equal(validMulti.items.length,2);
});

test('syncSnapshotToSupabase nullifies deleted product_id/staff_id and saves sale_items even with stale refs',async()=>{
  const original=globalThis.fetch;
  const bodies={};
  const order=[];
  globalThis.fetch=async(url,options)=>{
    const path=new URL(url).pathname.replace('/rest/v1/','');
    if(options.method==='POST'){
      order.push(path);
      if(options.body)bodies[path]=JSON.parse(options.body);
    }
    return new Response('',{status:201});
  };
  try{
    const liveProd={id:'live-1',name:'5-SLEEVE 3',category:'Shirts',brand:'',size:'XL',color:'',price:595,mrp:595,cost:350,gst:0,stock:3,min:5,sku:'5S-XL',image:'',supplier:'',hsn:''};
    const deletedProd={...liveProd,id:'deleted-prod'};
    await syncSnapshotToSupabase('owner-123',{
      products:[liveProd],
      staff:[],
      attendance:[{id:'att-1',staffId:'deleted-staff',staffName:'Karthi',checkIn:'2026-12-21T08:00:00Z',checkOut:null,expiresAt:'2026-12-21T13:00:00Z',source:'face-id'}],
      customers:[],suppliers:[],
      sales:[{id:'INV-1002',date:'2026-12-22',customer:'9207608140',items:[{product:deletedProd,qty:1,discount:95}],mrpTotal:595,subtotal:595,discount:95,afterDiscount:500,tax:0,total:500,payment:'Cash',cashier:'OWNER SHOP',staffId:'deleted-staff'}],
      expenses:[],returns:[],purchases:[],movements:[],held:[],
      settings:{name:'HITLER',address:'',phone:'',gstin:'',prefix:'INV',gst:0,inclusive:true,upi:'',accent:'#059669',theme:'light',policy:'',logo:'',printer:'80mm',currency:'INR'},
      sequence:1003,
    },'signed-owner-token');
    assert.ok(order.indexOf('sales')<order.indexOf('sale_items'));
    assert.equal(bodies.attendance_sessions,undefined);
    assert.equal(bodies.sales[0].staff_id,null);
    assert.equal(bodies.sale_items[0].product_id,null);
    assert.equal(bodies.sale_items[0].unit_cost,350);
  }finally{globalThis.fetch=original;}
});

test('saveSaleToSupabase commits sale header before sale_items with validated FK',async()=>{
  const original=globalThis.fetch;
  const order=[];
  const bodies={};
  globalThis.fetch=async(url,options)=>{
    const path=new URL(url).pathname.replace('/rest/v1/','');
    order.push(path);
    if(options.body)bodies[path]=JSON.parse(options.body);
    return new Response('',{status:201});
  };
  try{
    const prod={id:'live-1',name:'5-SLEEVE 3',category:'Shirts',brand:'',size:'XL',color:'',price:595,mrp:595,cost:350,gst:0,stock:4,min:5,sku:'5S-XL',image:'',supplier:'',hsn:''};
    const ok=await saveSaleToSupabase('owner-123',{
      id:'INV-1002',date:'2026-12-22',customer:'9207608140',
      items:[{product:prod,qty:1,discount:95}],
      mrpTotal:595,subtotal:595,discount:95,afterDiscount:500,tax:0,total:500,payment:'Cash',cashier:'OWNER SHOP',
    },new Set(['live-1']),new Set(),'tok-1');
    assert.equal(ok,true);
    assert.deepEqual(order,['sales','sale_items']);
    assert.equal(bodies.sale_items[0].product_id,'live-1');
    assert.equal(bodies.sale_items[0].unit_cost,350);
  }finally{globalThis.fetch=original;}
});

test('loadStoreForStaffPublic and recordStaffSalePublic sync staff mobile bills without Owner JWT',async()=>{
  const original=globalThis.fetch;
  const calls=[];
  globalThis.fetch=async(url,options)=>{
    const path=new URL(url).pathname;
    const body=options.body?JSON.parse(options.body):{};
    calls.push({path,body});
    if(path==='/rest/v1/rpc/record_staff_sale_from_device'){
      return new Response(JSON.stringify({ok:true,owner_id:'owner-1',sale_id:'INV-1026',next_sequence:1027}),{status:200});
    }
    if(path==='/rest/v1/rpc/load_store_for_staff'){
      return new Response(JSON.stringify({
        ok:true,
        owner_id:'owner-1',
        sequence:1027,
        settings:{name:'HITLER',prefix:'INV',gst:0,inclusive:true,upi:'kyntrix@upi',accent:'#059669',theme:'light',policy:'',logo:'',printer:'80mm',currency:'INR'},
        products:[{id:'p1',name:'SHIRT',category:'Shirts',brand:'',size:'L',color:'',mrp:695,price:695,cost:0,gst:0,stock:5,min:2,sku:'S-L',image:'',supplier:'',hsn:''}],
        customers:[],
        staff:[],
        attendance:[],
        sales:[],
        returns:[],
      }),{status:200});
    }
    return new Response('{}',{status:200});
  };
  try{
    const prod={id:'p1',name:'SHIRT',category:'Shirts',brand:'',size:'L',color:'',price:695,mrp:695,cost:0,gst:0,stock:5,min:2,sku:'S-L',image:'',supplier:'',hsn:''};
    const rec=await recordStaffSalePublic('owner-1',{
      id:'INV-1025',date:'2026-12-24T12:00:00Z',customer:'9544469453',
      items:[{product:prod,qty:1,discount:95}],
      mrpTotal:695,subtotal:695,discount:95,afterDiscount:600,tax:0,total:600,payment:'Cash',cashier:'Karthi',staffId:'st-1',
    },{name:'9544469453',phone:'9544469453'});
    assert.equal(rec.ok,true);
    assert.equal(rec.saleId,'INV-1026');
    assert.equal(calls[0].body.p_sale.staffId,'st-1');

    const loaded=await loadStoreForStaffPublic('owner-1');
    assert.equal(loaded?.ownerId,'owner-1');
    assert.equal(loaded?.products?.length,1);
    assert.equal(loaded?.sequence,1027);
  }finally{globalThis.fetch=original;}
});

test('saveSaleToSupabase patches reduced product stock immediately and syncSnapshotToSupabase skips untouched products',async()=>{
  const original=globalThis.fetch;
  const requests=[];
  globalThis.fetch=async(url,options)=>{
    const u=new URL(url);
    requests.push({
      method:options.method||'GET',
      path:u.pathname,
      search:u.search,
      body:options.body?JSON.parse(options.body):null,
    });
    return new Response('',{status:201});
  };
  try{
    const prod={id:'live-1',name:'5-SLEEVE 3',category:'Shirts',brand:'',size:'XL',color:'',price:595,mrp:595,cost:350,gst:0,stock:5,min:5,sku:'5S-XL',image:'',supplier:'',hsn:''};
    await saveSaleToSupabase('owner-1',{
      id:'INV-1061',date:'2026-12-30T10:00:00Z',customer:'9544469453',
      items:[{product:prod,qty:2,discount:0}],
      mrpTotal:1190,subtotal:1190,discount:0,afterDiscount:1190,tax:0,total:1190,payment:'Cash',cashier:'OWNER SHOP',
    },new Set(['live-1']),new Set(),'tok-1',new Map([['live-1',3]]));

    const stockPatch=requests.find((r)=>r.method==='PATCH'&&r.path==='/rest/v1/products');
    assert.ok(stockPatch);
    assert.deepEqual(stockPatch.body,{stock:3});

    requests.length=0;
    await syncSnapshotToSupabase('owner-1',{
      products:[{...prod,stock:3}],
      staff:[],attendance:[],customers:[],suppliers:[],sales:[],expenses:[],returns:[],purchases:[],movements:[],held:[],
      staffCollections:[],
      settings:{name:'HITLER',address:'',phone:'',gstin:'',prefix:'INV',gst:0,inclusive:true,upi:'',accent:'#059669',theme:'light',policy:'',logo:'',printer:'80mm',currency:'INR'},
      sequence:1062,
    },'tok-1',{changedProductIds:new Set()});
    assert.equal(requests.some((r)=>r.path==='/rest/v1/products'),false);
  }finally{globalThis.fetch=original;}
});
