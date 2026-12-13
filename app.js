(function () {
const $ = s => document.querySelector(s);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const date = t => new Date(t).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
const demo = !window.API_URL;
const keep = {
  get() { try { return JSON.parse(sessionStorage.getItem("ol2_me")); } catch { return null; } },
  set(v) { try { v ? sessionStorage.setItem("ol2_me", JSON.stringify(v)) : sessionStorage.removeItem("ol2_me"); } catch {} }
};

let me = keep.get(), data = { letters: [], moments: [], daily: [] }, view = "home", reading = null, chosen = [], timer, lastSeen = "";
const cache = new Map();

async function api(action, extra = {}) {
  const q = { action, token: me?.token, ...extra };
  let out;
  if (demo) out = await window.demoApi(q);
  else out = await (await fetch(window.API_URL, { method: "POST", body: JSON.stringify(q) })).json();
  if (out.error) throw new Error(out.error);
  return out;
}
const photo = id => {
  if (!cache.has(id)) cache.set(id, api("photo", { id }).then(r => r.data).catch(() => { cache.delete(id); return ""; }));
  return cache.get(id);
};
const img = (id, alt = "") => { const i = el("img", { alt }); photo(id).then(src => i.src = src); return i; };
const say = msg => $("#status").textContent = msg;

function show(v) {
  view = v;
  document.querySelectorAll("section.view").forEach(s => s.hidden = s.id !== v);
  $("#float").replaceChildren();
  $("#bg").replaceChildren();
  say("");
  background();
}
document.querySelectorAll("[data-view]").forEach(b => b.onclick = () => show(b.dataset.view));

/* ---------- login and password ---------- */
function enter() {
  $("#login").hidden = true;
  $("#app").hidden = false;
  $("#who").textContent = me.name;
  $("nav").hidden = !!me.mustChange;
  $("#passTitle").textContent = me.mustChange ? "Create your own password to continue" : "Change your password";
  show(me.mustChange ? "account" : "home");
  if (me.mustChange) return;
  sync();
  clearInterval(timer);
  timer = setInterval(() => document.hidden || sync(), 45000);
  if (!demo && window.Notification?.permission === "default") Notification.requestPermission();
}
function leave() {
  keep.set(null); me = null; clearInterval(timer); cache.clear(); data = { letters: [], moments: [], daily: [] }; lastSeen = "";
  document.querySelectorAll("dialog").forEach(d => d.open && d.close());
  ["#feed", "#list", "#bg", "#float"].forEach(s => $(s).replaceChildren());
  $("#today").hidden = true; $("#app").hidden = true; $("#login").hidden = false;
}
$("#demoNote").hidden = !demo;
$("#loginForm").onsubmit = async e => {
  e.preventDefault();
  const button = e.submitter; button.disabled = true; $("#loginError").textContent = "";
  try {
    me = null;
    me = await api("login", { name: $("#name").value, password: $("#password").value });
    keep.set(me); e.target.reset(); enter();
  } catch (err) { $("#loginError").textContent = err.message; }
  button.disabled = false;
};
$("#passForm").onsubmit = async e => {
  e.preventDefault();
  try {
    await api("changePassword", { current: $("#current").value, next: $("#next").value });
    const first = me.mustChange;
    me.mustChange = false; keep.set(me); e.target.reset();
    if (first) enter(); else $("#passStatus").textContent = "Password changed.";
  } catch (err) { $("#passStatus").textContent = err.message; }
};
$("#logout").onclick = async () => { api("logout").catch(() => {}); leave(); };

/* ---------- loading ---------- */
const unread = () => data.letters.filter(l => !l.read.includes(me.name));

async function sync() {
  try {
    const next = await api("sync");
    if (!me) return;
    data = next;
    const stamp = JSON.stringify(next);
    if (stamp !== lastSeen) { const first = !lastSeen; lastSeen = stamp; render(); if (first) background(); }
    notify();
  } catch (err) {
    if (/log in again/i.test(err.message)) leave(); else say("Could not refresh. " + err.message);
  }
}

// A button that asks for a second tap, so nothing is deleted by accident.
function armed(button, action) {
  button.textContent = "Delete";
  button.onclick = () => {
    if (button.textContent !== "Tap again to delete") { button.textContent = "Tap again to delete"; return; }
    action();
  };
}
async function remove(type, id) {
  try { await api("remove", { type, id }); await sync(); } catch (err) { say(err.message); }
}

function render() {
  const n = unread().length;
  $("#count").hidden = !n; $("#count").textContent = n;

  if (data.daily.length) {
    const day = Math.floor(Date.parse(data.today) / 864e5);
    const id = data.daily[day % data.daily.length];
    $("#today").hidden = false;
    photo(id).then(src => $("#today img").src = src);
  } else $("#today").hidden = true;

  $("#feed").replaceChildren(...data.moments.map(m => {
    const post = el("article", { className: "post" },
      el("strong", { textContent: m.from + (m.kind === "alone" ? " · on my own" : " · together") }),
      el("small", { textContent: date(m.createdAt) }),
      el("p", { textContent: m.caption }),
      el("div", { className: "photos" }, ...m.photos.map(id => img(id, m.caption))));
    if (m.from === me.name) { const b = el("button"); armed(b, () => remove("moments", m.id)); post.append(b); }
    return post;
  }));

  $("#list").replaceChildren(...data.letters.map(l => {
    const li = el("li", { tabIndex: 0, className: l.read.includes(me.name) ? "" : "unread" },
      el("h2", { textContent: l.title }), "From " + l.from + " · " + date(l.createdAt));
    li.onclick = () => openLetter(l);
    li.onkeydown = e => e.key === "Enter" && openLetter(l);
    return li;
  }));
  if (!data.letters.length) $("#list").append(el("li", { textContent: "No letters yet. Write the first one." }));
}

/* ---------- letters ---------- */
const announced = new Set();
function notify() {
  const waiting = unread();
  $("#count").hidden = !waiting.length; $("#count").textContent = waiting.length;
  document.title = (waiting.length ? "(" + waiting.length + ") " : "") + "Our Letters";
  for (const l of waiting) {
    if (announced.has(l.id)) continue;
    announced.add(l.id);
    if (window.Notification?.permission === "granted") { try { new Notification("Hey, you got a new letter", { body: "From " + l.from }); } catch {} }
  }
  if (!waiting.length || reading) return;
  const l = waiting.at(-1);
  $("#alertText").textContent = l.from + " wrote to you" + (waiting.length > 1 ? " (" + waiting.length + " waiting)" : "");
  $("#openLetter").onclick = () => { $("#alert").close(); openLetter(l); };
  if (!$("#alert").open) $("#alert").showModal();
}
$("#alert").addEventListener("cancel", e => e.preventDefault());

async function openLetter(l) {
  reading = l;
  $("#rTitle").textContent = l.title;
  $("#rMeta").textContent = "From " + l.from + " · " + date(l.createdAt);
  $("#rBody").textContent = l.body;
  $("#rPhotos").replaceChildren(...l.photos.map(id => img(id)));
  $("#deleteLetter").hidden = l.from !== me.name;
  armed($("#deleteLetter"), () => { $("#reader").close(); remove("letters", l.id); });
  $("#float").replaceChildren(); $("#bg").replaceChildren();
  $("#reader").showModal();
  $("#reader").prepend($("#float"));
  background();
  if (!l.read.includes(me.name)) { l.read.push(me.name); render(); api("markRead", { id: l.id }).catch(() => {}); }
}
$("#closeReader").onclick = () => $("#reader").close();
$("#reader").addEventListener("close", () => {
  reading = null;
  $("#float").replaceChildren(); $("#bg").replaceChildren();
  $("#bg").after($("#float"));
  if (me) notify();
});

/* ---------- uploading ---------- */
function shrink(file) {
  return new Promise((ok, no) => {
    const i = new Image(), url = URL.createObjectURL(file);
    i.onload = () => {
      const s = Math.min(1, 1400 / Math.max(i.width, i.height));
      const c = el("canvas", { width: i.width * s, height: i.height * s });
      c.getContext("2d").drawImage(i, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); ok(c.toDataURL("image/jpeg", .78));
    };
    i.onerror = () => no(new Error("Could not read " + file.name + ". Use a JPG or PNG."));
    i.src = url;
  });
}
async function upload(sources, folder) {
  const ids = [];
  for (const [i, src] of sources.entries()) {
    say("Uploading photo " + (i + 1) + " of " + sources.length + "...");
    const { id } = await api("upload", { data: src, folder });
    cache.set(id, Promise.resolve(src)); ids.push(id);
  }
  return ids;
}
async function send(e, work, done) {
  e.preventDefault();
  const button = e.submitter; button.disabled = true;
  try { await work(); e.target.reset(); await sync(); say(done); }
  catch (err) { say("Not sent. " + err.message); }
  button.disabled = false;
}
$("#momentForm").onsubmit = e => send(e, async () => {
  const files = [...$("#momentFiles").files].slice(0, 6);
  const photos = await upload(await Promise.all(files.map(shrink)), "Moments");
  await api("postMoment", { caption: $("#caption").value, kind: $("#kind").value, photos });
}, "Shared.");

$("#letterFiles").onchange = async e => {
  try {
    chosen = await Promise.all([...e.target.files].slice(0, 12).map(shrink));
    $("#chosen").replaceChildren(...chosen.map(src => el("img", { src, alt: "Chosen picture" })));
    chosen.forEach((_, i) => setTimeout(floatPhoto, i * 600));
    background();
  } catch (err) { say(err.message); }
};
$("#writeForm").onsubmit = e => send(e, async () => {
  const photos = await upload(chosen, "Letters");
  await api("postLetter", { title: $("#title").value, body: $("#body").value, photos });
  chosen = []; $("#chosen").replaceChildren(); $("#bg").replaceChildren(); $("#float").replaceChildren();
}, "Your letter is on its way.");

/* ---------- backgrounds ----------
   Reading or writing a letter: only that letter's pictures.
   Inbox: none. Everywhere else: daily photos and moments. */
function pool() {
  if (!me || me.mustChange) return [];
  if (reading) return reading.photos.map(id => () => photo(id));
  if (view === "write") return chosen.map(src => async () => src);
  if (view === "inbox") return [];
  return [...data.daily, ...data.moments.flatMap(m => m.photos)].map(id => () => photo(id));
}
let slide = 0, lane = 0, round = 0;
async function background() {
  const p = pool(), mine = ++round;
  if (!p.length) return $("#bg").replaceChildren();
  const src = await p[slide++ % p.length]();
  if (mine !== round || !src) return;
  const next = el("img", { src, alt: "" });
  $("#bg").append(next);
  await next.decode().catch(() => {});
  next.classList.add("on");
  const old = [...$("#bg").children].filter(x => x !== next);
  old.forEach(o => o.classList.remove("on"));
  setTimeout(() => old.forEach(o => o.remove()), 2100);
}
async function floatPhoto() {
  const p = pool();
  if (!p.length || document.hidden) return;
  const src = await p[Math.floor(Math.random() * p.length)]();
  if (!src || !pool().length) return;
  const f = el("figure", {}, el("img", { src, alt: "" })), side = lane++ % 2;
  f.style.left = `calc(${side ? 78 + Math.random() * 14 : Math.random() * 14}vw - ${side * 60}px)`;
  f.style.setProperty("--r", (Math.random() * 30 - 15) + "deg");
  f.onanimationend = () => f.remove();
  $("#float").append(f);
}
setInterval(background, 6000);
setInterval(floatPhoto, 3000);

if (me) enter();
})();
