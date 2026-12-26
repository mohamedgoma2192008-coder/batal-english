'use strict';
const D=window.GAME_DATA||{curriculumBattles:[],generalBattles:[],reviewCards:[],pastExams:[],placement:[],miniGames:{}};
const $=s=>document.querySelector(s);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let token=localStorage.getItem('batal_token')||'';
let user=null;try{user=JSON.parse(localStorage.getItem('batal_user')||'null')}catch(e){}
const freshProgress=()=>({xp:0,gems:20,streak:0,freeze:1,lastDay:'',completed:{},mistakes:[],badges:[],quests:{},paidUntil:0,challengeDay:'',challengeCount:0,miniDay:'',placement:null,skills:{},qbank:{cycle:1,seen:{}}});
let P=freshProgress();try{P=Object.assign(freshProgress(),JSON.parse(localStorage.getItem('batal_progress')||'{}'))}catch(e){}
const today=()=>new Date().toISOString().slice(0,10);
const isPaid=()=>P.paidUntil>Date.now();
function togglePass(b){const i=b.parentElement.querySelector('input');i.type=i.type==='password'?'text':'password';b.textContent=i.type==='password'?'👁️':'🙈'}
function toast(m){const t=$('#toast');t.textContent=m;t.classList.remove('hidden');setTimeout(()=>t.classList.add('hidden'),3400)}
function scrollToId(id){document.getElementById(id).scrollIntoView({behavior:'smooth'})}
/* ---------- Hamburger menu ---------- */
function openDrawer(){$('#drawerWrap').classList.remove('hidden');$('#menuBtn').setAttribute('aria-expanded','true')}
function closeDrawer(){$('#drawerWrap').classList.add('hidden');$('#menuBtn').setAttribute('aria-expanded','false')}
$('#menuBtn').onclick=openDrawer;$('#drawerClose').onclick=closeDrawer;$('#drawerBackdrop').onclick=closeDrawer;
document.querySelectorAll('#drawer a').forEach(a=>a.addEventListener('click',closeDrawer));
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeDrawer()});
/* ---------- Question bank sampling ----------
   Free: no repeats within a session (unchanged).
   Paid: per-subscriber fresh bank. Every question a subscriber sees is
   remembered in their account progress (P.qbank.seen: hash -> cycle).
   Selection prefers never-seen questions, then questions from the oldest
   previous cycle; questions already seen in the current cycle come last,
   so they only repeat once the bank is exhausted. Redeeming a renewal
   code starts a new cycle, so the renewed subscriber gets a fresh bank
   of unseen questions first. */
