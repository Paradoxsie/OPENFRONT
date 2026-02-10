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

const TEAM = {
  PLAYER: "player",
  ENEMY: "enemy",
  NEUTRAL: "neutral",
};

const ACTIONS = {
  attack: { cost: 0, label: "Select your territory then attack neighboring sector." },
  fort: { cost: 100, label: "Land Fort: +35 max hp, +6 armor." },
  bunker: { cost: 160, label: "Bunker: +10 artillery damage and +2 range." },
  radar: { cost: 180, label: "Radar: anti-air net that weakens enemy planes." },
  harbor: { cost: 140, label: "Harbor Turret: sea control and anti-ship fire." },
  mines: { cost: 120, label: "Sea Mines: attrition for enemy sea assaults." },
  battery: { cost: 190, label: "Coastal Battery: long-range bombardment across water." },
  plane: { cost: 220, label: "Fighter Plane: strike any visible hostile sector." },
  drop: { cost: 260, label: "Paratrooper Drop: seize a weak enemy/neutral sector by air." },
};

const state = {
  selectedAction: "attack",
  selectedSectorId: null,
  gold: 600,
  map: [],
  projectiles: [],
  particles: [],
  planes: [],
  clock: 0,
};

const GRID = { cols: 14, rows: 9 };
const S = 72;

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}

window.addEventListener("resize", resize);
resize();

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function randomPick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function createSector(col, row) {
  const cx = col * S + S * 0.5;
  const cy = row * S + S * 0.5;
  const isWater = Math.random() < 0.22 || row === 0 || row === GRID.rows - 1;
  return {
    id: `${col}-${row}`,
    col,
    row,
    x: cx,
    y: cy,
    owner: TEAM.NEUTRAL,
    hp: 90,
    maxHp: 90,
    attack: 12,
    defense: 2,
    range: 1,
    isWater,
    defenses: {
      fort: 0,
      bunker: 0,
      radar: 0,
      harbor: 0,
      mines: 0,
      battery: 0,
    },
  };
}

function initMap() {
  state.map = [];
  for (let col = 0; col < GRID.cols; col += 1) {
    for (let row = 0; row < GRID.rows; row += 1) {
      state.map.push(createSector(col, row));
    }
  }

  const playerSeeds = state.map.filter((s) => s.col <= 2 && !s.isWater).slice(0, 12);
  const enemySeeds = state.map.filter((s) => s.col >= GRID.cols - 3 && !s.isWater).slice(-12);

  playerSeeds.forEach((s) => {
    s.owner = TEAM.PLAYER;
    s.hp = 130;
    s.maxHp = 130;
  });
  enemySeeds.forEach((s) => {
    s.owner = TEAM.ENEMY;
    s.hp = 130;
    s.maxHp = 130;
  });

  state.map.forEach((s) => {
    if (s.isWater) {
      s.hp = 70;
      s.maxHp = 70;
      s.attack = 8;
      s.defense = 1;
    }
  });
}

function sectorAt(col, row) {
  return state.map.find((s) => s.col === col && s.row === row);
}

function neighbors(sector) {
  const offsets = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  return offsets
    .map(([dx, dy]) => sectorAt(sector.col + dx, sector.row + dy))
    .filter(Boolean);
}

function ownerColor(owner) {
  if (owner === TEAM.PLAYER) return "#3a7cff";
  if (owner === TEAM.ENEMY) return "#ff4f59";
  return "#667a94";
}

