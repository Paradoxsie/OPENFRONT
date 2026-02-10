const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const el = {
  gold: document.getElementById("goldValue"),
  income: document.getElementById("incomeValue"),
  sectors: document.getElementById("sectorValue"),
  enemySectors: document.getElementById("enemySectorValue"),
  actionInfo: document.getElementById("actionInfo"),
  actionButtons: [...document.querySelectorAll("button[data-action]")],
};

const TEAM = { PLAYER: "player", ENEMY: "enemy", NEUTRAL: "neutral" };

const ACTIONS = {
  attack: { cost: 0, label: "Select one of your regions, then click a neighboring region to attack." },
  fort: { cost: 100, label: "Land Fort: +max hp and armor on land." },
  bunker: { cost: 160, label: "Bunker: +ground offense and range pressure." },
  radar: { cost: 180, label: "Radar: anti-air umbrella for this region." },
  harbor: { cost: 140, label: "Harbor Turret: boosts naval attack/defense." },
  mines: { cost: 120, label: "Sea Mines: punishes incoming sea assaults." },
  battery: { cost: 190, label: "Coastal Battery: long-range coast fire support." },
  plane: { cost: 220, label: "Fighter sortie: air strike hostile region." },
  drop: { cost: 260, label: "Paratroopers: airborne capture on weakened region." },
};

const state = {
  selectedAction: "attack",
  selectedSectorId: null,
  gold: 650,
  map: [],
  clock: 0,
  projectiles: [],
  particles: [],
  planes: [],
  view: { ox: 0, oy: 0, cell: 30, cols: 60, rows: 24 },
};

const WORLD_MASK = [
  "............................................................",
  "............................................................",
  "...LLLLLLLL......LLLLL.....LLLLLLLLLLLL....LLLLLLLLL.......",
  "..LLLLLLLLLLL....LLLLL....LLLLLLLLLLLLLL...LLLLLLLLLL......",
  "..LLLLLLLLLLL....LLLLL....LLLLL....LLLLL...LLLLLLLLLL......",
  "..LLLLLLLLLLL....LLLLL....LLLLL....LLLLL...LLLLLLLLLL......",
  "....LLLLLLLLL....LLLLL....LLLLLLLLLLLLLL...LLLLLLLL........",
  "........LLLLL....LLLLL........LLLLLLLLL....LLLLL...........",
  ".........LLLL....LLLLL.........LLLLLL......LLLL............",
  "....LLLLLLLLL....LLLLL....LLLLLLLLLLLL.....LLLLLLLLL.......",
  "...LLLLLLLLLL....LLLLL...LLLLLLLLLLLLLL....LLLLLLLLLL......",
  "..LLLLLLLLLLLL...LLLLL..LLLLLLLLLLLLLLLL...LLLLLLLLLL......",
  "...LLLLLLLLLLL...LLLLL...LLLLLLLLLLLLLL....LLLLLLLL........",
  "....LLLLLLLLL....LLLLL....LLLLLLLLLLLL......LLLLLL.........",
  "......LLLLLL.....LLLLL.....LLLLLLLLLL..........LL..........",
  ".......LLLL......LLLLL.......LLLLLL........................",
  ".......LLLL......LLLLL........LLLL.........................",
  "......LLLLL......LLLLL.......LLLLL.......LLLLL.............",
  ".....LLLLLLL.....LLLLL......LLLLLL......LLLLLLL............",
  ".....LLLLLLLL....LLLLL......LLLLLL......LLLLLLL............",
  "......LLLLLL.....LLLLL.......LLLL........LLLL..............",
  "............................................................",
  "............................................................",
  "............................................................",
];

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener("resize", resize);
resize();

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const randomPick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function getCellMetrics() {
  const cols = WORLD_MASK[0].length;
  const rows = WORLD_MASK.length;
  const leftPad = Math.max(320, Math.min(450, canvas.width * 0.27));
  const usableWidth = canvas.width - leftPad - 24;
  const usableHeight = canvas.height - 24;
  const cell = Math.min(usableWidth / cols, usableHeight / rows);
  const mapW = cols * cell;
  const mapH = rows * cell;
  const ox = leftPad + (usableWidth - mapW) * 0.5;
  const oy = (canvas.height - mapH) * 0.5;
  state.view = { ox, oy, cell, cols, rows };
  return state.view;
}

function cellAt(col, row) {
  return state.map.find((s) => s.col === col && s.row === row);
}

function neighbors(sector) {
  const dirs = [[1,0],[-1,0],[0,1],[0,-1]];
  return dirs.map(([dx,dy]) => cellAt(sector.col + dx, sector.row + dy)).filter(Boolean);
}

