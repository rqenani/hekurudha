
let TOKEN = null;
let ME = null;
let CURRENT_PEER = { id: "global", name: "Global (Anonim)", global: true };
let MODE = "global";
let USERS_CACHE = [];
let POLL_HANDLE = null;

const qs = (s)=>document.querySelector(s);
const qsa = (s)=>Array.from(document.querySelectorAll(s));
const statusEl = qs("#status");
const usersList = qs("#usersList");
const searchUsers = qs("#searchUsers");
const meName = qs("#meName");
const messagesEl = qs("#messages");
const msgInput = qs("#msgInput");

function setStatus(t){ if(statusEl) statusEl.textContent = t; }
function showAuth(){ qs("#auth").style.display="block"; qs("#app").style.display="none"; }
function showApp(){ qs("#auth").style.display="none"; qs("#app").style.display="flex"; }

async function fetchJSON(url, opts = {}){
  const headers = opts.headers ? {...opts.headers} : {};
  if (TOKEN) headers["Authorization"] = "Bearer " + TOKEN;
  if (opts.body && !(opts.body instanceof FormData)) headers["Content-Type"]="application/json";
  const res = await fetch(url, {...opts, headers});
  if (!res.ok){
    let msg = await res.text();
    try { const j = JSON.parse(msg); msg = j.detail || j.message || msg; } catch {}
    throw new Error(msg || (res.status + " " + res.statusText));
  }
  const ct = res.headers.get("content-type") || "";
  if (!ct.includes("application/json")) return {};
  return await res.json();
}
function saveToken(t){ TOKEN = t; try{ localStorage.setItem("qenani_token", t||""); }catch{} }
function loadToken(){ try{ const t = localStorage.getItem("qenani_token"); if (t) TOKEN = t; }catch{} }

// Theme
const themeBtn = qs("#themeBtn");
if (themeBtn){
  themeBtn.onclick = () => {
    document.documentElement.classList.toggle("green");
    try{ localStorage.setItem("qenani_theme_green", document.documentElement.classList.contains("green") ? "1":"0"); }catch{}
  };
  try{ if (localStorage.getItem("qenani_theme_green")==="1") document.documentElement.classList.add("green"); }catch{}
}

// Auth
async function loginFlow(u, p){
  try {
    const r = await fetchJSON("/api/login", { method:"POST", body: JSON.stringify({ username:u, password:p }) });
    saveToken(r.token); ME = r.username || u; await afterLogin();
  } catch(e1){
    try {
      const r2 = await fetchJSON("/api/signin", { method:"POST", body: JSON.stringify({ username:u, password:p }) });
      saveToken(r2.token); ME = r2.username || u; await afterLogin();
    } catch(e2){ qs("#authMsg").textContent = "Login dështoi: " + (e2.message || e2); }
  }
}
async function signupFlow(u, p){
  try {
    const r = await fetchJSON("/api/signup", { method:"POST", body: JSON.stringify({ username:u, password:p, display_name:u }) });
    saveToken(r.token); ME = r.username || u; await afterLogin();
  } catch(e1){
    try {
      const r2 = await fetchJSON("/api/register", { method:"POST", body: JSON.stringify({ username:u, password:p, display_name:u }) });
      saveToken(r2.token); ME = r2.username || u; await afterLogin();
    } catch(e2){ qs("#authMsg").textContent = "Signup dështoi: " + (e2.message || e2); }
  }
}
async function afterLogin(){
  setStatus("Identifikuar si " + (ME || "—"));
  showApp();
  meName.textContent = ME || "—";
  try{ const me = await fetchJSON("/api/me"); ME = me.username || ME; meName.textContent = ME || "—"; }catch{}
  await refreshUsers();
  switchTab("global");
  startPolling();
}