function drawSector(sector) {
  const scale = Math.min(canvas.width / (GRID.cols * S), canvas.height / (GRID.rows * S));
  const tileSize = S * scale;
  const mapW = GRID.cols * tileSize;
  const mapH = GRID.rows * tileSize;
  const ox = (canvas.width - mapW) * 0.5;
  const oy = (canvas.height - mapH) * 0.5;

  const x = ox + sector.col * tileSize;
  const y = oy + sector.row * tileSize;

  sector.screen = { x, y, size: tileSize };

  const base = sector.isWater ? "#11324d" : ownerColor(sector.owner);
  ctx.fillStyle = base;
  ctx.globalAlpha = sector.isWater ? 0.9 : 0.8;
  ctx.fillRect(x + 1, y + 1, tileSize - 2, tileSize - 2);
  ctx.globalAlpha = 1;

  const selected = state.selectedSectorId === sector.id;
  ctx.strokeStyle = selected ? "#f8ff8d" : "rgba(255,255,255,0.25)";
  ctx.lineWidth = selected ? 2.5 : 1;
  ctx.strokeRect(x + 1, y + 1, tileSize - 2, tileSize - 2);

  const hpRatio = clamp(sector.hp / sector.maxHp, 0, 1);
  ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
  ctx.fillRect(x + 8, y + tileSize - 12, tileSize - 16, 4);
  ctx.fillStyle = hpRatio > 0.45 ? "#71f4a0" : hpRatio > 0.2 ? "#f5d778" : "#ff6f6f";
  ctx.fillRect(x + 8, y + tileSize - 12, (tileSize - 16) * hpRatio, 4);

  let iconX = x + 8;
  const iconY = y + 7;
  const addTag = (txt, fill = "#f1f7ff") => {
    ctx.fillStyle = fill;
    ctx.font = `${Math.max(9, tileSize * 0.16)}px monospace`;
    ctx.fillText(txt, iconX, iconY + 8);
    iconX += 12;
  };

  if (sector.defenses.fort) addTag("F", "#b6ffba");
  if (sector.defenses.bunker) addTag("B", "#ffd9a3");
  if (sector.defenses.radar) addTag("R", "#98d7ff");
  if (sector.defenses.harbor) addTag("H", "#9bf0ff");
  if (sector.defenses.mines) addTag("M", "#c7c7c7");
  if (sector.defenses.battery) addTag("C", "#ffbf86");
}

function resolveCombat(attacker, defender, isAir = false) {
  const waterPenalty = !isAir && attacker.isWater && !defender.isWater ? 0.85 : 1;
  const seaBonus = !isAir && attacker.isWater && defender.isWater ? 1.2 : 1;

  const offense = attacker.attack + attacker.defenses.bunker * 10 + attacker.defenses.battery * 7;
  const defense = defender.defense + defender.defenses.fort * 6 + defender.defenses.harbor * 4;
  const minesPenalty = attacker.isWater ? defender.defenses.mines * 7 : 0;
  const radarAirPenalty = isAir ? defender.defenses.radar * 12 : 0;

  const damage = clamp(
    (offense * waterPenalty * seaBonus + (Math.random() * 9 - 3)) - defense - minesPenalty - radarAirPenalty,
    isAir ? 12 : 8,
    70,
  );

  defender.hp -= damage;
  spawnProjectile(attacker, defender, isAir ? "#e4f1ff" : "#ffd18a");

  if (defender.hp <= 0) {
    defender.owner = attacker.owner;
    defender.hp = clamp(defender.maxHp * 0.45, 30, defender.maxHp);
    defender.defenses = { fort: 0, bunker: 0, radar: 0, harbor: 0, mines: 0, battery: 0 };
    popParticles(defender, ownerColor(attacker.owner));
  }
}

function spawnProjectile(a, b, color) {
  state.projectiles.push({
    x: a.x,
    y: a.y,
    tx: b.x,
    ty: b.y,
    life: 1,
    color,
  });
}

function popParticles(sector, color) {
  for (let i = 0; i < 20; i += 1) {
    state.particles.push({
      x: sector.x,
      y: sector.y,
      dx: (Math.random() - 0.5) * 1.6,
      dy: (Math.random() - 0.5) * 1.6,
      life: 1,
      color,
    });
  }
}

function applyDefense(sector, type) {
  if (sector.owner !== TEAM.PLAYER) return "You can only place defenses on your own sectors.";

  if (type === "harbor" || type === "mines") {
    if (!sector.isWater) return "Sea defenses can only be placed on water sectors.";
  }

  if (type === "battery" && !neighbors(sector).some((n) => n.isWater)) {
    return "Coastal battery requires coastline (adjacent water).";
  }

  if (state.gold < ACTIONS[type].cost) return "Not enough gold.";

  state.gold -= ACTIONS[type].cost;
  sector.defenses[type] += 1;

  if (type === "fort") {
    sector.maxHp += 35;
    sector.hp += 35;
    sector.defense += 6;
  }
  if (type === "bunker") {
    sector.attack += 10;
    sector.range = Math.min(3, sector.range + 1);
  }
  if (type === "radar") {
    sector.defense += 2;
  }
  if (type === "harbor") {
    sector.attack += 6;
  }
  if (type === "mines") {
    sector.defense += 3;
  }
  if (type === "battery") {
    sector.attack += 12;
    sector.range = 3;
  }

  return `${type} deployed.`;
}