const seenQ=new Set();
const qKey=q=>q.q||q.prompt||q.statement||q.word||JSON.stringify(q);
function qHash(q){const t=qKey(q)+'|'+(q.unit||q.theme||q.level||'')+'|'+(q.tier||q.type||'');let h=5381;for(let i=0;i<t.length;i++)h=((h<<5)+h+t.charCodeAt(i))>>>0;return h.toString(36)}
function qbank(){if(!P.qbank||typeof P.qbank!=='object')P.qbank={cycle:1,seen:{}};if(!P.qbank.seen)P.qbank.seen={};if(!P.qbank.cycle)P.qbank.cycle=1;return P.qbank}
function seenRank(q){const b=qbank(),c=b.seen[qHash(q)];let r=c==null?0:(c>=b.cycle?1000:1+c);if(q.cycle2&&b.cycle>=2&&r<1000)r-=500;return r}
let qbankSaveTimer;
function persistQBank(){try{localStorage.setItem('batal_progress',JSON.stringify(P))}catch(e){}if(token){clearTimeout(qbankSaveTimer);qbankSaveTimer=setTimeout(()=>api('saveProgress',{progress:P}).catch(()=>{}),800)}}
function markSeen(qs){if(!isPaid())return;const b=qbank();qs.forEach(q=>{b.seen[qHash(q)]=b.cycle});persistQBank()}
function shuffle(a){a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function sampleQuestions(pool,n){
  const tiers=['سهل','متوسط','صعب','مستوى الامتحان'];
  const want=[Math.ceil(n*.3),Math.ceil(n*.3),Math.floor(n*.2),0];want[3]=n-want[0]-want[1]-want[2];
  const picked=[];
  if(isPaid()){
    const ranked=shuffle(pool).sort((a,b)=>seenRank(a)-seenRank(b));
    tiers.forEach((t,i)=>{picked.push(...ranked.filter(q=>q.tier===t&&seenRank(q)<1000&&!picked.includes(q)).slice(0,want[i]))});
    if(picked.length<n)picked.push(...ranked.filter(q=>!picked.includes(q)).slice(0,n-picked.length));
    markSeen(picked);
  }else{
    let fresh=pool.filter(q=>!seenQ.has(qKey(q)));
    if(fresh.length<n){pool.forEach(q=>seenQ.delete(qKey(q)));fresh=[...pool]}
    tiers.forEach((t,i)=>{picked.push(...shuffle(fresh.filter(q=>q.tier===t)).slice(0,want[i]))});
    if(picked.length<n)picked.push(...shuffle(fresh.filter(q=>!picked.includes(q))).slice(0,n-picked.length));
    picked.forEach(q=>seenQ.add(qKey(q)));
  }
  return picked.sort((a,b)=>tiers.indexOf(a.tier)-tiers.indexOf(b.tier));
}

function inCycle2(){return isPaid()&&qbank().cycle>=2&&D.cycle2}
function unitPool(u){const base=(D.unitBanks&&D.unitBanks[u])||[];return inCycle2()?[...(D.cycle2.unitBanks[u]||[]),...base]:base}
function battlePool(sec,b){
  if(sec==='curriculum'&&D.unitBanks&&b.bankUnits)return b.bankUnits.flatMap(u=>unitPool(u));
  if(sec==='general'&&D.generalBank){const pool=inCycle2()?[...D.cycle2.generalBank,...D.generalBank]:D.generalBank;return b.theme?pool.filter(q=>q.theme===b.theme||q.theme==='Grammar'):pool}
  return b.questions||[];
}
function curriculumPool(){return D.unitBanks?Object.keys(D.unitBanks).flatMap(u=>unitPool(u)):D.curriculumBattles.flatMap(b=>b.questions)}
function generalPool(){if(!D.generalBank||!D.generalBank.length)return D.generalBattles.flatMap(b=>b.questions);return inCycle2()?[...D.cycle2.generalBank,...D.generalBank]:D.generalBank}
async function api(action,data={}){
  const r=await fetch('https://batal-english-api.batal-english.workers.dev/',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify({action,...data})});
  const j=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(j.error||'حصلت مشكلة، جرب تاني يا بطل');
  return j;
}
let saveTimer;
function save(){
  localStorage.setItem('batal_progress',JSON.stringify(P));
  renderStats();renderProfile();
  if(token){clearTimeout(saveTimer);saveTimer=setTimeout(()=>api('saveProgress',{progress:P}).catch(()=>{}),600)}
}
function touchStreak(){
  const t=today();if(P.lastDay===t)return;
  const y=new Date(Date.now()-864e5).toISOString().slice(0,10);
  if(P.lastDay===y)P.streak++;else if(P.lastDay&&P.freeze>0){P.freeze--;toast('استعملنا تجميد الستريك، سلسلتك في أمان ❄️')}else P.streak=1;
  P.lastDay=t;
}
function league(){return P.xp>=3000?'💎 ألماسي':P.xp>=1500?'🥇 ذهبي':P.xp>=700?'🥈 فضي':'🥉 برونزي'}
function renderStats(){
  $('#stats').innerHTML=`<span class="stat">🔥 ${P.streak}</span><span class="stat">⭐ ${P.xp} XP</span><span class="stat">💎 ${P.gems}</span><span class="stat">❤️ دوري ${league()}</span>${isPaid()?'<span class="stat">👑 مشترك</span>':''}`;
  $('#authBtn').textContent=user?('👋 '+user.name.split(' ')[0]):'سجّل دخول';
  if(typeof syncAdminBtn==='function')syncAdminBtn();
}
function levelFlames(i){return '🔥'.repeat(Math.min(4,1+Math.floor(i/2)))}
function renderMaps(){
  const mk=(arr,sec)=>arr.map((b,i)=>{
    const locked=!b.free&&!isPaid();const done=P.completed[b.id];
    return `<div class="level ${locked?'locked':''}"><div><b dir="ltr" style="display:inline-block;text-align:left">${locked?'🔒 ':done?'✅ ':''}${esc(b.title)}</b><br><small>${esc(b.desc||'')}</small><br><span class="flames">${levelFlames(i)}</span> <small>${b.free?'مجاني':'في الخطة'}</small></div><button class="btn ${locked?'gold':'primary'}" onclick="startBattle('${sec}',${i})">${locked?'افتح':'العب'}</button></div>`;
  }).join('');
  $('#currMap').innerHTML=mk(D.curriculumBattles,'curriculum');
  $('#genMap').innerHTML=mk(D.generalBattles,'general');
}
function renderReview(){
  const q=($('#reviewSearch').value||'').trim();
  $('#reviewGrid').innerHTML=D.reviewCards.filter(c=>!q||JSON.stringify(c).includes(q)).map((c,i)=>{
    const locked=!c.free&&!isPaid();
    return `<article class="card"><h3 dir="ltr" style="text-align:left">${locked?'🔒 ':''}${esc(c.title)}</h3>
    ${locked?`<p>شرح كامل: كلمات وقواعد وفخاخ امتحان وسؤال سريع.</p><button class="btn gold" onclick="openPaywall()">افتح في الخطة</button>`
    :`<p><b>أهم كلمات:</b></p><ul>${(c.vocab||[]).map(v=>`<li dir="ltr" style="text-align:left"><b>${esc(v[0])}</b> — <span dir="rtl">${esc(v[1])}</span></li>`).join('')}</ul>
      <p><b>القاعدة:</b> ${esc(c.grammar)}</p><p dir="ltr" style="text-align:left"><i>${esc(c.example)}</i></p>
      <p><b>⚠️ فخ امتحان:</b> ${esc((c.trap||'').replace(/^فخ الامتحان:\s*/,''))}</p>
      <button class="btn primary" onclick="quickCheck(${i})">سؤال سريع</button><div id="quick-${i}"></div>`}
    </article>`}).join('')||'<p>مفيش نتائج، جرب كلمة تانية.</p>';
}
let quickState={};
function quickCheck(i){
  const c=D.reviewCards[i],el=document.getElementById('quick-'+i);
  const bank=c.bankUnit?unitPool(c.bankUnit):null;
  const q=bank?sampleQuestions(bank,1)[0]:c.quick;
  quickState[i]={q:{q:q.q,options:q.options,answer:q.answer,why:q.whyCorrect||q.why}};
  const qq=quickState[i].q;
  el.innerHTML=`<p class="q">${esc(qq.q)}</p><div class="opts">${qq.options.map((o,j)=>`<button class="opt" onclick="answerQuick(${i},${j},this)">${esc(o)}</button>`).join('')}</div>
  <p><button class="btn ghost" onclick="quickCheck(${i})">سؤال تاني 🔁</button></p>`;
}
function answerQuick(i,j,btn){
  const c=quickState[i]||D.reviewCards[i];const ok=j===c.quick.answer;
  const opts=[...btn.parentElement.querySelectorAll('.opt')];
  if(opts.some(o=>o.disabled))return;
  opts.forEach((o,k)=>{o.disabled=true;if(k===c.quick.answer)o.classList.add('correct');else if(k===j)o.classList.add('wrong')});
  btn.parentElement.insertAdjacentHTML('afterend',`<div class="explain ${ok?'ok':'bad'}">${ok?'✅ صح! عاش يا بطل! 🎉':'❌ غلط يا بطل، متزعلش 💪 الإجابة الصح مظللة بالأخضر.'}<br>${esc(c.quick.why)}</div>`);
  if(ok){P.xp+=20;save();confetti(45)}
}
function renderExams(){
  $('#examGrid').innerHTML=D.pastExams.map((e,i)=>`<article class="card"><h3 dir="ltr" style="text-align:left">${esc(e.title)}</h3><p class="mini">${esc(e.label)}</p>
  <button class="btn primary" onclick="startExam(${i},true)">عينة مجانية</button>
  <button class="btn gold" onclick="${isPaid()?`startExam(${i},false)`:'openPaywall()'}">${isPaid()?'العب المجموعة كاملة':'🔒 الكاملة في الخطة'}</button></article>`).join('');
}
/* ---------- Downloadable PDF worksheets (paid) ----------
   Original exam-style questions from the game's own bank (not copied from
   any book). Rendered as a clean printable page; the browser's
   "Save as PDF" produces the file, so Arabic shaping stays perfect. */