function ownerColor(owner) {
  if (owner === TEAM.PLAYER) return "#2f7bff";
  if (owner === TEAM.ENEMY) return "#ff4f5a";
  return "#8ca0b4";
}

function createSector(col, row, isWater) {
  return {
    id: `${col}-${row}`,
    col,
    row,
    owner: TEAM.NEUTRAL,
    isWater,
    hp: isWater ? 75 : 100,
    maxHp: isWater ? 75 : 100,
    attack: isWater ? 9 : 13,
    defense: isWater ? 1 : 2,
    defenses: { fort: 0, bunker: 0, radar: 0, harbor: 0, mines: 0, battery: 0 },
    screen: null,
  };
}

function initMap() {
  state.map = [];
  for (let row = 0; row < WORLD_MASK.length; row += 1) {
    for (let col = 0; col < WORLD_MASK[0].length; col += 1) {
      const ch = WORLD_MASK[row][col];
      if (ch === "L") state.map.push(createSector(col, row, false));
      if (ch === "." && Math.random() < 0.07) state.map.push(createSector(col, row, true));
    }
  }

  const playerSeeds = state.map.filter((s) => !s.isWater && s.col < 8 && s.row > 7 && s.row < 16);
  const enemySeeds = state.map.filter((s) => !s.isWater && s.col > 48 && s.row > 4 && s.row < 15);

  playerSeeds.slice(0, 14).forEach((s) => { s.owner = TEAM.PLAYER; s.hp = 130; s.maxHp = 130; });
  enemySeeds.slice(0, 14).forEach((s) => { s.owner = TEAM.ENEMY; s.hp = 130; s.maxHp = 130; });
}

