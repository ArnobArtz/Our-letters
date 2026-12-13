// Stand-in for the Google script, used only while API_URL is empty.
window.demoApi = (function () {
  const mem = {};
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem("ol2_" + k)) ?? mem[k] ?? d; } catch { return mem[k] ?? d; } },
    set(k, v) { mem[k] = v; try { localStorage.setItem("ol2_" + k, JSON.stringify(v)); } catch {} }
  };
  function scene(sky, land, label) {
    const c = document.createElement("canvas"); c.width = 900; c.height = 650; const x = c.getContext("2d");
    const g = x.createLinearGradient(0, 0, 0, 650); g.addColorStop(0, sky[0]); g.addColorStop(1, sky[1]); x.fillStyle = g; x.fillRect(0, 0, 900, 650);
    x.fillStyle = "#fff1c1"; x.beginPath(); x.arc(640, 220, 80, 0, 7); x.fill();
    x.fillStyle = land; x.beginPath(); x.moveTo(0, 480); x.bezierCurveTo(250, 390, 520, 580, 900, 430); x.lineTo(900, 650); x.lineTo(0, 650); x.fill();
    x.fillStyle = "#fff"; x.font = "36px serif"; x.fillText(label, 30, 610);
    return c.toDataURL("image/jpeg", .8);
  }
  let seeded;
  function seed() {
    if (seeded) return; seeded = true;
    const p = store.get("photos", {});
    if (p.d1) return;
    Object.assign(p, {
      d1: scene(["#f7b267", "#f4845f"], "#27566b", "Sample daily photo 1"),
      d2: scene(["#4b5d78", "#8ea3b8"], "#26384a", "Sample daily photo 2"),
      m1: scene(["#7b2d5e", "#e2718f"], "#3b1533", "Sample moment"),
      l1: scene(["#10152f", "#3b3f7a"], "#0b0e1f", "Sample letter photo")
    });
    store.set("photos", p);
    store.set("moments", [{ id: "m", from: "Heme", caption: "That evening. (sample)", kind: "together", photos: ["m1"], createdAt: Date.now() - 7200000 }]);
    store.set("letters", [{ id: "l", from: "Heme", title: "Do you remember that night?", body: "My love,\n\nThis is a sample letter. Its picture appears only here, inside the letter.\n\nYours, always", photos: ["l1"], read: ["Heme"], createdAt: Date.now() - 3600000 }]);
  }
  return async function (q) {
    seed();
    const pass = store.get("pass", { Koushik: { p: "koushik", must: true }, Heme: { p: "heme", must: true } });
    if (q.action === "login") {
      const name = Object.keys(pass).find(n => n.toLowerCase() === q.name.trim().toLowerCase());
      if (!name || pass[name].p !== q.password) throw new Error("That name or password is not right.");
      return { token: name, name, mustChange: pass[name].must };
    }
    const me = q.token, photos = store.get("photos", {}), letters = store.get("letters", []), moments = store.get("moments", []);
    const newId = () => "x" + Date.now() + Math.random().toString(36).slice(2, 7);
    switch (q.action) {
      case "changePassword":
        if (pass[me].p !== q.current) throw new Error("Your current password is not right.");
        if (q.next.length < 8 || q.next === q.current) throw new Error("Use a different password of at least 8 characters.");
        pass[me] = { p: q.next, must: false }; store.set("pass", pass); return {};
      case "sync": {
        const d = new Date(), today = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, "0")).join("-");
        return { letters, moments, daily: ["d1", "d2"], today };
      }
      case "photo": return { data: photos[q.id] };
      case "upload": { const id = newId(); photos[id] = q.data; store.set("photos", photos); return { id }; }
      case "postLetter": store.set("letters", [{ id: newId(), from: me, title: q.title, body: q.body, photos: q.photos, read: [me], createdAt: Date.now() }, ...letters]); return {};
      case "postMoment": store.set("moments", [{ id: newId(), from: me, caption: q.caption, kind: q.kind, photos: q.photos, createdAt: Date.now() }, ...moments]); return {};
      case "markRead": store.set("letters", letters.map(l => l.id === q.id ? { ...l, read: [...new Set([...l.read, me])] } : l)); return {};
      case "remove": store.set(q.type, (q.type === "letters" ? letters : moments).filter(x => x.id !== q.id)); return {};
      default: return {};
    }
  };
})();
