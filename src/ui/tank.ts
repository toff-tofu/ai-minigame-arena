import {
  actions,
  arenas,
  capacity,
  cell,
  energy,
  fresh,
  height,
  parts,
  skill,
  tier,
  width,
  type Action,
  type Part,
  type Profile,
} from "../game/tanks.ts";

const $ = (id: string) => document.getElementById(id)!;
const names = { move: "Move to point", gun: "Pulse gun", laser: "Arc laser", shield: "Raise shield" };
const instructions = {
  move: "Select an empty cell to move there.",
  gun: "Select the opposing tank to fire the gun.",
  laser: "Select the opposing tank to fire the laser.",
  shield: "Activate the shield to guard your hull.",
};
const session = localStorage.getItem("relay-pilot") || crypto.randomUUID();
localStorage.setItem("relay-pilot", session);
let profile: Profile = fresh(),
  stage = "hangar",
  selected: Part | "remove" = "gun",
  lesson: Action = "move",
  command: Action = "move";
let practice: any = null,
  match: any = null,
  queue: any = null,
  account: any = {},
  busy = false,
  settled = "",
  clockOffset = 0;
let matchKey = "",
  history: any[] = [],
  cursor = { rangeCanvas: -1, battleCanvas: -1 };
async function api(path: string, data = {}, method = "POST") {
  const r = await fetch(path, {
    method,
    headers: { "Content-Type": "application/json", "x-tank-session": session },
    body: method === "GET" ? undefined : JSON.stringify(data),
  });
  const reply = await r.json();
  if (!r.ok) throw Error(reply.error || "Connection failed.");
  return reply;
}
const send = (cmd: string, data = {}) => api("/api/tank/" + cmd, data);
function message(s: string) {
  $("status").textContent = s;
}
let pending = Promise.resolve(),
  pendingCount = 0;