function launchPlane(type, origin, target) {
  if (state.gold < ACTIONS[type].cost) return "Not enough gold.";
  state.gold -= ACTIONS[type].cost;

  state.planes.push({
    type,
    owner: TEAM.PLAYER,
    from: origin,
    to: target,
    progress: 0,
  });

  return type === "plane" ? "Fighter launched." : "Paratroopers en route.";
}

function playerTurn(source, target) {
  if (!source || source.owner !== TEAM.PLAYER) return "Select one of your sectors first.";

  const action = state.selectedAction;

  if (["fort", "bunker", "radar", "harbor", "mines", "battery"].includes(action)) {
    return applyDefense(source, action);
  }

  if (action === "plane" || action === "drop") {
    if (target.owner === TEAM.PLAYER) return "Air units must target hostile or neutral sectors.";
    return launchPlane(action, source, target);
  }

  if (action === "attack") {
    const adjacent = neighbors(source).includes(target);
    if (!adjacent) return "Attack requires adjacent sectors.";
    if (target.owner === TEAM.PLAYER) return "Cannot attack your own sector.";
    resolveCombat(source, target, false);
    return "Assault executed.";
  }

  return "Action unavailable.";
}

function enemyAI(dt) {
  state.clock += dt;
  if (state.clock < 1.2) return;
  state.clock = 0;

  const enemySectors = state.map.filter((s) => s.owner === TEAM.ENEMY);
  if (!enemySectors.length) return;

  const acting = randomPick(enemySectors);
  const frontier = neighbors(acting).filter((n) => n.owner !== TEAM.ENEMY);
  if (!frontier.length) return;

  const target = frontier.sort((a, b) => a.hp - b.hp)[0];

  if (Math.random() < 0.16 && target.isWater) {
    acting.defenses.harbor += 1;
    acting.attack += 4;
    return;
  }

  resolveCombat(acting, target, false);
}

function processPlanes(dt) {
  for (let i = state.planes.length - 1; i >= 0; i -= 1) {
    const p = state.planes[i];
    p.progress += dt * 0.45;

    if (p.progress >= 1) {
      if (p.type === "plane") {
        resolveCombat(p.from, p.to, true);
      } else {
        const captureStrength = 50 + p.from.defenses.radar * 10;
        p.to.hp -= captureStrength;
        if (p.to.hp <= 0) {
          p.to.owner = TEAM.PLAYER;
          p.to.hp = p.to.maxHp * 0.35;
          p.to.defenses = { fort: 0, bunker: 0, radar: 0, harbor: 0, mines: 0, battery: 0 };
          popParticles(p.to, "#d4ebff");
        }
      }
      state.planes.splice(i, 1);
    }
  }
}

function updateEconomy(dt) {
  const owned = state.map.filter((s) => s.owner === TEAM.PLAYER);
  const income = owned.length * 1.8 + owned.reduce((sum, s) => sum + s.defenses.harbor * 0.8 + s.defenses.fort * 0.4, 0);
  state.gold += income * dt;

  owned.forEach((s) => {
    s.hp = clamp(s.hp + dt * 1.8, 0, s.maxHp);
  });

  return income;
}

function updateEffects(dt) {
  state.projectiles.forEach((p) => {
    p.life -= dt * 2.2;
  });
  state.projectiles = state.projectiles.filter((p) => p.life > 0);

  state.particles.forEach((p) => {
    p.life -= dt * 1.5;
    p.x += p.dx;
    p.y += p.dy;
  });
  state.particles = state.particles.filter((p) => p.life > 0);
}