async function refreshUsers(){
  let users = [];
  const eps = ["/api/users", "/api/list-users", "/users"];
  for (const ep of eps){
    try { const r = await fetchJSON(ep); if (Array.isArray(r)) { users = r; break; } if (Array.isArray(r.users)) { users = r.users; break; } } catch {}
  }
  USERS_CACHE = users;
  renderUsers(users);
  return users;
}
function avatarLetters(name){ const n=(name||'').trim().split(/\s+/); return (n[0]?.[0]||'?') + (n[1]?.[0]||''); }

function renderUsers(users){
  usersList.innerHTML = "";
  if (MODE==="global"){
    const li = document.createElement("li");
    li.classList.add("active"); li.dataset.uid="global"; li.dataset.uname="Global (Anonim)";
    li.innerHTML = `<div class="user-avatar">🌍</div><div><div style="font-weight:600">Global (Anonim)</div><div style="font-size:12px;color:var(--muted)">Chat i përbashkët</div></div>`;
    li.onclick = ()=> selectPeer("global","Global (Anonim)", true);
    usersList.appendChild(li);
  }
  users.forEach(u => {
    const uname = u.username || u.name || u.email || "—";
    const uid = u.id || uname;
    const li = document.createElement("li");
    li.dataset.uid = uid; li.dataset.uname = uname;
    li.innerHTML = `<div class="user-avatar">${avatarLetters(uname).toUpperCase()}</div><div style="display:flex;flex-direction:column"><div style="font-weight:600">${uname}</div><div style="font-size:12px;color:var(--muted)">${u.display_name || u.email || ""}</div></div>`;
    li.onclick = ()=> selectPeer(uid, uname, false);
    usersList.appendChild(li);
  });
}

function switchTab(name){
  MODE = name;
  if (MODE==="global"){ CURRENT_PEER = { id: "global", name: "Global (Anonim)", global: true }; qs("#chatHeader").textContent = CURRENT_PEER.name; }
  else { CURRENT_PEER = null; qs("#chatHeader").textContent = "Zgjidh një kontakt"; }
  renderUsers(USERS_CACHE); messagesEl.innerHTML=""; if (MODE==="global") loadMessages();
}
Array.from(document.querySelectorAll(".tab")).forEach(t=>t.addEventListener("click",()=>{ Array.from(document.querySelectorAll(".tab")).forEach(x=>x.classList.remove("active")); t.classList.add("active"); switchTab(t.dataset.tab); }));

async function selectPeer(uid, uname, isGlobal){
  CURRENT_PEER = { id: uid, name: uname, global: !!isGlobal };
  Array.from(document.querySelectorAll(".users li")).forEach(li=>li.classList.toggle("active", li.dataset.uid===uid));
  qs("#chatHeader").textContent = uname;
  messagesEl.innerHTML = "";
  await loadMessages();
}

function anonLabel(from){ const s=String(from||""); let h=0; for (let i=0;i<s.length;i++){ h=(h*31+s.charCodeAt(i))|0; } const n=Math.abs(h%9000)+1000; return "User#"+n; }

