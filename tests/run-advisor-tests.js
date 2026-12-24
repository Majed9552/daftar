/* daftar advisor (المرشد) tests — plain Node, no dependencies. Run: node tests/run-advisor-tests.js
   Loads the app's data/engine layer plus engine.js into a vm (same harness as run-tests.js), builds
   Majed's real December 2026 state (sprint after dec2026-v1/v2, entries after dec2026-v3, the Scotia
   December payment recorded by v2) and checks every advisor rule against it. */
"use strict";
const fs=require("fs"),vm=require("vm"),assert=require("assert"),path=require("path");
const root=path.join(__dirname,"..");
const html=fs.readFileSync(path.join(root,"index.html"),"utf8");
const m=html.match(/<script>\n"use strict";([\s\S]*?)<\/script>/);
assert(m,"main script found");
const prelude=m[1].split("/* ---------- UI plumbing")[0];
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
/* ---- fixture: Majed's December 2026 after channel packages v1+v2+v3 ---- */
S.items=[];S.order=[];S.payments=[];S.planned=[];S.reserves=[];S.rules=[];S.entries={};
S.items.push({id:"scotia",kind:"debt",dtype:"installment",name:"سكوشيا",balance:9356.52,amount:500,day:25,start:null});
S.order.push("scotia");
S.payments.push({id:"scotia-2026-12-19",item:"scotia",amount:500.83,date:"2026-12-19",note:"دفعة ديسمبر — مقاصة بنك 400.83 + تحويل 100 (مرجع H57175509)",ptype:"regular"});
S.planned.push({id:"pl-scotia-25",item:"scotia",date:"2026-12-25",amount:500});
S.rules=[
"سباق الديون بالترتيب: بند يُقفل يختفي نهائيًا، وبند مجنّب كاملًا يقف «مغطّى»، وبند واحد «مفتوح» يستقبل كل دخل جديد تلقائيًا حتى يكتمل.",
"إذا اكتمل البند المفتوح وكل ما قبله مغطّى: أي دخل جديد «فائض» ينتظر قرار ماجد بفتح بند جديد — التطبيق ما يفتح بندًا من نفسه.",
"دفعات Intact تروح لـIntact مباشرة — أبدًا لا لـARM.",
"سكوشيا: الدفعة الشهرية تُدفع في البطاقة مباشرة — أبدًا لا لحساب وكالة التحصيل ولا عبر رابطها.",
"كاش الإيجار ما يُترك في حساب سكوشيا الجاري — معرّض لمقاصة البنك ما دامت البطاقة متأخرة.",
"الرخص رخصتان منفصلتان: رخصة التاكسي مدفوعة ومنجزة من 3 ديسمبر 2026 وبطاقتها وصلت — لا تظهر كبند مفتوح أبدًا. رخصة القيادة 213.01$ قبل 1 يناير 2027 هي الرخصة الوحيدة غير المدفوعة."];
S.sprint={title:"سباق الديون — ديسمبر 2026",surplus:0,
 queue:[
  {key:"intact-dec",name:"Intact — دفعة ديسمبر",amount:200,setAside:200,state:"covered",due:"2026-12-31",note:"مجنّبة كاملة. تُدفع لـIntact مباشرة، أبدًا لا لـARM"},
  {key:"natbank-dec",name:"البنك الوطني — دفعة الاتفاقية",amount:323,setAside:323,state:"covered",due:"2026-12-28",note:"مجنّبة كاملة. اتصل بالتحصيل قبل الدفع"},
  {key:"rent-dec",name:"الإيجار",amount:2000,setAside:777,state:"open",due:null,note:"البند المفتوح الحالي (آلية 100 صباحي + 100 مسائي)"}],
 upcoming:[
  {name:"تجديد رخصة القيادة",amount:213.01,date:"2026-12-31",note:"قبل 1 يناير 2027 — رخصة القيادة، وهي الرخصة الوحيدة غير المدفوعة. رخصة التاكسي مدفوعة ومنجزة من 3 ديسمبر 2026 وبطاقتها البلاستيكية وصلت — مقفلة ولا تُعرض هنا."},
  {name:"متأخرات تويوتا — نوفمبر + ديسمبر 2026",amount:1606.36,date:"2027-01-01",note:"بقية نوفمبر 737.60$ + ديسمبر 868.76$ = 1,606.36$ — تُدفع بداية يناير 2027 كبند أول في يناير بعد إقفال إيجار ديسمبر (قرار ماجد 24 ديسمبر)"},
  {name:"مخالفة 914341676",amount:97,date:"2027-01-19",note:"تُدفع أونلاين قبل 19 يناير 2027 (جلسة 22 يناير)"},
  {name:"مخالفة 866651553",amount:112,date:"2027-01-31",note:"معترض عليها — قرار ماجد: دفعها خلال يناير 2027"},
  {name:"أقساط تويوتا — يناير 2027",amount:868.76,date:null,note:"مرنة بقرار ماجد: تُدفع في يناير إن توفرت سيولة، أو تُرحَّل لفبراير 2027"},
  {name:"مخالفة 345984634",amount:112,date:null,note:"متنازع عليها — إقرار عدم ذنب قُدّم أونلاين 22 ديسمبر 2026، بانتظار إشعار جلسة. لا تُدفع"},
  {name:"Anytime Fitness — Kingston",amount:181.24,date:null,note:"معلّقة — لا دفع قبل تأكيد كتابي بالإقفال وتحديث/حذف الإبلاغ الائتماني"}]};