function run(fn: () => Promise<void>) {
  pendingCount++;
  busy = true;
  pending = pending
    .then(fn)
    .catch((e) => message(e.message))
    .finally(() => {
      busy = --pendingCount > 0;
    });
  return pending;
}
function card(title: string, detail: string, click: () => void, active = false) {
  const b = document.createElement("button");
  b.className = "card" + (active ? " active" : "");
  const h = document.createElement("b"),
    p = document.createElement("small");
  h.textContent = title;
  p.textContent = detail;
  b.append(h, p);
  b.onclick = click;
  return b;
}
function stats() {
  $("xp").textContent = String(profile.xp);
  $("tier").textContent = String(tier(profile));
  $("skill").textContent = profile.xp ? skill(profile) + "%" : "—";
}
function rack() {
  const mounts = $("mounts"),
    rack = $("rack");
  mounts.replaceChildren();
  rack.replaceChildren();
  for (const [i, part] of profile.kit.entries()) {
    const b = document.createElement("button");
    b.className = "node n" + i;
    b.textContent = part || "+ Node";
    b.title = "Mount " + (i + 1) + ": " + (part ? parts[part].name : "Empty");
    b.setAttribute("aria-label", b.title);
    b.draggable = !!part;
    b.ondragstart = (e) => e.dataTransfer?.setData("text/plain", "node-" + i);
    b.ondragover = (e) => e.preventDefault();
    b.ondrop = (e) => {
      e.preventDefault();
      fit(i, e.dataTransfer?.getData("text/plain") || "");
    };
    b.onclick = () => fit(i, selected);
    mounts.append(b);
  }
  for (const p of Object.keys(parts) as Part[]) {
    const def = parts[p],
      b = card(
        def.name + " · " + def.cost + " energy",
        def.description,
        () => {
          selected = p;
          rack();
        },
        selected === p,
      );
    b.draggable = true;
    b.ondragstart = (e) => e.dataTransfer?.setData("text/plain", p);
    rack.append(b);
  }
  $("remove").classList.toggle("active", selected === "remove");
  $("energy").textContent = energy(profile.kit) + " / " + capacity + " energy";
  ($("meter") as HTMLMeterElement).value = energy(profile.kit);
}
function fit(i: number, source: string) {
  const kit = [...profile.kit];
  if (/^node-[0-3]$/.test(source)) {
    const from = Number(source.slice(5));
    if (i < 0) kit[from] = null;
    else [kit[i], kit[from]] = [kit[from], kit[i]];
  } else if (i >= 0 && (source === "remove" || Object.hasOwn(parts, source)))
    kit[i] = source === "remove" ? null : (source as Part);
  else return;
  if (energy(kit) > capacity) {
    message("This loadout exceeds 8 energy. Remove a component first.");
    return;
  }
  void run(async () => {
    profile = (await send("fit", { kit })).profile;
    practice = null;
    rack();
    message("Loadout saved.");
  });
}
$("remove").onclick = () => {
  selected = "remove";
  rack();
};
$("remove").ondragover = (e) => e.preventDefault();
$("remove").ondrop = (e) => {
  e.preventDefault();
  fit(-1, e.dataTransfer?.getData("text/plain") || "");
};
function switchStage(next: string) {
  stage = next;
  message("");
  for (const s of ["hangar", "training", "dueling"]) $(s).hidden = s !== stage;
  document
    .querySelectorAll<HTMLButtonElement>("[data-stage]")
    .forEach((b) => b.classList.toggle("active", b.dataset.stage === stage));
  $("title").textContent = stage[0].toUpperCase() + stage.slice(1);
  $("subtitle").textContent =
    stage === "hangar"
      ? "Fit your chassis before taking it onto the range."
      : stage === "training"
        ? "Teach your tank the commands you want to use in battle."
        : "Take your trained tank into a live arena.";
  if (stage === "training") {
    lessons();
    if (!practice) void run(async () => applyRange(await send("range")));
  }
  if (stage === "dueling") showMatch();
}
document.querySelectorAll<HTMLButtonElement>("[data-stage]").forEach(
  (b) =>
    (b.onclick = () => {
      if ((match || queue) && b.dataset.stage !== "dueling") {
        message("Leave the duel or queue before changing stages.");
        return;
      }
      switchStage(b.dataset.stage!);
    }),
);
function lessons() {
  $("lessons").replaceChildren();
  for (const a of actions) {
    const fitted = a === "move" || profile.kit.includes(a);
    const b = card(
      names[a],
      !fitted
        ? "Fit this component in the hangar"
        : profile.learned.includes(a)
          ? "Learned · practice again"
          : "Ready to practice",
      () => {
        lesson = a;
        lessons();
        message("");
        if (a === "shield") practiceAction(-1);
      },
      a === lesson,
    );
    b.disabled = !fitted;
    $("lessons").append(b);
  }
  $("hint").textContent =
    lesson === "shield"
      ? "Choose Raise shield to activate it."
      : instructions[lesson].replace("opposing tank", "amber dummy");
}
function applyRange(r: any) {
  practice = r.range;
  if (r.profile) profile = r.profile;
  if (r.now) clockOffset = r.now - Date.now();
  if (r.completed) {
    message(names[r.completed as Action] + " learned. Available in duels.");
    stats();
    lessons();
  }
  draw("rangeCanvas", 3, [practice.tank, practice.dummy], 0, practice.flash);
}
function practiceAction(target: number) {
  void run(async () => {
    if (lesson !== "move" && lesson !== "shield" && target !== practice?.dummy.pos)
      throw Error("Select the amber target dummy.");
    applyRange(await send("practice", { action: lesson, target }));
    if (practice.goal) message("Moving to the selected point…");
  });
}
function draw(id: keyof typeof cursor, map: number, tanks: any[], seat: number, flash: any) {
  const cv = $(id) as HTMLCanvasElement,
    scale = 44;
  if (cv.width !== width * scale) {
    cv.width = width * scale;
    cv.height = height * scale;
  }
  const ctx = cv.getContext("2d")!;
  ctx.save();
  ctx.scale(scale, scale);
  ctx.fillStyle = ["#1b3430", "#26323d", "#343033", "#223831"][map];
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = "#ffffff12";
  ctx.lineWidth = 0.02;
  for (let x = 0; x <= width; x++) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 0; y <= height; y++) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  for (const pos of arenas[map].walls) {
    const x = pos % width,
      y = Math.floor(pos / width);
    ctx.fillStyle = "#52645d";
    ctx.fillRect(x + 0.03, y + 0.03, 0.94, 0.94);
    ctx.fillStyle = "#819183";
    ctx.fillRect(x + 0.08, y + 0.08, 0.84, 0.09);
    ctx.fillStyle = "#324540";
    ctx.fillRect(x + 0.08, y + 0.23, 0.1, 0.6);
  }
  for (const pos of tanks[seat].path) {
    ctx.fillStyle = "#b0f4c97a";
    ctx.fillRect((pos % width) + 0.42, Math.floor(pos / width) + 0.42, 0.16, 0.16);
  }
  const now = Date.now() + clockOffset;
  tanks.forEach((t, i) => {
    const x = (t.pos % width) + 0.5,
      y = Math.floor(t.pos / width) + 0.5,
      color = i === seat ? "#acf1c8" : "#ffc382";
    ctx.save();
    ctx.translate(x, y);
    if (t.guardUntil > now) {
      ctx.fillStyle = "#7fd5ff3d";
      ctx.strokeStyle = "#9ce4ff";
      ctx.lineWidth = 0.04;
      ctx.beginPath();
      ctx.arc(0, 0, 0.65, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
    }
    ctx.rotate(t.face || 0);
    ctx.fillStyle = "#111c1a";
    ctx.fillRect(-0.46, -0.38, 0.92, 0.22);
    ctx.fillRect(-0.46, 0.16, 0.92, 0.22);
    ctx.fillStyle = color;
    ctx.fillRect(-0.35, -0.24, 0.7, 0.48);
    ctx.fillStyle = "#455e54";
    ctx.fillRect(-0.19, -0.17, 0.36, 0.34);
    t.kit.forEach((part: Part | null, node: number) => {
      if (!part) return;
      const x = node < 2 ? 0.12 : -0.24,
        y = node % 2 ? 0.21 : -0.21;
      ctx.fillStyle = part === "shield" ? "#84d4ff" : part === "laser" ? "#ff969b" : color;
      if (part === "shield") {
        ctx.beginPath();
        ctx.arc(x, y, 0.105, 0, Math.PI * 2);
        ctx.fill();
      } else ctx.fillRect(x, y - 0.055, part === "laser" ? 0.52 : 0.36, part === "laser" ? 0.085 : 0.13);
    });
    ctx.restore();
  });
  if (flash && flash.kind !== "shield" && now - flash.at < 550) {
    ctx.strokeStyle = flash.kind === "laser" ? "#ff9393" : "#ffd77e";
    ctx.lineWidth = flash.kind === "laser" ? 0.055 : 0.1;
    ctx.beginPath();
    ctx.moveTo((flash.from % width) + 0.5, Math.floor(flash.from / width) + 0.5);
    ctx.lineTo((flash.to % width) + 0.5, Math.floor(flash.to / width) + 0.5);
    ctx.stroke();
  }
  const pos = cursor[id];
  if (pos >= 0) {
    ctx.strokeStyle = "#e6f9e9";
    ctx.lineWidth = 0.055;
    ctx.strokeRect((pos % width) + 0.08, Math.floor(pos / width) + 0.08, 0.84, 0.84);
  }
  ctx.restore();
}
for (const id of ["rangeCanvas", "battleCanvas"] as const) {
  const cv = $(id) as HTMLCanvasElement;
  const choose = (pos: number) => {
    cursor[id] = pos;
    if (id === "rangeCanvas") practiceAction(pos);
    else if (match && !match.end) {
      if (command !== "move" && command !== "shield" && pos !== match.tanks[1 - match.seat].pos) {
        message("Select the opposing tank.");
        return;
      }
      duelAction(pos);
    }
  };
  cv.onclick = (e) => {
    const r = cv.getBoundingClientRect();
    choose(
      cell(
        Math.floor(((e.clientX - r.left) / r.width) * width),
        Math.floor(((e.clientY - r.top) / r.height) * height),
      ),
    );
  };
  cv.onkeydown = (e) => {
    let pos = Math.max(0, cursor[id]),
      x = pos % width,
      y = Math.floor(pos / width);
    if (e.key === "Enter") choose(pos);
    else if (e.key === "ArrowRight") x++;
    else if (e.key === "ArrowLeft") x--;
    else if (e.key === "ArrowUp") y--;
    else if (e.key === "ArrowDown") y++;
    else return;
    e.preventDefault();
    cursor[id] = cell(Math.max(0, Math.min(width - 1, x)), Math.max(0, Math.min(height - 1, y)));
  };
}
function duelAction(target: number) {
  void run(async () => {
    applyState(await send("act", { id: match.id, action: command, target }));
    message("");
  });
}
function applyState(r: any) {
  if (r.now) clockOffset = r.now - Date.now();
  match = r.battle || null;
  queue = r.queue || null;
  if ((match || queue) && stage !== "dueling") switchStage("dueling");
  if (stage === "dueling") showMatch();
}
function showMatch() {
  $("lobby").hidden = !!(match || queue);
  $("waiting").hidden = !queue;
  $("fight").hidden = !match;
  $("widen").hidden = !(queue?.mode === "random" && queue.canWiden && !queue.widened);
  if (queue)
    $("waitText").textContent =
      queue.mode === "friend"
        ? "Friend room · " + queue.code
        : queue.widened
          ? "Searching within three tiers…"
          : "Searching within one tier…";
  if (!match) {
    matchKey = "";
    return;
  }
  const b = match,
    seat = b.seat,
    now = Date.now() + clockOffset;
  $("mapName").textContent = arenas[b.map].name;
  $("afk").textContent = b.end
    ? "Duel complete"
    : "Your AFK timer · " + Math.max(0, 60 - Math.floor((now - b.last[seat]) / 1000)) + "s";
  draw("battleCanvas", b.map, b.tanks, seat, b.flash);
  const key = [b.id, b.end?.reason, b.saved, ...b.tanks.map((t: any) => t.hp), command].join("/");
  if (key === matchKey) return;
  matchKey = key;
  $("health").replaceChildren();
  for (const i of [seat, 1 - seat]) {
    const d = document.createElement("div"),
      bar = document.createElement("progress");
    bar.max = 100;
    bar.value = b.tanks[i].hp;
    d.textContent =
      (i === seat ? "You · " : "") +
      b.players[i].name +
      " · T" +
      b.players[i].tier +
      " · " +
      bar.value +
      " HP";
    const loadout = document.createElement("small");
    loadout.textContent = b.tanks[i].kit
      .filter(Boolean)
      .map((p: Part) => parts[p].name)
      .join(" · ");
    d.append(bar, loadout);
    $("health").append(d);
  }
  $("commands").replaceChildren();
  $("leave").textContent = b.end ? "Return to lobby" : "Concede duel";
  $("result").textContent = b.end
    ? b.end.winner === -1
      ? "Draw"
      : b.end.winner === seat
        ? "Victory"
        : "Defeat"
    : "Commands";
  $("duelHint").textContent = b.end
    ? b.end.reason + (b.saved ? " · +1 XP" : " · Saving result…")
    : instructions[command];
  if (!b.end)
    for (const a of b.learned as Action[]) {
      if (a !== "move" && !b.tanks[seat].kit.includes(a)) continue;
      $("commands").append(
        card(
          names[a],
          instructions[a],
          () => {
            command = a;
            showMatch();
            if (a === "shield") duelAction(-1);
          },
          command === a,
        ),
      );
    }
}
function join(mode: string) {
  void run(async () => {
    command = "move";
    applyState(await send("queue", { mode, code: ($("code") as HTMLInputElement).value.trim() }));
    message("");
  });
}
$("widen").onclick = () => void run(async () => applyState(await send("widen")));
$("random").onclick = () => join("random");
$("friend").onclick = () => join("friend");
$("joinForm").onsubmit = (e) => {
  e.preventDefault();
  join("join");
};
async function refresh() {
  const r = await send("profile");
  profile = r.profile;
  history = r.history;
  stats();
  rack();
  $("history").replaceChildren();
  if (!history.length) $("history").textContent = "Your finished duels will appear here.";
  for (const item of history) {
    const p = document.createElement("p");
    p.textContent =
      item.outcome.toUpperCase() + " · " + item.opponent + " · " + item.arena + " · " + item.reason;
    $("history").append(p);
  }
}
$("cancel").onclick = $("leave").onclick = () =>
  void run(async () => {
    applyState(await send("leave"));
    await refresh();
    message("");
  });