async function loadMessages(){
  let msgs = [];
  try{
    if (CURRENT_PEER?.global){
      const urls = ["/api/messages/global", "/api/global/messages", "/messages/global"];
      for (const url of urls){ try{ const r = await fetchJSON(url); const arr = Array.isArray(r)?r:(r.messages||[]); if (arr.length){ msgs=arr; break; } }catch{} }
    } else if (CURRENT_PEER){
      const urls = [`/api/messages?peer=${encodeURIComponent(CURRENT_PEER.id)}`, `/api/chat?peer=${encodeURIComponent(CURRENT_PEER.id)}`, `/messages?peer=${encodeURIComponent(CURRENT_PEER.id)}`];
      for (const url of urls){ try{ const r = await fetchJSON(url); const arr = Array.isArray(r)?r:(r.messages||[]); if (arr.length){ msgs=arr; break; } }catch{} }
    }
  }catch{}
  messagesEl.innerHTML = "";
  msgs.forEach(m=>messagesEl.appendChild(bubbleFromMsg(m)));
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function bubbleFromMsg(m){
  const mine = (m.from === ME) || (m.sender === ME) || m.mine === true;
  const text = m.text || m.body || m.message || JSON.stringify(m);
  const time = m.time || m.timestamp || "";
  const id = m.id || m._id || m.mid || null;
  const who = CURRENT_PEER?.global ? anonLabel(m.from || m.sender || "anon") : (mine ? "Ju" : (m.from || m.sender || "Ata"));
  const div = document.createElement("div");
  div.className = "bubble" + (mine ? " me" : "");
  div.dataset.mid = id || "";
  div.innerHTML = `<div><strong>${escapeHtml(who)}:</strong> ${escapeHtml(text)}</div><div class="meta">${time}</div>`;
  if (mine && id){ const del=document.createElement("span"); del.className="del"; del.textContent="🗑"; del.title="Fshij mesazhin"; del.onclick=()=>deleteMessage(id,div); div.appendChild(del); }
  return div;
}
function escapeHtml(s){ return String(s).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m])); }

async function sendMessage(){
  const txt = (msgInput.value || "").trim(); if (!txt) return;
  if (!CURRENT_PEER){ setStatus("Zgjidh një kontakt ose Global."); return; }
  try{
    if (CURRENT_PEER.global){ await fetchJSON("/api/messages/global", { method:"POST", body: JSON.stringify({ text: txt }) }); }
    else { await fetchJSON("/api/messages", { method:"POST", body: JSON.stringify({ to: CURRENT_PEER.id, text: txt }) }); }
    const now = new Date();
    messagesEl.appendChild(bubbleFromMsg({ from: ME, text: txt, timestamp: now.toLocaleString() }));
    messagesEl.scrollTop = messagesEl.scrollHeight; msgInput.value = "";
  }catch(e){ setStatus("S'munda të dërgoj: " + (e.message || e)); }
}

async function deleteMessage(mid, node){
  const urls = [ `/api/messages/${encodeURIComponent(mid)}`, `/messages/${encodeURIComponent(mid)}` ];
  let ok = false;
  for (const url of urls){ try{ await fetchJSON(url, { method:"DELETE" }); ok = true; break; }catch{} }
  if (!ok){ const alt=["/api/messages/delete","/api/delete-message"]; for (const u of alt){ try{ await fetchJSON(u,{method:"POST",body:JSON.stringify({id:mid})}); ok=true; break; }catch{} } }
  if (ok && node){ node.remove(); }
}

if (searchUsers){
  searchUsers.addEventListener("input", () => {
    const q = (searchUsers.value || "").toLowerCase();
    Array.from(document.querySelectorAll("#usersList li")).forEach(li => {
      if (li.dataset.uid==="global" && MODE==="global"){ li.style.display = ""; return; }
      li.style.display = li.dataset.uname?.toLowerCase().includes(q) ? "" : "none";
    });
  });
}

const addUserBtn = qs("#addUserBtn");
if (addUserBtn){
  addUserBtn.onclick = async () => {
    const u = (qs("#newUserName")?.value || "").trim();
    const p = (qs("#newUserPass")?.value || "").trim();
    const msg = qs("#addUserMsg");
    if (!u || !p){ msg.textContent = "Plotëso përdoruesin dhe fjalëkalimin."; return; }
    msg.textContent = "";
    const tryEndpoints = [
      { url: "/api/users", method:"POST", body:{ username:u, password:p, display_name:u } },
      { url: "/api/signup-admin", method:"POST", body:{ username:u, password:p, display_name:u } },
      { url: "/api/register", method:"POST", body:{ username:u, password:p, display_name:u } },
      { url: "/api/signup", method:"POST", body:{ username:u, password:p, display_name:u } },
    ];
    let ok=false, err=null;
    for (const ep of tryEndpoints){ try{ await fetchJSON(ep.url,{method:ep.method, body:JSON.stringify(ep.body)}); ok=true; break; }catch(e){err=e;} }
    if (!ok){ msg.textContent = "S’krijova dot: " + (err?.message || err); return; }
    msg.textContent = "U shtua!"; qs("#newUserName").value=""; qs("#newUserPass").value="";
    await refreshUsers();
  };
}