const E=(inc,fuel)=>({inc,fuel:fuel||0,food:0,other:0,hrs:0,note:""});
S.entries={"2026-12-01":E(70),"2026-12-02":E(55),"2026-12-04":E(80),"2026-12-05":E(65),"2026-12-06":E(45),
"2026-12-07":E(75),"2026-12-08":E(60),"2026-12-09":E(100),"2026-12-10":E(100),"2026-12-12":E(100),
"2026-12-13":E(70),"2026-12-14":E(50),"2026-12-15":E(65),"2026-12-16":E(50),"2026-12-17":E(55),
"2026-12-18":E(100.83),"2026-12-19":E(150),"2026-12-20":E(254,84),"2026-12-22":E(200),"2026-12-23":E(120),"2026-12-24":E(130)};
const before=canon(S);
const R=advisorReport({today:"2026-12-24",hour:15,limit:50});
if(canon(S)!==before)throw new Error("advisorReport mutated state");
/* focus: rent, 777 of 2000, deadline = month end (due is null) */
if(!R.focus||R.focus.name!=="الإيجار")throw new Error("focus not rent: "+JSON.stringify(R.focus));
if(R.focus.left!==1223||R.focus.setAside!==777)throw new Error("focus amounts wrong: "+R.focus.left);
if(R.focus.deadline!=="2026-12-31"||R.focus.daysLeft!==7)throw new Error("focus deadline wrong: "+R.focus.deadline);
if(R.focus.reqPerDay!==152.88)throw new Error("reqPerDay wrong: "+R.focus.reqPerDay+" (1223/8)");
if(R.focus.todayGoal.am!==100||R.focus.todayGoal.pm!==100||R.focus.todayGoal.total!==200)throw new Error("today goal not 100+100");
/* pace from his own log: last 7 entry days (24,23,22,20,19,18,17) net 925.83 -> 132.26/day */
if(!R.pace||R.pace.perDay!==132.26)throw new Error("pace wrong: "+JSON.stringify(R.pace));
if(R.focus.projDate!=="2027-01-03"||R.focus.projDelta!==3)throw new Error("projection wrong: "+R.focus.projDate+" / "+R.focus.projDelta);
const paceAlert=R.all.find(a=>a.cat==="pace");
if(!paceAlert)throw new Error("pace alert missing (projection is 3 days late)");
if(!paceAlert.calc.includes("10 يوم"))throw new Error("pace calc lacks derivation: "+paceAlert.calc);
/* dues in 7 days: NatBank 28 (covered), Intact 31 (covered), licence 31 (upcoming); Toyota Jan 1 is 8 days out */
if(R.dues.length!==3)throw new Error("dues count wrong: "+JSON.stringify(R.dues.map(d=>d.name)));
if(R.dues[0].name.indexOf("البنك الوطني")!==0||R.dues[0].status!=="covered")throw new Error("first due wrong: "+JSON.stringify(R.dues[0]));
const lic=R.dues.find(d=>d.name==="تجديد رخصة القيادة");
if(!lic||lic.status!=="next"||lic.left!==213.01)throw new Error("licence due wrong: "+JSON.stringify(lic));
const intact=R.dues.find(d=>d.name.indexOf("Intact")===0);
if(!intact||intact.status!=="covered")throw new Error("intact due wrong");
/* duplicate-payment protection: Scotia paid 500.83 on Dec 19, a Dec 25 line still stands */
const dup=R.all.find(a=>a.cat==="duplicate");
if(!dup)throw new Error("duplicate alert missing for Scotia");
if(!dup.title.includes("سكوشيا")||!dup.title.includes("لا تدفع ثانية")||!dup.title.includes("19 ديسمبر"))throw new Error("duplicate title wrong: "+dup.title);
if(dup.date!=="2026-12-25")throw new Error("duplicate date wrong: "+dup.date);
if(!dup.calc.includes("501")||!dup.calc.includes("500"))throw new Error("duplicate calc lacks amounts: "+dup.calc);
/* nothing overdue and no cluster on Dec 24 in this state */
if(R.all.some(a=>a.cat==="overdue"))throw new Error("phantom overdue alert on Dec 24");
if(R.all.some(a=>a.cat==="cluster"))throw new Error("phantom cluster alert on Dec 24");
/* contextual standing rules: Intact -> never ARM; rent (focus) -> Scotia offset rule */
const ruleAlerts=R.all.filter(a=>a.cat==="rule");
if(ruleAlerts.length!==3)throw new Error("expected exactly 3 rule alerts, got "+ruleAlerts.length+": "+JSON.stringify(ruleAlerts.map(a=>a.title)));
if(!ruleAlerts.some(a=>a.title.includes("Intact")&&a.why.includes("ARM")))throw new Error("Intact rule not surfaced");
if(!ruleAlerts.some(a=>a.title.includes("الإيجار")&&a.why.includes("مقاصة")))throw new Error("rent/offset rule not surfaced");
if(!ruleAlerts.some(a=>a.title.includes("رخصة القيادة")&&a.why.includes("رخصة التاكسي")))throw new Error("licence-separation rule not surfaced");
/* no-entry reminder: entry exists on Dec 24 -> silent; remove it -> fires only in the evening */
if(R.all.some(a=>a.cat==="noentry"))throw new Error("noentry fired despite a Dec 24 entry");
const keep24=S.entries["2026-12-24"];delete S.entries["2026-12-24"];
if(!advisorReport({today:"2026-12-24",hour:20,limit:50}).all.some(a=>a.cat==="noentry"))throw new Error("noentry missing at 20:00 with no entry");
if(advisorReport({today:"2026-12-24",hour:10,limit:50}).all.some(a=>a.cat==="noentry"))throw new Error("noentry fired in the morning");
S.entries["2026-12-24"]=keep24;
/* muting + cap */
const RM=advisorReport({today:"2026-12-24",hour:15,limit:50,muted:["rule","duplicate"]});
if(RM.all.some(a=>a.cat==="rule"||a.cat==="duplicate"))throw new Error("muted categories still shown");
const RL=advisorReport({today:"2026-12-24",hour:15,limit:2});
if(RL.alerts.length!==2||RL.more<1)throw new Error("cap/more wrong: "+RL.alerts.length+"/"+RL.more);
/* surplus decision card */
S.sprint.surplus=150;
const RS=advisorReport({today:"2026-12-24",hour:15,limit:50});
const sur=RS.all.find(a=>a.cat==="surplus");
if(!sur||!sur.title.includes("150")||!sur.why.includes("تجديد رخصة القيادة"))throw new Error("surplus alert wrong: "+JSON.stringify(sur));
S.sprint.surplus=0;
/* duplicate negative controls */
const keepPay=S.payments;S.payments=[];
if(advisorReport({today:"2026-12-24",hour:15,limit:50}).all.some(a=>a.cat==="duplicate"))throw new Error("duplicate fired with no payment recorded");
S.payments=keepPay;const keepPlanned=S.planned;S.planned=[];
if(advisorReport({today:"2026-12-24",hour:15,limit:50}).all.some(a=>a.cat==="duplicate"))throw new Error("duplicate fired with no standing obligation");
S.planned=keepPlanned;
/* Dec 29: licence is 2 days out and uncovered -> critical + local-notify list */
const R29=advisorReport({today:"2026-12-29",hour:12,limit:50});
const crit=R29.all.find(a=>a.cat==="critical"&&a.title.includes("رخصة القيادة"));
if(!crit)throw new Error("critical alert missing for licence on Dec 29");
if(!R29.notify.some(n=>n.text.includes("تجديد رخصة القيادة")))throw new Error("notify list missing licence");
if(R29.all.some(a=>a.cat==="critical"&&a.title.includes("البنك الوطني")))throw new Error("covered NatBank flagged critical");
/* Dec 29: the OLD Toyota notice deadline (Dec 27) has passed, but the arrears were deferred BY HIS
   DECISION to Jan 1 -> status deferred, never alarmed as overdue for the cancelled date */