function drawBackgroundGrid(view) {
  const { ox, oy, cell, cols, rows } = view;
  ctx.fillStyle = "#06162d";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const grad = ctx.createRadialGradient(canvas.width * 0.68, canvas.height * 0.48, 80, canvas.width * 0.65, canvas.height * 0.45, canvas.width * 0.8);
  grad.addColorStop(0, "rgba(30, 75, 130, 0.35)");
  grad.addColorStop(1, "rgba(7, 13, 25, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = "rgba(130, 174, 240, 0.12)";
  ctx.lineWidth = 1;
  for (let c = 0; c <= cols; c += 4) {
    const x = ox + c * cell;
    ctx.beginPath();
    ctx.moveTo(x, oy);
    ctx.lineTo(x, oy + rows * cell);
    ctx.stroke();
  }
  for (let r = 0; r <= rows; r += 4) {
    const y = oy + r * cell;
    ctx.beginPath();
    ctx.moveTo(ox, y);
    ctx.lineTo(ox + cols * cell, y);
    ctx.stroke();
  }
}

function drawSector(sector, view) {
  const { ox, oy, cell } = view;
  const x = ox + sector.col * cell;
  const y = oy + sector.row * cell;
  const inset = Math.max(1.5, cell * 0.07);
  const w = cell - inset * 2;
  const h = cell - inset * 2;
  sector.screen = { x: x + inset, y: y + inset, w, h };

  ctx.fillStyle = sector.isWater ? "#0a3764" : ownerColor(sector.owner);
  ctx.globalAlpha = sector.isWater ? 0.82 : 0.9;
  const radius = Math.max(3, cell * 0.2);
  roundRect(ctx, x + inset, y + inset, w, h, radius);
  ctx.fill();
  ctx.globalAlpha = 1;

  const isSelected = state.selectedSectorId === sector.id;
  ctx.strokeStyle = isSelected ? "#fffd8e" : "rgba(226,236,255,0.24)";
  ctx.lineWidth = isSelected ? 2 : 1;
  roundRect(ctx, x + inset, y + inset, w, h, radius);
  ctx.stroke();

  const hpRatio = clamp(sector.hp / sector.maxHp, 0, 1);
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.fillRect(x + inset + 3, y + h + inset - 5, w - 6, 3);
  ctx.fillStyle = hpRatio > 0.45 ? "#7dffb2" : hpRatio > 0.2 ? "#f6dd7f" : "#ff7777";
  ctx.fillRect(x + inset + 3, y + h + inset - 5, (w - 6) * hpRatio, 3);

  let tags = "";
  if (sector.defenses.fort) tags += "F";
  if (sector.defenses.bunker) tags += "B";
  if (sector.defenses.radar) tags += "R";
  if (sector.defenses.harbor) tags += "H";
  if (sector.defenses.mines) tags += "M";
  if (sector.defenses.battery) tags += "C";
  if (tags) {
    ctx.font = `${Math.max(8, cell * 0.28)}px monospace`;
    ctx.fillStyle = "#f6f9ff";
    ctx.fillText(tags, x + inset + 2, y + inset + Math.max(8, cell * 0.3));
  }
}

function roundRect(context, x, y, w, h, r) {
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

function resolveCombat(attacker, defender, isAir = false) {
  const seaBonus = !isAir && attacker.isWater && defender.isWater ? 1.22 : 1;
  const beachPenalty = !isAir && attacker.isWater && !defender.isWater ? 0.84 : 1;
  const offense = attacker.attack + attacker.defenses.bunker * 10 + attacker.defenses.battery * 7;
  const defense = defender.defense + defender.defenses.fort * 6 + defender.defenses.harbor * 4;
  const minesPenalty = attacker.isWater ? defender.defenses.mines * 8 : 0;
  const radarAirPenalty = isAir ? defender.defenses.radar * 11 : 0;
  const damage = clamp((offense * seaBonus * beachPenalty + Math.random() * 8) - defense - minesPenalty - radarAirPenalty, isAir ? 11 : 8, 72);

  defender.hp -= damage;
  state.projectiles.push({ from: attacker, to: defender, life: 1, color: isAir ? "#e9f2ff" : "#ffd597" });

  if (defender.hp <= 0) {
    defender.owner = attacker.owner;
    defender.hp = clamp(defender.maxHp * 0.45, 26, defender.maxHp);
    defender.defenses = { fort: 0, bunker: 0, radar: 0, harbor: 0, mines: 0, battery: 0 };
    for (let i = 0; i < 16; i += 1) state.particles.push({ target: defender, life: 1, dx: Math.random() - 0.5, dy: Math.random() - 0.5, color: ownerColor(attacker.owner) });
  }
}

function applyDefense(sector, type) {
  if (sector.owner !== TEAM.PLAYER) return "You can only fortify your own regions.";
  if ((type === "harbor" || type === "mines") && !sector.isWater) return "Sea defenses require a sea region.";
  if (type === "fort" && sector.isWater) return "Forts require land regions.";
  if (type === "battery" && !neighbors(sector).some((n) => n.isWater)) return "Coastal battery needs adjacent sea.";
  if (state.gold < ACTIONS[type].cost) return "Not enough gold.";

  state.gold -= ACTIONS[type].cost;
  sector.defenses[type] += 1;
  if (type === "fort") { sector.maxHp += 35; sector.hp += 35; sector.defense += 6; }
  if (type === "bunker") sector.attack += 10;
  if (type === "radar") sector.defense += 2;
  if (type === "harbor") sector.attack += 6;
  if (type === "mines") sector.defense += 3;
  if (type === "battery") sector.attack += 12;
  return `${type} deployed.`;
}

function launchPlane(type, from, to) {
  if (state.gold < ACTIONS[type].cost) return "Not enough gold.";
  state.gold -= ACTIONS[type].cost;
  state.planes.push({ type, from, to, progress: 0 });
  return type === "plane" ? "Fighter launched." : "Paratroopers en route.";
}

function playerTurn(from, target) {
  if (!from || from.owner !== TEAM.PLAYER) return "Select one of your regions first.";
  const action = state.selectedAction;

  if (["fort","bunker","radar","harbor","mines","battery"].includes(action)) return applyDefense(from, action);

  if (action === "plane" || action === "drop") {
    if (target.owner === TEAM.PLAYER) return "Air target must be enemy or neutral.";
    return launchPlane(action, from, target);
  }

  if (action === "attack") {
    if (!neighbors(from).includes(target)) return "Attack must target adjacent region.";
    if (target.owner === TEAM.PLAYER) return "Cannot attack your own region.";
    resolveCombat(from, target, false);
    return "Assault launched.";
  }

  return "Action unavailable.";
}

function enemyAI(dt) {
  state.clock += dt;
  if (state.clock < 1.05) return;
  state.clock = 0;

  const enemies = state.map.filter((s) => s.owner === TEAM.ENEMY);
  if (!enemies.length) return;
  const from = randomPick(enemies);
  const frontier = neighbors(from).filter((s) => s.owner !== TEAM.ENEMY);
  if (!frontier.length) return;

  const target = frontier.sort((a, b) => a.hp - b.hp)[0];
  if (Math.random() < 0.16 && from.isWater) {
    from.defenses.harbor += 1;
    from.attack += 3;
    return;
  }
  resolveCombat(from, target, false);
}

function processPlanes(dt) {
  for (let i = state.planes.length - 1; i >= 0; i -= 1) {
    const p = state.planes[i];
    p.progress += dt * 0.42;
    if (p.progress < 1) continue;

    if (p.type === "plane") {
      resolveCombat(p.from, p.to, true);
    } else {
      p.to.hp -= 52 + p.from.defenses.radar * 8;
      if (p.to.hp <= 0) {
        p.to.owner = TEAM.PLAYER;
        p.to.hp = p.to.maxHp * 0.35;
        p.to.defenses = { fort: 0, bunker: 0, radar: 0, harbor: 0, mines: 0, battery: 0 };
      }
    }
    state.planes.splice(i, 1);
  }
}

function updateEconomy(dt) {
  const owned = state.map.filter((s) => s.owner === TEAM.PLAYER);
  const income = owned.length * 1.75 + owned.reduce((sum, s) => sum + s.defenses.harbor * 0.7 + s.defenses.fort * 0.4, 0);
  state.gold += income * dt;
  owned.forEach((s) => { s.hp = clamp(s.hp + dt * 1.7, 0, s.maxHp); });
  return income;
}

function drawEffects(view) {
  state.projectiles.forEach((p) => {
    p.life -= 0.035;
    if (!p.from.screen || !p.to.screen) return;
    const t = 1 - p.life;
    const x = p.from.screen.x + (p.to.screen.x - p.from.screen.x) * t + view.cell * 0.5;
    const y = p.from.screen.y + (p.to.screen.y - p.from.screen.y) * t + view.cell * 0.5;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(x, y, 2.5, 0, Math.PI * 2);
    ctx.fill();
  });
  state.projectiles = state.projectiles.filter((p) => p.life > 0);

  state.particles.forEach((p) => {
    p.life -= 0.025;
    if (!p.target.screen) return;
    const x = p.target.screen.x + view.cell * 0.5 + p.dx * (1 - p.life) * 20;
    const y = p.target.screen.y + view.cell * 0.5 + p.dy * (1 - p.life) * 20;
    ctx.globalAlpha = p.life;
    ctx.fillStyle = p.color;
    ctx.fillRect(x, y, 2, 2);
    ctx.globalAlpha = 1;
  });
  state.particles = state.particles.filter((p) => p.life > 0);

  state.planes.forEach((p) => {
    if (!p.from.screen || !p.to.screen) return;
    const x1 = p.from.screen.x + view.cell * 0.5;
    const y1 = p.from.screen.y + view.cell * 0.5;
    const x2 = p.to.screen.x + view.cell * 0.5;
    const y2 = p.to.screen.y + view.cell * 0.5;
    const x = x1 + (x2 - x1) * p.progress;
    const y = y1 + (y2 - y1) * p.progress;
    ctx.fillStyle = p.type === "plane" ? "#ecf4ff" : "#ffe7b0";
    ctx.beginPath();
    ctx.moveTo(x, y - 6);
    ctx.lineTo(x + 7, y + 4);
    ctx.lineTo(x - 7, y + 4);
    ctx.closePath();
    ctx.fill();
  });
}

function pointToSector(px, py) {
  return state.map.find((s) => s.screen && px >= s.screen.x && px <= s.screen.x + s.screen.w && py >= s.screen.y && py <= s.screen.y + s.screen.h);
}

function draw() {
  const view = getCellMetrics();
  drawBackgroundGrid(view);
  state.map.forEach((s) => drawSector(s, view));
  drawEffects(view);
}

function updateHud(income) {
  const own = state.map.filter((s) => s.owner === TEAM.PLAYER).length;
  const enemy = state.map.filter((s) => s.owner === TEAM.ENEMY).length;
  el.gold.textContent = Math.floor(state.gold);
  el.income.textContent = `${income.toFixed(1)}/s`;
  el.sectors.textContent = own;
  el.enemySectors.textContent = enemy;
  if (enemy === 0) el.actionInfo.textContent = "Victory! Enemy command collapsed.";
  if (own === 0) el.actionInfo.textContent = "Defeat. Regroup and try again.";
}

canvas.addEventListener("click", (ev) => {
  const clicked = pointToSector(ev.clientX, ev.clientY);
  if (!clicked) return;

  if (!state.selectedSectorId && clicked.owner === TEAM.PLAYER) {
    state.selectedSectorId = clicked.id;
    el.actionInfo.textContent = ACTIONS[state.selectedAction].label;
    return;
  }

  const selected = state.map.find((s) => s.id === state.selectedSectorId);
  el.actionInfo.textContent = playerTurn(selected, clicked);

  if (["attack", "plane", "drop"].includes(state.selectedAction) && clicked.owner === TEAM.PLAYER) {
    state.selectedSectorId = clicked.id;
  }
});

el.actionButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    el.actionButtons.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    state.selectedAction = btn.dataset.action;
    el.actionInfo.textContent = `${ACTIONS[state.selectedAction].label} Cost: ${ACTIONS[state.selectedAction].cost}`;
  });
});

let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.04);
  last = now;

  const income = updateEconomy(dt);
  enemyAI(dt);
  processPlanes(dt);
  draw();
  updateHud(income);

  requestAnimationFrame(frame);
}

initMap();
requestAnimationFrame(frame);