// Buttons
qs("#loginBtn").onclick = ()=>{
  const u=(qs("#username")?.value||"").trim(); const p=(qs("#password")?.value||"").trim();
  if (!u||!p){ qs("#authMsg").textContent="Shkruaj username dhe fjalëkalim."; return; } loginFlow(u,p);
};
qs("#signupBtn").onclick = ()=>{
  const u=(qs("#username")?.value||"").trim(); const p=(qs("#password")?.value||"").trim();
  if (!u||!p){ qs("#authMsg").textContent="Shkruaj username dhe fjalëkalim."; return; } signupFlow(u,p);
};
qs("#signoutBtn").onclick = async ()=>{ try{ await fetchJSON("/api/logout",{method:"POST"});}catch{} saveToken(""); showAuth(); setStatus("Dole nga llogaria."); };
qs("#sendBtn").onclick = sendMessage;
msgInput?.addEventListener("keydown",(e)=>{ if (e.key==="Enter" && !e.shiftKey){ e.preventDefault(); sendMessage(); } });

function startPolling(){
  stopPolling();
  POLL_HANDLE = setInterval(async ()=>{ await loadMessages(); await refreshUsers(); }, 3000);
}
function stopPolling(){ if (POLL_HANDLE){ clearInterval(POLL_HANDLE); POLL_HANDLE=null; } }

(function init(){
  try{ const t=localStorage.getItem("qenani_token"); if (t) TOKEN=t; }catch{}
  if (TOKEN){
    fetchJSON("/api/me").then(me=>{ ME = me.username || me.name || me.email || null; afterLogin(); }).catch(()=>{ saveToken(""); showAuth(); });
  } else { showAuth(); }
})();

// v4 enhancements: SSE + richer fallbacks + realtime search + since
let SSE = null;
let LAST_TS = 0;

async function tryPost(urls, payloads){
  let lastErr = null;
  for (const url of urls){
    for (const body of payloads){
      try{ await fetchJSON(url,{method:"POST", body:JSON.stringify(body)}); return true; }catch(e){ lastErr=e; }
    }
  }
  if (lastErr) throw lastErr;
}

function openSSE(){
  const c=["/api/stream","/stream","/events"];
  for (const u of c){
    try{
      const es=new EventSource(u);
      es.onmessage=(ev)=>{ try{ const d=JSON.parse(ev.data); handlePush(d); }catch{} };
      es.addEventListener("message",(ev)=>{ try{ handlePush(JSON.parse(ev.data)); }catch{} });
      es.onerror=()=>{ try{ es.close(); }catch{} };
      SSE=es; setStatus("Lidhur me stream."); return;
    }catch{}
  }
}
function handlePush(d){
  if (!d) return;
  if (d.type==="message"){
    const m=d.payload||{};
    const ts=Date.parse(m.timestamp||m.time||new Date());
    if (ts && ts<=LAST_TS) return; LAST_TS=ts||LAST_TS;
    messagesEl.appendChild(bubbleFromMsg(m));
    messagesEl.scrollTop=messagesEl.scrollHeight;
  } else if (d.type==="users"){
    const arr=d.payload||[];
    if (Array.isArray(arr)){ USERS_CACHE=arr; renderUsers(arr); applySearchFilter(); }
  }
}