function renderPdfs(){
  const el=$('#pdfGrid');if(!el)return;
  el.innerHTML=D.reviewCards.map(c=>{
    const n=unitPool(c.bankUnit).length;
    return `<article class="card"><h3 dir="ltr" style="text-align:left">${isPaid()?'':'🔒 '}${esc(c.title)}</h3>
    <p class="mini">${n} سؤال على نمط الامتحان · أسئلة وإجابات بالشرح في ملفين منفصلين</p>
    <p><button class="btn primary" onclick="downloadPdf('${c.bankUnit}','questions')">📄 حمّل الأسئلة PDF</button>
    <button class="btn gold" onclick="downloadPdf('${c.bankUnit}','answers')">✅ حمّل الإجابات PDF</button></p></article>`}).join('');
}
function downloadPdf(unit,kind){
  if(!isPaid())return openPaywall('ملفات الـ PDF دي من مميزات الخطة المدفوعة يا بطل 👑 افتح الخطة وحمّل أسئلة وإجابات كل وحدة.');
  const card=D.reviewCards.find(c=>c.bankUnit===unit)||{title:unit};
  const tiers=['سهل','متوسط','صعب','مستوى الامتحان'];
  const qs=[...unitPool(unit)].sort((a,b)=>tiers.indexOf(a.tier)-tiers.indexOf(b.tier));
  const letters=['a','b','c','d'];
  const isAns=kind==='answers';
  const secOf=q=>{const sk=(q.skill||'').toLowerCase();
    if(sk.includes('vocabulary'))return 'A) Vocabulary — كلمات الوحدة';
    if(sk.includes('synonym'))return 'B) Synonyms — مرادفات';
    if(sk.includes('use in sentence'))return 'C) Use in a Sentence — استخدام الكلمة في جملة';
    if(sk.includes('translation'))return 'D) Translation — ترجمة';
    return 'E) Grammar — قواعد الوحدة'};
  const order=['A)','B)','C)','D)','E)'];
  const grouped=[...qs].sort((a,b)=>order.indexOf(secOf(a).slice(0,2))-order.indexOf(secOf(b).slice(0,2))||tiers.indexOf(a.tier)-tiers.indexOf(b.tier));
  let lastSec='';
  const body=grouped.map((q,i)=>{const sec=secOf(q);const head=sec!==lastSec?`<h2 class="sec">${sec}</h2>`:'';lastSec=sec;
    return head+(isAns
    ? `<div class="qa"><p><b>${i+1}.</b> ${esc(q.q)}</p><p class="ans">✅ الإجابة: <b>${letters[q.answer]}) ${esc(q.options[q.answer])}</b></p><p class="why">${esc(q.whyCorrect)}</p></div>`
    : `<div class="qa"><p><b>${i+1}.</b> ${esc(q.q)} <span class="tier">${esc(q.tier||'')}</span></p><div class="opts">${q.options.map((o,j)=>`<span>${letters[j]}) ${esc(o)}</span>`).join('')}</div></div>`);
  }).join('');
  const title=`${card.title} — ${isAns?'Answers':'Questions'}`;
  const html=`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(title)} | بطل الإنجليزي</title>
  <style>body{font-family:system-ui,'Segoe UI',Tahoma,Arial,sans-serif;color:#1a1033;margin:28px;line-height:1.7}
  h1{font-size:22px;margin:0}.sub{color:#555;margin:4px 0 18px}
  .qa{border-bottom:1px solid #ddd;padding:10px 0;page-break-inside:avoid}
  .opts{display:grid;grid-template-columns:1fr 1fr;gap:4px 18px;margin-inline-start:18px}
  .tier{color:#888;font-size:12px}.sec{background:#efe9ff;border-inline-start:5px solid #7c3aed;padding:8px 12px;border-radius:8px;font-size:17px;margin:22px 0 6px;page-break-after:avoid}.ans{color:#15803d}.why{color:#444;margin-inline-start:18px}
  .bar{background:#fff7e6;border:1px solid #ffb400;border-radius:12px;padding:12px 16px;margin-bottom:18px}
  .bar button{background:#7c3aed;color:#fff;border:0;border-radius:10px;padding:10px 18px;font-weight:900;cursor:pointer}
  footer{margin-top:26px;color:#666;text-align:center}
  @media print{.bar{display:none}body{margin:12px}}</style></head><body>
  <div class="bar">📄 عشان تحفظ الملف: اضغط الزر واختار <b>«حفظ كـ PDF» / Save as PDF</b> <button onclick="window.print()">احفظ PDF</button></div>
  <h1 dir="ltr" style="text-align:right">🏆 ${esc(card.title)}</h1>
  <p class="sub">بطل الإنجليزي · ${isAns?'نموذج الإجابات بالشرح':'أسئلة تدريبية على نمط الامتحان'} · ${qs.length} سؤال · الاسم: __________</p>
  ${body}
  <footer>بطل الإنجليزي · <span dir="ltr">Developed by: Eng. Mohamed Gomaa</span></footer>
  <script>window.addEventListener('load',()=>setTimeout(()=>window.print(),400))<\/script>
  </body></html>`;
  const w=window.open('','_blank');
  if(!w)return toast('اسمح بالنوافذ المنبثقة عشان الملف يفتح يا بطل 📄');
  w.document.write(html);w.document.close();
}
function renderProfile(){
  $('#profileBox').innerHTML=user?`<b>أهلًا يا ${esc(user.name)} 👋</b><br>${esc(user.email)} · ${esc(user.phone||'')}<br>${isPaid()?'👑 خطتك شغالة لحد '+new Date(P.paidUntil).toLocaleDateString('ar-EG'):'انت على المجاني، افتح الخطة عشان كل حاجة.'}<br><br><button class="btn ghost" onclick="logout()">تسجيل خروج</button>`
    :`<b>بتلعب كضيف</b><br>اعمل حساب عشان تقدمك يتحفظ ويرجعلك من أي جهاز.<br><br><button class="btn primary" onclick="openAuth('signup')">اعمل حساب مجانًا</button>`;
  const q=P.quests[today()]||{};
  $('#quests').innerHTML=[['battle','العب معركة'],['challenge','العب تحدي صحاب'],['mini','العب لعبة مصغرة']].map(([k,t])=>`<p>${q[k]?'✅':'⬜'} ${t}</p>`).join('')+`<p class="mini">دوريك الأسبوعي: ${league()} · منطقة الصعود قريبة، كمل يا بطل!</p>`;
  $('#mistakes').innerHTML=P.mistakes.length?P.mistakes.slice(-8).reverse().map(m=>`<p>❌ ${esc(m.q)}<br><small>الصح: <b>${esc(m.correct)}</b> — ${esc(m.why)}</small></p>`).join(''):'لسه مفيش أخطاء، عاش يا بطل! 🎉';
  const sk=Object.entries(P.skills).sort((a,b)=>b[1]-a[1]);
  $('#weakness').innerHTML=isPaid()?(sk.length?sk.map(([k,v])=>`<p>${esc(k)}: ${v} غلطة — ركز عليها شوية</p>`).join(''):'مفيش نقاط ضعف باينة لسه.'):'🔒 تقرير كامل في الخطة المدفوعة.';
  $('#badges').innerHTML=P.badges.length?P.badges.map(b=>`<span class="chip">${esc(b)}</span>`).join(' '):'العب واكسب أول شارة 🏅';
}
function questDone(k){P.quests[today()]=P.quests[today()]||{};P.quests[today()][k]=true}
function badge(b){if(!P.badges.includes(b)){P.badges.push(b);toast('شارة جديدة: '+b)}}
function confetti(n){
  const c=document.createElement('div');c.className='confetti';
  const colors=['#ffb400','#7c3aed','#22c55e','#ef4444','#38bdf8'];
  for(let i=0;i<(n||70);i++){const el=document.createElement('i');el.style.left=Math.random()*100+'vw';el.style.background=colors[i%5];el.style.animationDelay=(Math.random()*.5)+'s';c.appendChild(el)}
  document.body.appendChild(c);setTimeout(()=>c.remove(),3200);
}
function openSheet(html){$('#sheet').innerHTML=html;$('#overlay').classList.remove('hidden')}
function closeSheet(){$('#overlay').classList.add('hidden');clearInterval(battleTimer)}
$('#overlay').addEventListener('click',e=>{if(e.target.id==='overlay')closeSheet()});