const toy29=R29.dues.find(d=>d.name.indexOf("تويوتا")>=0);
if(!toy29||toy29.status!=="deferred")throw new Error("Toyota not marked deferred on Dec 29: "+JSON.stringify(toy29));
if(R29.all.some(a=>a.cat==="overdue"&&a.title.includes("تويوتا")))throw new Error("deferred Toyota alarmed as overdue on Dec 29");
/* Jan 5: judged ONLY by its new date — past Jan 1 unpaid it becomes a live problem (late), exactly
   like the app's statusFor; the cancelled Dec 27 date never plays a role */
const R15=advisorReport({today:"2027-01-05",hour:12,limit:50});
const toy=R15.dues.find(d=>d.name.indexOf("تويوتا")>=0);
if(!toy||toy.status!=="late"||toy.date!=="2027-01-01")throw new Error("Toyota not judged by its new date on Jan 5: "+JSON.stringify(toy));
if(!R15.all.some(a=>a.cat==="overdue"&&a.title.includes("رخصة القيادة")))throw new Error("licence should be overdue on Jan 5 (control)");
/* cluster: synthetic heavy week vs thin income */
S.items=[];S.order=[];S.payments=[];S.planned=[];S.rules=[];
S.entries={"2026-12-22":E(10),"2026-12-23":E(10),"2026-12-24":E(10)};
S.sprint={title:"اختبار",surplus:0,queue:[{key:"big",name:"بند كبير",amount:5000,setAside:0,state:"open",due:"2026-12-29",note:""}],upcoming:[]};
const RC=advisorReport({today:"2026-12-24",hour:12,limit:50});
if(!RC.all.some(a=>a.cat==="cluster"))throw new Error("cluster alert missing in heavy-week scenario");
"OK"`;
const out=vm.runInContext(driver,sb,{filename:"advisor-driver.js"});
assert.strictEqual(out,"OK");
new vm.Script(engine,{filename:"engine.js"});
console.log("ALL ADVISOR TESTS PASS: focus+goal 100+100, pace from his log, projection vs deadline, dues statuses, Scotia duplicate protection (+negative controls), Toyota deferred-by-decision never overdue, critical<=3d + notify list, cluster, contextual rules, no-entry evening reminder, mute + cap, surplus decision");