const _sendMessage=sendMessage;
sendMessage=async function(){
  const txt=(msgInput.value||"").trim(); if (!txt) return;
  if (!CURRENT_PEER){ setStatus("Zgjidh një kontakt ose Global."); return; }
  try{
    if (CURRENT_PEER.global){
      const urls=["/api/messages/global","/api/global/messages","/messages/global","/api/broadcast","/api/messages"];
      const payloads=[{text:txt},{message:txt},{body:txt},{content:txt},{channel:"global",text:txt},{room:"global",message:txt}];
      await tryPost(urls,payloads);
    } else {
      const urls=["/api/messages","/api/chat","/messages",`/api/messages/${encodeURIComponent(CURRENT_PEER.id)}`];
      const payloads=[{to:CURRENT_PEER.id,text:txt},{peer:CURRENT_PEER.id,message:txt},{recipient:CURRENT_PEER.id,body:txt},{user:CURRENT_PEER.id,content:txt}];
      await tryPost(urls,payloads);
    }
    const now=new Date();
    messagesEl.appendChild(bubbleFromMsg({from:ME,text:txt,timestamp:now.toISOString()}));
    messagesEl.scrollTop=messagesEl.scrollHeight; msgInput.value="";
  }catch(e){ setStatus("S'munda të dërgoj: "+(e.message||e)); }
}

const _loadMessages=loadMessages;
loadMessages=async function(){
  let msgs=[];
  try{
    if (CURRENT_PEER?.global){
      const urls=["/api/messages/global","/api/global/messages","/messages/global","/api/messages?channel=global","/api/broadcast/messages"];
      for (const base of urls){
        let url=base;
        if (LAST_TS){ const ts=new Date(LAST_TS).toISOString(); url+=(base.includes("?")?"&":"?")+"since="+encodeURIComponent(ts); }
        try{ const r=await fetchJSON(url); const arr=Array.isArray(r)?r:(r.messages||r.data||r.items||r.results); if (Array.isArray(arr)){ msgs=arr; break; } }catch{}
      }
    } else if (CURRENT_PEER){
      const bases=[`/api/messages?peer=${encodeURIComponent(CURRENT_PEER.id)}`,`/api/messages/${encodeURIComponent(CURRENT_PEER.id)}`,`/api/chat?peer=${encodeURIComponent(CURRENT_PEER.id)}`,`/messages?peer=${encodeURIComponent(CURRENT_PEER.id)}`];
      for (const base of bases){
        let url=base;
        if (LAST_TS){ const ts=new Date(LAST_TS).toISOString(); url+=(base.includes("?")?"&":"?")+"since="+encodeURIComponent(ts); }
        try{ const r=await fetchJSON(url); const arr=Array.isArray(r)?r:(r.messages||r.data||r.items||r.results); if (Array.isArray(arr)){ msgs=arr; break; } }catch{}
      }
    }
  }catch{}
  if (msgs.length){
    for (const m of msgs){ const t=Date.parse(m.timestamp||m.time||0); if (t) LAST_TS=Math.max(LAST_TS,t); }
  }
  for (const m of msgs){ messagesEl.appendChild(bubbleFromMsg(m)); }
  messagesEl.scrollTop=messagesEl.scrollHeight;
}

const _startPolling=startPolling;
startPolling=function(){
  stopPolling();
  openSSE();
  POLL_HANDLE=setInterval(async()=>{ await loadMessages(); await refreshUsers(); applySearchFilter(); },2500);
}

let SEARCH_TIMER=null;
function applySearchFilter(){
  const q=(searchUsers?.value||"").toLowerCase();
  if (!q){ Array.from(document.querySelectorAll("#usersList li")).forEach(li=>li.style.display=""); return; }
  Array.from(document.querySelectorAll("#usersList li")).forEach(li=>{
    if (li.dataset.uid==="global" && MODE==="global"){ li.style.display=""; return; }
    li.style.display = li.dataset.uname?.toLowerCase().includes(q) ? "" : "none";
  });
}
if (searchUsers){
  searchUsers.addEventListener("input",()=>{
    clearTimeout(SEARCH_TIMER);
    SEARCH_TIMER=setTimeout(async()=>{ await refreshUsers(); applySearchFilter(); },400);
  });
}