/* ---------- Battle engine ---------- */
let B=null,battleTimer=null;
const TIERS=['سهل','متوسط','صعب','مستوى الامتحان'];
function startBattle(sec,i){
  const b=(sec==='curriculum'?D.curriculumBattles:D.generalBattles)[i];
  if(!b.free&&!isPaid())return openPaywall();
  runBattle({title:b.title,questions:sampleQuestions(battlePool(sec,b),10),onWin:()=>{P.completed[b.id]=true;questDone('battle');badge('🏅 أول معركة')}});
}
function startExam(i,sample){
  const e=(inCycle2()&&D.cycle2.pastExams[i])?D.cycle2.pastExams[i]:D.pastExams[i];
  const qs=sample?e.questions.slice(0,2):(isPaid()?shuffle(e.questions).sort((a,b)=>seenRank(a)-seenRank(b)):e.questions);if(!sample)markSeen(qs);runBattle({title:e.title+(sample?' — عينة مجانية':''),questions:qs,onWin:()=>questDone('battle')});
}
function startChallenge(kind){
  if(!isPaid()){
    if(P.challengeDay!==today()){P.challengeDay=today();P.challengeCount=0}
    if(P.challengeCount>=1)return openPaywall('خلصت تحدي النهاردة المجاني يا بطل! الخطة بتفتح تحديات بلا حدود.');
  }
  const curr=curriculumPool(),gen=generalPool();
  const qs=kind==='curriculum'?sampleQuestions(curr,10):kind==='general'?sampleQuestions(gen,10)
    :[...sampleQuestions(curr,5),...sampleQuestions(gen,5)].sort((a,b)=>TIERS.indexOf(a.tier)-TIERS.indexOf(b.tier));
  runBattle({title:kind==='mixed'?'التحدي الميكس':kind==='curriculum'?'تحدي المنهج':'تحدي الإنجليزي العام',questions:qs,challenge:kind,
    onWin:score=>{questDone('challenge');if(!isPaid())P.challengeCount++;
      if(user)api('submitScore',{kind,score}).then(loadBoards).catch(()=>{});
      else toast('اعمل حساب عشان اسمك يطلع في لوحة الشرف 👑');
    }});
}
function runBattle(cfg){
  touchStreak();
  B={...cfg,idx:0,hearts:3,combo:0,score:0,monsterHp:100,confidence:false,answered:false,timeLeft:30};
  renderQuestion();
}
function renderQuestion(){
  clearInterval(battleTimer);
  if(B.idx>=B.questions.length)return finishBattle(true);
  if(B.hearts<=0)return finishBattle(false);
  const q=B.questions[B.idx];B.answered=false;
  B.timeLeft=q.tier==='مستوى الامتحان'?20:q.tier==='صعب'?25:35;
  const tierIdx=TIERS.indexOf(q.tier);
  openSheet(`<div class="arena" id="arena">
    <div class="chips"><span class="chip">${esc(B.title)}</span><span class="chip">سؤال ${B.idx+1}/${B.questions.length}</span>
    <span class="chip">❤️ ${'❤️'.repeat(B.hearts)}</span><span class="chip">🔥 كومبو x${B.combo}</span><span class="chip">⏱️ <b id="timer">${B.timeLeft}</b></span><span class="chip">⭐ ${B.score}</span></div>
    <div class="ladder">${TIERS.map((t,i)=>`<span class="rung ${i===tierIdx?'on':''}">${t}</span>`).join('←')}</div>
    <div class="fighters"><div class="fighter" id="hero">🦸</div><div class="fighter" id="monster">${B.idx===B.questions.length-1?'👹':'👾'}</div></div>
    <div class="hpbar"><div class="hpfill" style="width:${B.monsterHp}%"></div></div>
    <p class="mini">${esc(q.skill||'')} · ${B.idx===B.questions.length-1?'⚠️ سؤال فخ امتحان والبوس غضبان!':''}</p>
    <p class="q">${esc(q.q)}</p>
    <div class="opts">${q.options.map((o,i)=>`<button class="opt" onclick="answerBattle(${i},this)">${esc(o)}</button>`).join('')}</div>
    <div class="chips">
      <button class="btn ghost" id="confBtn" onclick="toggleConfidence()">🎯 أنا واثق +50 · تحدي الثقة</button>
      <button class="btn ghost" onclick="powerDelete()">💎 احذف اختيارين (10)</button>
      <button class="btn ghost" onclick="powerFreeze()">💎 جمّد الوقت (10)</button>
      <button class="btn ghost" onclick="powerHeart()">💎 قلب زيادة (15)</button>
    </div>
    <div id="feedback"></div>
    <p><button class="btn ghost" onclick="closeSheet()">اخرج من المعركة</button></p>
  </div>`);
  battleTimer=setInterval(()=>{
    B.timeLeft--;const el=$('#timer');if(el)el.textContent=B.timeLeft;
    if(B.timeLeft<=0){clearInterval(battleTimer);if(!B.answered)answerBattle(-1,null)}
  },1000);
}
function toggleConfidence(){B.confidence=!B.confidence;$('#confBtn').textContent=B.confidence?'🎯 تحدي الثقة شغال +50':'🎯 أنا واثق +50 · تحدي الثقة'}
function powerDelete(){
  if(P.gems<10)return toast('جواهرك مش كفاية يا بطل 💎');
  const q=B.questions[B.idx];let removed=0;
  document.querySelectorAll('.opt').forEach((el,i)=>{if(i!==q.answer&&removed<2){el.disabled=true;el.style.opacity=.3;removed++}});
  P.gems-=10;save();
}
function powerFreeze(){if(P.gems<10)return toast('جواهرك مش كفاية 💎');P.gems-=10;B.timeLeft+=15;save();toast('الوقت اتجمد شوية ❄️')}
function powerHeart(){if(P.gems<15)return toast('جواهرك مش كفاية 💎');P.gems-=15;B.hearts++;save();renderQuestionKeep()}
function renderQuestionKeep(){const idx=B.idx;renderQuestion();B.idx=idx}
function answerBattle(i,btn){
  if(B.answered)return;B.answered=true;clearInterval(battleTimer);
  const q=B.questions[B.idx];const ok=i===q.answer;
  document.querySelectorAll('.opt').forEach((el,j)=>{el.disabled=true;if(j===q.answer)el.classList.add('correct');else if(j===i)el.classList.add('wrong')});
  const arena=$('#arena');
  if(ok){
    B.combo++;const crit=B.combo>=3;const dmg=crit?34:20;
    B.monsterHp=Math.max(0,B.monsterHp-dmg);
    let pts=100+B.timeLeft*2+(crit?50:0);
    if(B.confidence){pts+=50}
    B.score+=pts;P.xp+=Math.round(pts/5);P.gems+=2;
    $('#hero').classList.add('attack');$('#monster').classList.add('hit');
    arena.insertAdjacentHTML('beforeend',`<div class="damage" style="top:120px;left:20%">-${dmg} ${crit?'CRITICAL!':''}</div>`);
    $('#feedback').innerHTML=`<div class="explain ok"><b>${crit?'ضربة قاتلة! On fire! 🔥':'✅ صح! عاش يا بطل! Great job! 🎉'}</b> +${pts} نقطة${B.confidence?' · كسبت نقاط الثقة 🎯':''}<br>
    <b>ليه الصح صح؟</b> ${esc(q.whyCorrect)}<br><b>ليه باقي الاختيارات غلط؟</b> ${esc(q.whyWrong)}</div>
    <p><button class="btn primary big" onclick="nextQuestion()">السؤال اللي بعده ←</button></p>`;
  }else{
    B.combo=0;B.hearts--;
    if(B.confidence)B.score=Math.max(0,B.score-50);
    $('#monster').classList.add('attack');arena.classList.add('shake');
    P.mistakes.push({q:q.q,correct:q.options[q.answer],why:q.whyCorrect});
    if(q.skill)P.skills[q.skill]=(P.skills[q.skill]||0)+1;
    $('#feedback').innerHTML=`<div class="explain bad"><b>${i===-1?'⏰ الوقت خلص!':'❌ غلط يا بطل، متزعلش 💪'}</b>${B.confidence?' · خسرت نقاط الثقة 🎯':''}<br>
    <b>الإجابة الصح:</b> ${esc(q.options[q.answer])}<br><b>ليه الصح صح؟</b> ${esc(q.whyCorrect)}<br>
    <b>ليه اختيارك غلط؟</b> ${esc(q.whyWrong)}</div>
    <p><button class="btn primary big" onclick="nextQuestion()">كمل ←</button></p>`;
  }
  const fill=document.querySelector('.hpfill');if(fill)fill.style.width=B.monsterHp+'%';
  if(ok)confetti(45);
  save();
  const fb=$('#feedback');if(fb)setTimeout(()=>fb.scrollIntoView({behavior:'smooth',block:'nearest'}),60);
}
function nextQuestion(){B.idx++;B.confidence=false;renderQuestion()}
function finishBattle(win){
  clearInterval(battleTimer);
  const stars=win?(B.hearts>=3?3:B.hearts===2?2:1):0;
  if(win){confetti();badge('🏆 بطل المعارك');if(B.onWin)B.onWin(B.score)}
  save();renderMaps();
  openSheet(`<div class="arena"><div style="font-size:5rem">${win?'🏆':'💪'}</div>
  <h2>${win?'Victory! Great job, champion! 🎉':'قريبة يا بطل، حاول تاني!'}</h2>
  <p style="font-size:2rem">${'⭐'.repeat(stars)}${'☆'.repeat(3-stars)}</p>
  <p>نقاطك: <b>${B.score}</b> · الصعوبة طلعت معاك لحد مستوى الامتحان 🔥</p>
  ${B.challenge?`<p><button class="btn gold big" onclick="shareChallenge('${B.challenge}',${B.score})">📤 اتحدى صاحبك يكسر رقمك</button></p>`:''}
  <p><button class="btn primary big" onclick="closeSheet()">ارجع للخريطة</button></p></div>`);
}
function shareChallenge(kind,score){
  const text=`أنا جبت ${score} نقطة في ${kind==='mixed'?'التحدي الميكس':kind==='curriculum'?'تحدي المنهج':'تحدي الإنجليزي العام'} في لعبة بطل الإنجليزي 🏆 تقدر تغلبني؟ العب مجانًا: ${location.href}`;
  if(navigator.share)navigator.share({title:'بطل الإنجليزي',text}).catch(()=>{});
  else{navigator.clipboard&&navigator.clipboard.writeText(text);toast('تم نسخ نص التحدي، ابعته لصاحبك 📤')}
}
function inviteFriend(){
  const text=`يلا نلعب بطل الإنجليزي 🏆 اتعلم إنجليزي كلعبة واغلبني في التحدي! ابدأ مجانًا: ${location.href}`;
  if(navigator.share)navigator.share({title:'بطل الإنجليزي',text}).catch(()=>{});
  else{navigator.clipboard&&navigator.clipboard.writeText(text);toast('تم نسخ الدعوة 📤')}
}
async function loadBoards(){
  for(const kind of ['curriculum','general','mixed']){
    try{const j=await api('leaderboard',{kind});
      document.getElementById('board-'+kind).innerHTML='<b>👑 لوحة الشرف</b><br>'+(j.board&&j.board.length?j.board.map((r,i)=>`${i+1}. ${esc(r.name)} — ${r.score}`).join('<br>'):'لسه فاضية، خليك أول بطل!');
    }catch(e){document.getElementById('board-'+kind).innerHTML='<b>👑 لوحة الشرف</b><br>سجّل دخول والعب عشان تطلع هنا.'}
  }
}

