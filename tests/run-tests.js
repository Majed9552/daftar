/* daftar engine tests — plain Node, no dependencies. Run: node tests/run-tests.js
   Loads the app's data/engine layer (everything in index.html before the UI section) plus engine.js
   into a vm with in-memory storage, then checks reference numbers for a fixed scenario. */
"use strict";
const fs=require("fs"),vm=require("vm"),assert=require("assert"),path=require("path");
const root=path.join(__dirname,"..");
const html=fs.readFileSync(path.join(root,"index.html"),"utf8");
const m=html.match(/<script>\n"use strict";([\s\S]*?)<\/script>/);
assert(m,"main script found");
const prelude=m[1].split("/* ---------- UI plumbing")[0];
assert(prelude.includes("function simulate")===false,"engine moved out of index.html");
const engine=fs.readFileSync(path.join(root,"engine.js"),"utf8");
const store={};
const sb={
  console,setTimeout,clearTimeout,TextEncoder,TextDecoder,
  localStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=String(v)},removeItem:k=>{delete store[k]},key:i=>Object.keys(store)[i],get length(){return Object.keys(store).length}},
  navigator:{onLine:true},window:{},toast:()=>{},autoOn:()=>true,fetch:()=>Promise.reject(new Error("offline in tests"))
};
sb.window=sb; vm.createContext(sb);
vm.runInContext(prelude+"\n"+engine,sb,{filename:"app.js"});
const driver=`
S.settings.dailyAvg=200; S.settings.workdays=26; S.settings.incomeMode="plan"; S.startDate=todayStr();
S.items.push({id:"d1",kind:"debt",dtype:"installment",name:"TestDebt",balance:1200,amount:100,day:15,rate:12,start:null});
S.order.push("d1");
const simF=simulate({fund:true});
if(!simF.months.length)throw new Error("no months");
const firstLine=simF.months[0].lines.find(l=>l.item==="d1");
if(!firstLine)throw new Error("first month has no payment line for the debt");
if(simF.payoff["d1"]!==ymOf(todayStr()))throw new Error("fund should close the 1200 debt in month 1, got "+simF.payoff["d1"]);
const sim0=simulate({fund:false});
const off=mBetween(ymOf(todayStr()),sim0.payoff["d1"]||"");
if(!(off>=11&&off<=18))throw new Error("installments-only payoff offset out of range: "+off);
S.reserves.push({id:"r1",date:todayStr(),amount:5000,kind:"in",purpose:FUND});
SIM=simulate({fund:true});
const rank=scoreAll(1000);
if(rank.length!==1||rank[0].score<0||rank[0].score>100)throw new Error("scoreAll bad rank");
const adv=advise();
if(!adv||adv.type!=="close"||adv.it.id!=="d1")throw new Error("advise should propose closing d1");
autoRun();
const ics=buildICS();
if(!ics.includes("BEGIN:VCALENDAR")||!ics.includes("VALARM"))throw new Error("ICS broken");
const sc1=extractScan("TOTAL 123.45\\nDate: 2026-12-01");
if(sc1.amount!==123.45||sc1.date!=="2026-12-01")throw new Error("extractScan EN failed: "+JSON.stringify(sc1));
const sc2=extractScan("15/03/2026 المجموع 40.00 و 99.99");
if(sc2.amount!==40||sc2.date!=="2026-03-15")throw new Error("extractScan AR failed: "+JSON.stringify(sc2));
const spec={sadadUpdate:"chan-test-1",entries:{"2026-12-20":{inc:250,fuel:30,food:10,other:0,hrs:8}}};
if(!applyChannelSpec(spec))throw new Error("channel spec not applied");
if(!S.entries["2026-12-20"]||S.entries["2026-12-20"].inc!==250)throw new Error("channel entry missing");
if(applyChannelSpec(spec))throw new Error("same ref applied twice");
if(applyChannelSpec({sadadUpdate:"chan-test-1",entries:{"2026-12-20":{inc:999}}}))throw new Error("dup ref with new payload applied");
if(S.entries["2026-12-20"].inc!==250)throw new Error("entry mutated by duplicate ref");
const pv=parseVoice("دخل 300 بنزين 40 أكل 15");
if(pv.inc!==300||pv.fuel!==40||pv.food!==15)throw new Error("parseVoice broken: "+JSON.stringify(pv));
/* v3.9: sprint mechanism (ordered items, covered/open, surplus), rulesAdd, spec payments */
const decSpec={sadadUpdate:"dec-test-1",rulesAdd:["قاعدة السباق أ","قاعدة السباق ب"],
  sprint:{title:"سباق تجريبي",surplus:0,queue:[
    {key:"a",name:"بند أ",amount:200,setAside:200,state:"covered"},
    {key:"b",name:"بند ب",amount:323,setAside:323,state:"covered"},
    {key:"r",name:"الإيجار",amount:2000,setAside:777,state:"open"}],
    upcoming:[{name:"بند لاحق",amount:100,date:"2027-01-10",note:"للعرض فقط"}]}};
if(!applyChannelSpec(decSpec))throw new Error("dec spec not applied");
if(!S.sprint||S.sprint.queue.length!==3)throw new Error("sprint missing");
if(!S.rules.includes("قاعدة السباق أ")||!S.rules.includes("قاعدة السباق ب"))throw new Error("rulesAdd missing");
if(!applySpec({sadadUpdate:"dec-test-1b",rulesAdd:["قاعدة السباق أ","قاعدة السباق ج"]}))throw new Error("rulesAdd spec 2 failed");
if(S.rules.filter(r=>r==="قاعدة السباق أ").length!==1||!S.rules.includes("قاعدة السباق ج"))throw new Error("rulesAdd duplicated a rule");
if(!applyChannelSpec({sadadUpdate:"dec-test-2",entries:{"2026-12-25":{inc:300,fuel:50,food:0,other:0,hrs:8}}}))throw new Error("routing spec failed");
let rent=S.sprint.queue.find(x=>x.key==="r");
if(rent.setAside!==1027||rent.state!=="open")throw new Error("routing to open item wrong: "+rent.setAside);
if(!applyChannelSpec({sadadUpdate:"dec-test-3",entries:{"2026-12-26":{inc:1500,fuel:0,food:0,other:0,hrs:9}}}))throw new Error("cover spec failed");
rent=S.sprint.queue.find(x=>x.key==="r");
if(rent.state!=="covered"||rent.setAside!==2000)throw new Error("open item not covered: "+JSON.stringify(rent));
if(S.sprint.surplus!==527)throw new Error("surplus wrong: "+S.sprint.surplus);
if(!applyChannelSpec({sadadUpdate:"dec-test-4",entries:{"2026-12-27":{inc:100,fuel:0,food:0,other:0,hrs:4}}}))throw new Error("surplus spec failed");
if(S.sprint.surplus!==627)throw new Error("surplus did not accumulate: "+S.sprint.surplus);
if(applyChannelSpec({sadadUpdate:"dec-test-4",entries:{"2026-12-27":{inc:100}}}))throw new Error("dup ref re-applied");
if(S.sprint.surplus!==627)throw new Error("dup ref changed surplus");
if(!applySpec({sadadUpdate:"dec-test-5",payments:[{id:"pay-t1",item:"d1",amount:50,date:"2026-12-10",note:"اختبار"}]}))throw new Error("payment spec failed");
if(S.payments.filter(p=>p.id==="pay-t1").length!==1)throw new Error("payment not recorded");
if(!applySpec({sadadUpdate:"dec-test-6",payments:[{id:"pay-t1",item:"d1",amount:50,date:"2026-12-10"}]}))throw new Error("payment spec 2 failed");
if(S.payments.filter(p=>p.id==="pay-t1").length!==1)throw new Error("payment duplicated");
/* v4.0: channel entry upsert — one entry per day, updated in place; sprint routing takes only the delta */
const sb0=S.sprint.surplus,en0=sum(Object.values(S.entries),e=>netOf(e));
if(!applyChannelSpec({sadadUpdate:"dec-test-7",entries:{"2026-12-28":{inc:100,fuel:0,food:0,other:0,hrs:5,note:"صباحي 100"}}}))throw new Error("upsert morning spec failed");
if(S.entries["2026-12-28"].inc!==100)throw new Error("morning entry wrong");
if(S.sprint.surplus!==sb0+100)throw new Error("morning routing wrong: "+S.sprint.surplus);
if(!applyChannelSpec({sadadUpdate:"dec-test-8",entries:{"2026-12-28":{inc:250,fuel:0,food:0,other:0,hrs:9,note:"صباحي 100 + مسائي 150"}}}))throw new Error("upsert evening spec failed");
if(S.entries["2026-12-28"].inc!==250)throw new Error("day entry not updated to its total: "+S.entries["2026-12-28"].inc);
if(Object.keys(S.entries).filter(k=>k==="2026-12-28").length!==1)throw new Error("day entry duplicated");
if(S.sprint.surplus!==sb0+250)throw new Error("delta routing wrong (double count?): "+S.sprint.surplus);
if(Math.round((sum(Object.values(S.entries),e=>netOf(e))-en0)*100)/100!==250)throw new Error("entries net delta of upserted day wrong");
if(applyChannelSpec({sadadUpdate:"dec-test-8",entries:{"2026-12-28":{inc:250}}}))throw new Error("upsert dup ref re-applied");
if(S.sprint.surplus!==sb0+250)throw new Error("dup ref changed surplus after upsert");
/* v4.1: unified status language (six states incl. deferred-by-decision) + real-cash breakdown */
const T41="2026-12-24";
if(statusFor({state:"covered",amount:200,setAside:200,due:"2026-12-31"},T41).key!=="covered")throw new Error("status covered wrong");
if(statusFor({state:"open",amount:2000,setAside:777,due:"2026-12-31"},T41).key!=="open")throw new Error("status open wrong");
if(statusFor({state:"closed",amount:100,setAside:100},T41).key!=="paid")throw new Error("status paid wrong");
if(statusFor({name:"قادم",amount:500,setAside:0,date:"2027-01-10"},T41).key!=="next")throw new Error("status next wrong");
if(statusFor({name:"متأخر",amount:500,setAside:100,due:"2026-12-20"},T41).key!=="late")throw new Error("status late wrong");
const toyota41={name:"متأخرات تويوتا",amount:1606.36,setAside:0,date:"2027-01-01",deferred:true,deferredTo:"2027-01-01",decisionRef:"قرار ماجد 24 ديسمبر 2026",oldDue:"2026-12-27"};
if(statusFor(toyota41,"2026-12-28").key!=="deferred")throw new Error("deferred Toyota misjudged by its cancelled old due");
if(statusFor(toyota41,"2027-01-02").key!=="late")throw new Error("deferred past its NEW due should be late");
if(statusFor({name:"مغطى ومتجاوز",amount:300,setAside:300,due:"2026-12-20"},T41).key!=="covered")throw new Error("covered past due must not flash late");
S.startCash=1300;S.entries={};S.payments=[];S.reserves=[];S.extras=[];
S.sprint={title:"سباق الديون",surplus:0,queue:[
 {key:"i",name:"Intact",amount:200,setAside:200,state:"covered",due:"2026-12-31"},
 {key:"n",name:"البنك الوطني",amount:323,setAside:323,state:"covered",due:"2026-12-28"},
 {key:"r",name:"الإيجار",amount:2000,setAside:777,state:"open"}],
 upcoming:[toyota41]};
const cb41=cashBreakdown();
if(cb41.total!==1300||cb41.covered!==523||cb41.accruing!==777||cb41.free!==0)throw new Error("cash breakdown wrong: "+JSON.stringify(cb41));
if(sprintMatch("متأخرات تويوتا — أكتوبر ونوفمبر وديسمبر")!==toyota41)throw new Error("sprintMatch Toyota wrong");
if(statusFor(sprintMatch("الإيجار"),T41).key!=="open")throw new Error("sprintMatch rent wrong");
S.entries["2026-12-24"]={inc:200,fuel:0,food:0,other:0,hrs:8,note:""};
const cb42=cashBreakdown();
if(cb42.total!==1500||cb42.free!==200||cb42.covered!==523||cb42.accruing!==777)throw new Error("cash breakdown must move with entries: "+JSON.stringify(cb42));
"OK"`;
const out=vm.runInContext(driver,sb,{filename:"driver.js"});
assert.strictEqual(out,"OK");
new vm.Script(m[1],{filename:"index-main.js"}); /* the full main script (incl. UI) must at least parse */
new vm.Script(engine,{filename:"engine.js"});
console.log("ALL TESTS PASS: simulate fund-close month 1, installments payoff window, scoreAll range, advise=close, autoRun, ICS, parseVoice, channel entries idempotent, OCR extract, sprint routing/cover/surplus, rulesAdd dedupe, spec payments idempotent, channel upsert delta routing, v4.1 status taxonomy (paid/covered/open/next/late/deferred-by-decision), v4.1 cash breakdown 1300=0+523+777, full-script syntax");