function drawEffects() {
  const scale = Math.min(canvas.width / (GRID.cols * S), canvas.height / (GRID.rows * S));
  const tileSize = S * scale;
  const mapW = GRID.cols * tileSize;
  const mapH = GRID.rows * tileSize;
  const ox = (canvas.width - mapW) * 0.5;
  const oy = (canvas.height - mapH) * 0.5;

  state.projectiles.forEach((p) => {
    const x = ox + (p.x / S - 0.5) * tileSize;
    const y = oy + (p.y / S - 0.5) * tileSize;
    const tx = ox + (p.tx / S - 0.5) * tileSize;
    const ty = oy + (p.ty / S - 0.5) * tileSize;
    const t = 1 - p.life;
    const px = x + (tx - x) * t;
    const py = y + (ty - y) * t;

    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(px + tileSize * 0.5, py + tileSize * 0.5, 3, 0, Math.PI * 2);
    ctx.fill();
  });

  state.particles.forEach((p) => {
    const px = ox + (p.x / S - 0.5) * tileSize;
    const py = oy + (p.y / S - 0.5) * tileSize;

    ctx.globalAlpha = p.life;
    ctx.fillStyle = p.color;
    ctx.fillRect(px + tileSize * 0.5, py + tileSize * 0.5, 2, 2);
    ctx.globalAlpha = 1;
  });

  state.planes.forEach((p) => {
    const fromX = ox + p.from.col * tileSize + tileSize * 0.5;
    const fromY = oy + p.from.row * tileSize + tileSize * 0.5;
    const toX = ox + p.to.col * tileSize + tileSize * 0.5;
    const toY = oy + p.to.row * tileSize + tileSize * 0.5;

    const px = fromX + (toX - fromX) * p.progress;
    const py = fromY + (toY - fromY) * p.progress;

    ctx.fillStyle = p.type === "plane" ? "#e9f2ff" : "#ffe6ad";
    ctx.beginPath();
    ctx.moveTo(px, py - 6);
    ctx.lineTo(px + 8, py + 4);
    ctx.lineTo(px - 8, py + 4);
    ctx.closePath();
    ctx.fill();
  });
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#0a1020";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  state.map.forEach(drawSector);
  drawEffects();
}

function pointToSector(x, y) {
  return state.map.find((s) => {
    if (!s.screen) return false;
    return x >= s.screen.x && x <= s.screen.x + s.screen.size && y >= s.screen.y && y <= s.screen.y + s.screen.size;
  });
}

canvas.addEventListener("click", (ev) => {
  const clicked = pointToSector(ev.clientX, ev.clientY);
  if (!clicked) return;

  if (!state.selectedSectorId) {
    if (clicked.owner === TEAM.PLAYER) {
      state.selectedSectorId = clicked.id;
      el.actionInfo.textContent = ACTIONS[state.selectedAction].label;
    }
    return;
  }

  const selected = state.map.find((s) => s.id === state.selectedSectorId);
  const msg = playerTurn(selected, clicked);
  el.actionInfo.textContent = msg;

  if (state.selectedAction === "attack" || state.selectedAction === "plane" || state.selectedAction === "drop") {
    if (clicked.owner === TEAM.PLAYER) {
      state.selectedSectorId = clicked.id;
    }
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

function updateHud(currentIncome) {
  const own = state.map.filter((s) => s.owner === TEAM.PLAYER).length;
  const enemy = state.map.filter((s) => s.owner === TEAM.ENEMY).length;

  el.gold.textContent = Math.floor(state.gold);
  el.income.textContent = `${currentIncome.toFixed(1)}/s`;
  el.sectors.textContent = own;
  el.enemySectors.textContent = enemy;

  if (enemy === 0) {
    el.actionInfo.textContent = "Victory! Enemy front collapsed.";
  } else if (own === 0) {
    el.actionInfo.textContent = "Defeat. Your command network was lost.";
  }
}

let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.035);
  last = now;

  const income = updateEconomy(dt);
  enemyAI(dt);
  processPlanes(dt);
  updateEffects(dt);
  draw();
  updateHud(income);

  requestAnimationFrame(frame);
}

initMap();
requestAnimationFrame(frame);