/* ---------- Placement test ---------- */
let PL=null;
const LEVELS=['A1','A2','B1','B2','C1'];
function startPlacement(){
  if(!isPaid())return openPaywall();
  PL={level:2,asked:0,correct:0,used:new Set(),answers:[],built:[]};
  nextPlacement();
}
function nextPlacement(){
  if(PL.asked>=30)return finishPlacement();
  const pool=(inCycle2()?[...D.cycle2.placement,...D.placement]:D.placement).map((q,i)=>({...q,_i:i})).filter(q=>!PL.used.has(q._i));
  const usedTypes=new Set(PL.answers.map(a=>a.type));
  pool.sort((a,b)=>(seenRank(a)*10+Math.abs(LEVELS.indexOf(a.level)-PL.level)+(usedTypes.has(a.type)?2:0)+Math.random()*.5)
    -(seenRank(b)*10+Math.abs(LEVELS.indexOf(b.level)-PL.level)+(usedTypes.has(b.type)?2:0)+Math.random()*.5));
  const q=pool[0];if(!q)return finishPlacement();
  PL.used.add(q._i);PL.q=q;PL.built=[];
  const head=`<div class="chips"><span class="chip">🎯 تحديد المستوى</span><span class="chip">سؤال ${PL.asked+1}</span><span class="chip">${esc(q.level)}</span></div>`;
  let body='';
  if(q.type==='choice'||q.type==='reading'||q.type==='picture'){
    body=`${q.passage?`<div class="explain">${esc(q.passage)}</div>`:''}<p class="q">${esc(q.prompt)}</p>
    <div class="opts">${q.options.map((o,i)=>`<button class="opt" onclick="answerPlacement(${i})">${esc(o)}</button>`).join('')}</div>`;
  }else if(q.type==='truefalse'){
    body=`<p class="q">${esc(q.prompt)}</p><div class="opts">
    <button class="opt" onclick="answerPlacement(true)">✅ صح</button><button class="opt" onclick="answerPlacement(false)">❌ غلط</button></div>`;
  }else if(q.type==='match'){
    body=`<p class="q">${esc(q.prompt)}</p><div class="opts">${q.options.map((o,i)=>`<button class="opt" onclick="answerPlacement(${i})">${esc(o)}</button>`).join('')}</div>`;
  }else if(q.type==='build'||q.type==='translate'||q.type==='translate-build'){
    body=`<p class="q">${esc(q.prompt)}</p><div class="explain" id="built" dir="ltr" style="text-align:left;min-height:54px"></div>
    <div class="words">${q.words.map((w,i)=>`<button class="word" onclick="pickWord(${i},this)">${esc(w)}</button>`).join('')}</div>
    <button class="btn primary" onclick="submitBuilt()">تمام، دي إجابتي</button> <button class="btn ghost" onclick="nextPlacementKeep()">امسح</button>`;
  }else if(q.type==='type'){
    body=`<p class="q">${esc(q.prompt)}</p><input class="input" id="typeAns" dir="ltr" autocomplete="off" placeholder="Type here...">
    <button class="btn primary" onclick="answerPlacement(document.getElementById('typeAns').value)">تمام</button>`;
  }else if(q.type==='listen'){
    body=`<p class="q">${esc(q.prompt)}</p><button class="btn gold big" onclick="speakText()">🔊 اسمع</button>
    <input class="input" id="typeAns" dir="ltr" autocomplete="off" placeholder="اكتب اللي سمعته...">
    <button class="btn primary" onclick="answerPlacement(document.getElementById('typeAns').value)">تمام</button>`;
  }
  openSheet(head+body+`<p class="mini">من غير شرح أثناء الاختبار عشان يقيس مستواك بجد، الشرح في التقرير.</p>`);
}
function nextPlacementKeep(){PL.built=[];PL.used.delete(PL.q._i);PL.asked--;nextPlacement()}
function pickWord(i,btn){PL.built.push(PL.q.words[i]);btn.disabled=true;btn.style.opacity=.3;$('#built').textContent=PL.built.join(' ')}
function submitBuilt(){answerPlacement(PL.built.join(' '))}
function speakText(){try{const u=new SpeechSynthesisUtterance(PL.q.audioText||PL.q.answer);u.lang='en-US';u.rate=.85;speechSynthesis.speak(u)}catch(e){toast('الصوت مش متاح على جهازك')}}
function norm(s){return String(s).trim().toLowerCase().replace(/[.!?,'"]/g,'').replace(/\s+/g,' ')}
function answerPlacement(val){
  const q=PL.q;let ok;
  if(typeof q.answer==='number')ok=val===q.answer;
  else if(typeof q.answer==='boolean')ok=val===q.answer;
  else ok=norm(val)===norm(q.answer);
  markSeen([q]);PL.asked++;if(ok){PL.correct++;PL.level=Math.min(4,PL.level+ (PL.asked%2?1:0))}else PL.level=Math.max(0,PL.level-1);
  PL.answers.push({q:q.prompt,ok,why:q.why,level:q.level,type:q.type});
  nextPlacement();
}
function finishPlacement(){
  const lvl=LEVELS[Math.max(0,Math.min(4,PL.level))];
  const desc={A1:'لسه بتبدأ، وده عادي جدًا. هنمشي معاك خطوة خطوة.',A2:'أساسك موجود، محتاج تبني عليه كل يوم.',B1:'مستوى كويس! تقدر تتعامل في مواقف كتير.',B2:'قوي يا بطل، قربت من الطلاقة.',C1:'مستوى متقدم، عاش يا بطل! 🏆'}[lvl];
  P.placement={level:lvl,date:today()};P.xp+=50;badge('🎯 عرفت مستواي');confetti();save();
  openSheet(`<div class="arena"><div style="font-size:4rem">🎯</div><h2>مستواك: ${lvl}</h2><p>${desc}</p>
  <p>جاوبت صح ${PL.correct} من ${PL.asked} · ابدأ من معارك الإنجليزي العام وكمل كل يوم 5 دقائق.</p>
  <div class="explain">${PL.answers.map(a=>`<p>${a.ok?'✅':'❌'} ${esc(a.q)}<br><small>${esc(a.why||'')}</small></p>`).join('')}</div>
  <button class="btn primary big" onclick="closeSheet();scrollToId('sections')">يلا نلعب</button></div>`);
}

/* ---------- Mini games ---------- */
function miniGate(){questDone('mini');save();return true}
function startMatching(){
  miniGate();const pairs=shuffle(D.miniGames.matching||[]).slice(0,6);
  const rights=[...pairs].sort(()=>Math.random()-.5);let sel=null,matched=0;
  $('#miniArea').innerHTML=`<div class="card"><h3>مطابقة كلمات</h3><div class="matchgrid">
  <div>${pairs.map((p,i)=>`<button class="opt" style="width:100%;margin:4px 0" data-l="${i}">${esc(p[0])}</button>`).join('')}</div>
  <div>${rights.map(p=>`<button class="opt" style="width:100%;margin:4px 0" data-r="${esc(p[1])}">${esc(p[1])}</button>`).join('')}</div></div><p id="matchMsg"></p></div>`;
  document.querySelectorAll('[data-l]').forEach(b=>b.onclick=()=>{sel=+b.dataset.l;document.querySelectorAll('[data-l]').forEach(x=>x.style.boxShadow='');b.style.boxShadow='0 0 0 3px var(--gold)'});
  document.querySelectorAll('[data-r]').forEach(b=>b.onclick=()=>{
    if(sel===null)return;
    if(pairs[sel][1]===b.dataset.r){b.classList.add('correct');matched++;P.xp+=10;if(matched===pairs.length){$('#matchMsg').textContent='عاش يا بطل! خلصت المطابقة 🎉';confetti()}save()}
    else{b.classList.add('wrong');setTimeout(()=>b.classList.remove('wrong'),600)}
    sel=null;document.querySelectorAll('[data-l]').forEach(x=>x.style.boxShadow='');
  });
  scrollToId('miniArea');
}
function startTrueFalse(){
  miniGate();let i=0,score=0;const items=shuffle(D.miniGames.trueFalse||[]).slice(0,10);
  const render=()=>{
    if(i>=items.length){$('#miniArea').innerHTML=`<div class="card arena"><h3>خلصت! 🎉</h3><p>نقاطك ${score}</p></div>`;confetti();return}
    const it=items[i];
    $('#miniArea').innerHTML=`<div class="card"><h3>صح / غلط بسرعة ⚡ ${i+1}/${items.length}</h3><p class="q">${esc(it.statement)}</p>
    <div class="opts"><button class="opt" id="tfT">✅ صح</button><button class="opt" id="tfF">❌ غلط</button></div><p id="tfMsg"></p></div>`;
    const ans=v=>{const ok=v===it.answer;
      const bT=$('#tfT'),bF=$('#tfF');bT.disabled=true;bF.disabled=true;
      (it.answer?bT:bF).classList.add('correct');
      if(!ok)(v?bT:bF).classList.add('wrong');
      if(ok){score+=20;P.xp+=10;confetti(45)}
      $('#tfMsg').innerHTML=`<div class="explain ${ok?'ok':'bad'}">${ok?'✅ صح! عاش يا بطل! 🎉':'❌ غلط يا بطل، متزعلش 💪 الإجابة الصح مظللة بالأخضر.'}<br>${esc(it.why)}</div>`;
      save();i++;setTimeout(render,2400)};
    $('#tfT').onclick=()=>ans(true);$('#tfF').onclick=()=>ans(false);
  };render();scrollToId('miniArea');
}
function startFalling(){
  miniGate();const items=shuffle(D.miniGames.falling||[]).slice(0,10);let i=0,score=0;
  const render=()=>{
    if(i>=items.length){$('#miniArea').innerHTML=`<div class="card arena"><h3>خلصت! 🎉 نقاطك ${score}</h3></div>`;confetti();return}
    const it=items[i];
    $('#miniArea').innerHTML=`<div class="card"><h3>إجابات ساقطة 🌧️</h3><p class="q">اختار معنى: <b dir="ltr">${esc(it.word)}</b></p>
    <div class="fallzone">${it.options.map((o,j)=>`<button class="btn primary falling" style="left:${8+j*30}%;top:-50px;animation-duration:${4.5-j*.4}s" data-j="${j}">${esc(o)}</button>`).join('')}</div></div>`;
    let done=false;
    const finish=ok=>{
      if(done)return;done=true;
      document.querySelectorAll('.falling').forEach((b,j)=>{b.disabled=true;b.style.animationPlayState='paused';
        if(j===it.answer)b.classList.add('correct');else if(b.dataset.picked)b.classList.add('wrong')});
      if(ok){score+=20;P.xp+=10;confetti(45);toast('✅ صح! عاش يا بطل! 🎉')}
      else toast('❌ غلط يا بطل، الصح مظلل بالأخضر 💪');
      save();i++;setTimeout(render,1800);
    };
    document.querySelectorAll('.falling').forEach(b=>b.onclick=()=>{b.dataset.picked='1';finish(+b.dataset.j===it.answer)});
    setTimeout(()=>{if(!done&&document.querySelector('.fallzone')){toast('⏰ الوقت خلص يا بطل');finish(false)}},5600);
  };render();scrollToId('miniArea');
}

/* ---------- Auth ---------- */
function openAuth(mode='login'){
  openSheet(`<h2>${mode==='signup'?'اعمل حسابك يا بطل 🎉':'أهلًا بيك تاني 👋'}</h2>
  <form id="authForm" autocomplete="on">
  ${mode==='signup'?`<label>اسمك</label><input class="input" name="name" required autocomplete="name" placeholder="اسمك">
  <label>رقم الموبايل (عشان نطابق تحويل فودافون كاش)</label><input class="input" name="phone" required autocomplete="tel" inputmode="tel" placeholder="01xxxxxxxxx">`:''}
  <label>الإيميل</label><input class="input" name="email" type="email" required autocomplete="username" placeholder="you@email.com">
  <label>كلمة السر</label><div style="position:relative"><input class="input" name="password" type="password" required minlength="6" autocomplete="${mode==='signup'?'new-password':'current-password'}" placeholder="••••••••"><button type="button" aria-label="إظهار كلمة السر" onclick="togglePass(this)" style="position:absolute;inset-inline-end:8px;top:50%;transform:translateY(-50%);background:none;border:none;font-size:1.2rem;cursor:pointer">👁️</button></div>
  <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" name="remember" checked> افتكرني على الجهاز ده</label>
  <p><button class="btn primary big" style="width:100%">${mode==='signup'?'اعمل الحساب':'سجّل دخول'}</button></p>
  </form>
  <p>${mode==='signup'?'عندك حساب؟ <a href="#" onclick="openAuth(\'login\');return false">سجّل دخول</a>':'جديد هنا؟ <a href="#" onclick="openAuth(\'signup\');return false">اعمل حساب مجانًا</a>'}</p>
  ${mode==='login'?`<p class="mini">نسيت كلمة السر؟ كلمنا واتساب وهنبعتلك كود استرجاع.</p>
  <form id="resetForm"><input class="input" name="email" type="email" placeholder="إيميلك" autocomplete="username">
  <input class="input" name="code" placeholder="كود الاسترجاع">
  <div style="position:relative"><input class="input" name="newPassword" type="password" placeholder="كلمة سر جديدة" autocomplete="new-password"><button type="button" aria-label="إظهار كلمة السر" onclick="togglePass(this)" style="position:absolute;inset-inline-end:8px;top:50%;transform:translateY(-50%);background:none;border:none;font-size:1.2rem;cursor:pointer">👁️</button></div>
  <button class="btn ghost">غيّر كلمة السر</button></form>`:''}`);
  $('#authForm').onsubmit=async e=>{
    e.preventDefault();const f=new FormData(e.target);
    try{
      const payload={email:f.get('email'),password:f.get('password'),remember:!!f.get('remember')};
      let j;
      if(mode==='signup')j=await api('signup',{...payload,name:f.get('name'),phone:f.get('phone'),guestProgress:P});
      else j=await api('login',payload);
      token=j.token;user=j.user;
      if(j.progress)P=Object.assign(freshProgress(),j.progress);if(user&&user.premiumUntil)P.paidUntil=Math.max(P.paidUntil||0,user.premiumUntil);
      localStorage.setItem('batal_token',token);localStorage.setItem('batal_user',JSON.stringify(user));
      touchStreak();save();renderAll();closeSheet();toast('أهلًا يا '+user.name.split(' ')[0]+' 👋 تقدمك محفوظ');
    }catch(err){toast(err.message)}
  };
  const rf=$('#resetForm');
  if(rf)rf.onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);
    try{await api('resetPassword',{email:f.get('email'),code:f.get('code'),newPassword:f.get('newPassword')});toast('تم تغيير كلمة السر، سجّل دخول بيها ✅')}
    catch(err){toast(err.message)}};
}
async function logout(){
  try{await api('logout')}catch(e){}
  token='';user=null;localStorage.removeItem('batal_token');localStorage.removeItem('batal_user');
  P=freshProgress();save();renderAll();toast('تم تسجيل خروجك، نشوفك قريب يا بطل 👋');
}
$('#authBtn').onclick=()=>user?scrollToId('me'):openAuth('login');

/* ---------- Paywall / payment ---------- */
function openPaywall(msg=''){
  openSheet(`<div class="arena"><div style="font-size:3.5rem">👑</div>
  <h2>افتح كل حاجة يا بطل</h2>${msg?`<p>${esc(msg)}</p>`:''}
  <p class="en" dir="ltr">One plan. All battles unlocked.</p>
  <div class="explain">✅ كل المعارك والبوس ومستوى الامتحان<br>✅ شرح ومراجعة المنهج كاملة<br>✅ امتحانات سابقة كاملة بنموذج إجابة<br>
  ✅ اختبار تحديد مستوى كامل<br>✅ تحديات بلا حدود ودفتر أخطاء وتقرير نقاط ضعف<br>✅ محتوى جديد كل شهر</div>
  <h3>100 جنيه / شهر <small>(حوالي 3 جنيه في اليوم)</small></h3>
  <div class="explain"><b>الدفع بفودافون كاش:</b><br>1) حوّل <b>100 جنيه</b> على الرقم
  <b dir="ltr" style="font-size:1.3rem">01013863682</b>
  <button class="btn ghost" onclick="navigator.clipboard&&navigator.clipboard.writeText('01013863682');toast('تم نسخ الرقم 📋')">انسخ الرقم</button><br>
  2) ابعت تأكيد الدفع تحت باسمك ورقمك اللي حولت منه.<br>
  3) هنبعتلك كود تفعيل يفتح الخطة 30 يوم.</div>
  ${user?`<form id="payForm">
    <label>اسمك</label><input class="input" name="name" required value="${esc(user.name)}" autocomplete="name">
    <label>الرقم اللي حولت منه</label><input class="input" name="phone" required value="${esc(user.phone||'')}" inputmode="tel" autocomplete="tel">
    <label>سكرين شوت التحويل (اختياري)</label><input class="input" name="shot" type="file" accept="image/*">
    <button class="btn gold big" style="width:100%">بعتّ التحويل، أكّد الدفع ✅</button></form>
  <hr><form id="redeemForm"><label>معاك كود تفعيل؟</label>
    <input class="input" name="code" required placeholder="BATAL-XXXXXX" dir="ltr">
    <button class="btn primary" style="width:100%">فعّل الخطة 👑</button></form>`
  :`<p>اعمل حساب الأول عشان الاشتراك يتربط بيك.</p><button class="btn primary big" onclick="openAuth('signup')">اعمل حساب مجانًا</button>`}
  </div>`);
  const pf=$('#payForm');
  if(pf)pf.onsubmit=async e=>{
    e.preventDefault();const f=new FormData(e.target);let shot='';
    const file=f.get('shot');
    if(file&&file.size){if(file.size>900000)return toast('لقطة الشاشة كبيرة، ابعتها واتساب أحسن');shot=await new Promise(r=>{const rd=new FileReader();rd.onload=()=>r(rd.result);rd.readAsDataURL(file)})}
    try{await api('submitPayment',{name:f.get('name'),phone:f.get('phone'),screenshotDataUrl:shot});
      toast('وصلنا تأكيد الدفع ✅ هنراجعه ونبعتلك كود التفعيل واتساب');closeSheet()}
    catch(err){toast(err.message)}
  };
  const rf=$('#redeemForm');
  if(rf)rf.onsubmit=async e=>{
    e.preventDefault();const f=new FormData(e.target);
    try{const j=await api('redeemCode',{code:f.get('code')});
      const _renew=Object.keys(qbank().seen).length>0;P.paidUntil=j.premiumUntil||j.paidUntil||0;if(_renew)qbank().cycle++;if(j.user){user=j.user;localStorage.setItem('batal_user',JSON.stringify(user))}save();renderAll();confetti();closeSheet();toast(_renew?'تم تجديد اشتراكك يا بطل! وجهزنا لك بنك أسئلة جديد 👑':'مبروك يا بطل! تم فتح الخطة 30 يوم 👑')}
    catch(err){toast(err.message)}
  };
}

/* ---------- Admin (owner only) ---------- */
/* Admin is owner-only by account: the button is not in the page at all
   unless the signed-in account is the owner's email. The admin key is
   still required to open the panel. */
const OWNER_EMAIL='mohamedgoma2192008@gmail.com';
localStorage.removeItem('batal_owner');
function syncAdminBtn(){
  const isOwner=!!(user&&user.email&&user.email.trim().toLowerCase()===OWNER_EMAIL);
  let b=$('#adminBtn');
  if(isOwner&&!b){
    b=document.createElement('button');b.className='btn ghost';b.id='adminBtn';b.textContent='الإدارة';
    b.onclick=openAdmin;
    document.querySelector('.top-actions').appendChild(b);
  }else if(!isOwner&&b){b.remove()}
}
function openAdmin(){
  openSheet(`<h2>لوحة إدارة الاشتراكات 🔐</h2>
  <form id="adminForm"><label>مفتاح الإدارة</label>
  <div style="position:relative"><input class="input" name="adminKey" type="password" required autocomplete="current-password"><button type="button" aria-label="إظهار المفتاح" onclick="togglePass(this)" style="position:absolute;inset-inline-end:8px;top:50%;transform:translateY(-50%);background:none;border:none;font-size:1.2rem;cursor:pointer">👁️</button></div>
  <button class="btn primary big" style="width:100%">افتح اللوحة</button></form><div id="adminOut"></div>`);
  $('#adminForm').onsubmit=async e=>{
    e.preventDefault();const key=new FormData(e.target).get('adminKey');
    sessionStorage.setItem('batal_admin',key);
    try{const j=await api('adminListPayments',{adminKey:key});
      $('#adminOut').innerHTML='<h3>طلبات الدفع</h3>'+(j.payments.length?j.payments.map(p=>`<div class="explain">
        <b>${esc(p.name)}</b> · ${esc(p.phone)} · ${esc(p.email||'')}<br>
        <small>${new Date(p.createdAt).toLocaleString('ar-EG')} · الحالة: ${esc(p.status)}</small>
        ${p.screenshotDataUrl?`<br><img src="${p.screenshotDataUrl}" style="max-width:100%;border-radius:12px">`:''}
        <br><button class="btn gold" onclick="adminCode('${p.id}')">ولّد كود تفعيل</button></div>`).join(''):'مفيش طلبات لسه.')
      +`<h3>كود استرجاع كلمة سر</h3><form id="resetCodeForm"><input class="input" name="email" type="email" placeholder="إيميل الطالب" required>
        <button class="btn ghost">ولّد كود استرجاع</button></form><div id="codeOut"></div>`;
      $('#resetCodeForm').onsubmit=async ev=>{ev.preventDefault();
        try{const r=await api('adminResetCode',{adminKey:key,email:new FormData(ev.target).get('email')});
          $('#codeOut').innerHTML=`<div class="explain">كود الاسترجاع: <b dir="ltr">${esc(r.code)}</b> ابعته للطالب واتساب.</div>`}
        catch(err){toast(err.message)}};
    }catch(err){toast(err.message)}
  };
};
async function adminCode(paymentId){
  try{const j=await api('adminGenerateCode',{adminKey:sessionStorage.getItem('batal_admin'),paymentId});
    toast('الكود: '+j.code);alert('كود التفعيل: '+j.code+'\nابعته للطالب واتساب.');
  }catch(err){toast(err.message)}
}

/* ---------- Install / PWA ---------- */
let deferredPrompt=null;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredPrompt=e});
async function installApp(){
  if(deferredPrompt){deferredPrompt.prompt();await deferredPrompt.userChoice;deferredPrompt=null;return}
  $('#installHelp').innerHTML=`<b>أندرويد:</b> افتح قائمة المتصفح ⋮ واختار «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».<br>
  <b>آيفون:</b> دوس زر المشاركة ثم «إضافة إلى الشاشة الرئيسية».<br>
  <b>لاب:</b> دوس أيقونة التثبيت في شريط العنوان أو قائمة المتصفح «تثبيت بطل الإنجليزي».`;
  scrollToId('installCard');
}
$('#installBtn').onclick=installApp;$('#installBtn2').onclick=installApp;
if('serviceWorker' in navigator)navigator.serviceWorker.getRegistrations().then(rs=>rs.forEach(r=>r.unregister())).catch(()=>{});if(window.caches)caches.keys().then(ks=>ks.forEach(k=>caches.delete(k))).catch(()=>{});

/* ---------- Init ---------- */
function renderAll(){renderStats();renderMaps();renderReview();renderExams();renderPdfs();renderProfile()}
$('#reviewSearch').addEventListener('input',renderReview);
touchStreak();renderAll();loadBoards();
if(token)api('me').then(j=>{if(j.user){user=j.user;localStorage.setItem('batal_user',JSON.stringify(user));if(j.progress)P=Object.assign(freshProgress(),j.progress);if(user.premiumUntil)P.paidUntil=Math.max(P.paidUntil||0,user.premiumUntil);save();renderAll()}}).catch(()=>{});