$("accountButton").onclick = () => ($("account") as HTMLDialogElement).showModal();
$("close").onclick = () => ($("account") as HTMLDialogElement).close();
function identity() {
  $("accountButton").textContent = account.username || "Pilot account";
  $("login").hidden = account.signedIn || !account.enabled;
  $("logout").hidden = $("nameForm").hidden = !account.signedIn;
  $("identity").textContent = account.signedIn
    ? "Signed in as " + (account.username || "Pilot")
    : account.enabled
      ? "Guest pilot. Sign in for your account hangar."
      : "Guest pilot · Google sign-in is unavailable on this server.";
  ($("name") as HTMLInputElement).value = account.username || "";
}
$("nameForm").onsubmit = async (e) => {
  e.preventDefault();
  try {
    Object.assign(
      account,
      await api("/api/account/username", { username: ($("name") as HTMLInputElement).value }, "PUT"),
    );
    identity();
    $("accountMsg").textContent = "Username saved.";
  } catch (err) {
    $("accountMsg").textContent = (err as Error).message;
  }
};
$("logout").onclick = () =>
  void run(async () => {
    await api("/api/account/logout");
    location.reload();
  });
const presenceId = localStorage.getItem("relay-presence") || crypto.randomUUID();
localStorage.setItem("relay-presence", presenceId);
async function presence() {
  try {
    const r = await api("/api/presence/" + presenceId);
    $("online").textContent = r.online + " online";
  } catch {}
}
async function poll() {
  if (busy) return;
  await run(async () => {
    if (stage === "training") {
      applyRange(await send("check"));
      return;
    }
    if (stage !== "dueling") return;
    applyState(await send("state"));
    if (match?.end && match.saved && settled !== match.id) {
      await refresh();
      settled = match.id;
    }
  });
}
async function start() {
  account = await api("/api/account", {}, "GET");
  identity();
  await refresh();
  switchStage("hangar");
  applyState(await send("state"));
  void presence();
  setInterval(presence, 15000);
  // Only one poll at a time. Keep input available between responses.
  setInterval(() => {
    if (!document.hidden) void poll();
  }, 400);
}
start().catch((e) => message(e.message));
