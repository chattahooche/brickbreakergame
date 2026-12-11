(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const W = canvas.width;
  const H = canvas.height;

  const ui = {
    score: document.getElementById("score"),
    best: document.getElementById("best"),
    waveLabel: document.getElementById("waveLabel"),
    waveProgress: document.getElementById("waveProgress"),
    lives: document.getElementById("livesDisplay"),
    start: document.getElementById("startScreen"),
    pause: document.getElementById("pauseScreen"),
    gameOver: document.getElementById("gameOverScreen"),
    wave: document.getElementById("waveScreen"),
    finalScore: document.getElementById("finalScore"),
    finalWave: document.getElementById("finalWave"),
    nextWaveTitle: document.getElementById("nextWaveTitle"),
    nextWaveCopy: document.getElementById("nextWaveCopy"),
    toast: document.getElementById("toast"),
    tip: document.getElementById("tip"),
    mute: document.getElementById("muteButton"),
  };

  const palette = {
    slime: ["#b5f04a", "#719b22"],
    bat: ["#8f5cff", "#5532a2"],
    imp: ["#ff5d6c", "#ad293b"],
    cyclops: ["#ffb52d", "#b96812"],
    boss: ["#ff4e9b", "#8f245b"],
  };

  let state = "start";
  let score = 0;
  let best = Number(localStorage.getItem("monster-breakout-best") || 0);
  let lives = 3;
  let wave = 1;
  let monsters = [];
  let balls = [];
  let particles = [];
  let powerups = [];
  let popups = [];
  let stars = [];
  let totalMonsters = 0;
  let defeated = 0;
  let combo = 0;
  let comboTimer = 0;
  let shake = 0;
  let flash = 0;
  let lastTime = 0;
  let muted = false;
  let keys = {};
  let targetPaddleX = W / 2;
  let waveTimeout = 0;

  const paddle = {
    x: W / 2 - 65,
    y: H - 48,
    w: 130,
    baseW: 130,
    h: 18,
    speed: 640,
    wideUntil: 0,
    shield: 0,
  };

  function roundedRect(x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
  }

  function initStars() {
    stars = Array.from({ length: 72 }, (_, i) => ({
      x: (i * 149.7) % W,
      y: (i * 83.3) % H,
      r: i % 7 === 0 ? 1.7 : 0.8,
      a: 0.18 + (i % 5) * 0.09,
    }));
  }

  function createBall(stuck = true, offset = 0) {
    return {
      x: paddle.x + paddle.w / 2 + offset,
      y: paddle.y - 13,
      r: 8,
      vx: 250 + wave * 7,
      vy: -(350 + wave * 9),
      speed: 430 + Math.min(wave * 15, 110),
      stuck,
      trail: [],
      fireUntil: 0,
    };
  }

  function buildWave() {
    monsters = [];
    powerups = [];
    particles = [];
    popups = [];
    defeated = 0;
    combo = 0;
    const bossWave = wave % 3 === 0;
    const rows = bossWave ? 4 : Math.min(4 + Math.floor((wave - 1) / 2), 6);
    const cols = 9;
    const gap = 8;
    const mx = 60;
    const top = 64;
    const cellW = (W - mx * 2 - gap * (cols - 1)) / cols;
    const cellH = 55;

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        if (!bossWave && wave === 1 && ((row === 0 && [0, 8].includes(col)) || (row === 3 && [0, 1, 7, 8].includes(col)))) continue;
        const strength = row >= 3 ? 2 : 1;
        const types = wave < 2 ? ["slime", "bat"] : ["slime", "bat", "imp", "cyclops"];
        const type = types[(row + col * 2 + wave) % types.length];
        let hp = strength + (type === "cyclops" ? 1 : 0) + Math.floor((wave - 1) / 5);
        hp = Math.min(hp, 4);
        monsters.push({
          x: mx + col * (cellW + gap),
          y: top + row * (cellH + gap),
          w: cellW,
          h: cellH,
          hp,
          maxHp: hp,
          type,
          phase: (row * 2.2 + col) * 0.45,
          hit: 0,
          dead: false,
        });
      }
    }

    if (bossWave) {
      const bossW = 260;
      const bossH = 84;
      monsters.push({
        x: W / 2 - bossW / 2,
        y: top + rows * (cellH + gap) + 3,
        w: bossW,
        h: bossH,
        hp: 8 + wave * 2,
        maxHp: 8 + wave * 2,
        type: "boss",
        phase: 0,
        hit: 0,
        dead: false,
      });
    }

    totalMonsters = monsters.length;
    balls = [createBall(true)];
    paddle.x = W / 2 - paddle.baseW / 2;
    paddle.w = paddle.baseW;
    paddle.shield = 0;
    updateHud();
  }

  function resetGame() {
    score = 0;
    lives = 3;
    wave = 1;
    buildWave();
  }

  function launchBalls() {
    let launched = false;
    balls.forEach((ball, i) => {
      if (!ball.stuck) return;
      const angle = (-Math.PI / 2) + (i - (balls.length - 1) / 2) * 0.22;
      ball.vx = Math.cos(angle) * ball.speed;
      ball.vy = Math.sin(angle) * ball.speed;
      ball.stuck = false;
      launched = true;
    });
    if (launched) sound("launch");
  }

  function startGame() {
    clearTimeout(waveTimeout);
    resetGame();
    state = "playing";
    hideScreens();
    sound("start");
  }

  function hideScreens() {
    document.querySelectorAll(".screen").forEach((el) => el.classList.remove("active"));
  }

  function togglePause(force) {
    if (!["playing", "paused"].includes(state)) return;
    const shouldPause = typeof force === "boolean" ? force : state === "playing";
    state = shouldPause ? "paused" : "playing";
    ui.pause.classList.toggle("active", shouldPause);
  }

  function updateHud() {
    ui.score.textContent = String(score).padStart(6, "0");
    ui.best.textContent = String(Math.max(best, score)).padStart(6, "0");
    ui.waveLabel.textContent = wave % 3 === 0 ? `Wave ${wave} · Boss` : `Wave ${wave}`;
    ui.waveProgress.style.width = `${totalMonsters ? (defeated / totalMonsters) * 100 : 0}%`;
    ui.lives.innerHTML = Array.from({ length: lives }, () => '<span class="heart">♥</span>').join("");
  }

  function showToast(text, color = "#b5f04a") {
    ui.toast.textContent = text;
    ui.toast.style.background = color;
    ui.toast.classList.remove("show");
    void ui.toast.offsetWidth;
    ui.toast.classList.add("show");
  }

  function addScore(points, x, y) {
    combo++;
    comboTimer = 2.2;
    const multiplier = Math.min(1 + Math.floor(combo / 5), 5);
    const value = points * multiplier;
    score += value;
    popups.push({ x, y, text: multiplier > 1 ? `+${value}  ×${multiplier}` : `+${value}`, life: 1 });
    if (score > best) {
      best = score;
      localStorage.setItem("monster-breakout-best", String(best));
    }
    updateHud();
  }

  function spawnParticles(x, y, color, count = 10, speed = 170) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 30 + Math.random() * speed;
      particles.push({
        x, y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        size: 2 + Math.random() * 5,
        life: 0.4 + Math.random() * 0.45,
        maxLife: 0.85,
        color,
      });
    }
  }

  function maybeDrop(monster) {
    if (Math.random() > 0.14 || monster.type === "boss") return;
    const types = ["wide", "multi", "shield", "fire"];
    const type = types[Math.floor(Math.random() * types.length)];
    powerups.push({ x: monster.x + monster.w / 2, y: monster.y + monster.h / 2, vy: 110, r: 15, type, spin: 0 });
  }

  function activatePowerup(type) {
    const now = performance.now();
    if (type === "wide") {
      paddle.w = 190;
      paddle.wideUntil = now + 12000;
      showToast("WIDE PADDLE", "#b5f04a");
    } else if (type === "multi") {
      const source = balls.find((b) => !b.stuck) || balls[0];
      const variants = [-0.35, 0.35].map((shift) => {
        const angle = Math.atan2(source.vy, source.vx) + shift;
        return { ...source, vx: Math.cos(angle) * source.speed, vy: Math.sin(angle) * source.speed, trail: [], stuck: false };
      });
      balls.push(...variants);
      showToast("MULTIBALL", "#8f5cff");
    } else if (type === "shield") {
      paddle.shield = 1;
      showToast("BOTTOM SHIELD", "#55d8ff");
    } else if (type === "fire") {
      balls.forEach((b) => { b.fireUntil = now + 10000; });
      showToast("FIRE ORB", "#ff7c36");
    }
    addScore(150, paddle.x + paddle.w / 2, paddle.y - 10);
    sound("power");
  }

  function circleRect(ball, rect) {
    const cx = Math.max(rect.x, Math.min(ball.x, rect.x + rect.w));
    const cy = Math.max(rect.y, Math.min(ball.y, rect.y + rect.h));
    const dx = ball.x - cx;
    const dy = ball.y - cy;
    return dx * dx + dy * dy <= ball.r * ball.r;
  }

  function hitMonster(ball, monster) {
    const fromLeft = Math.abs((ball.x + ball.r) - monster.x);
    const fromRight = Math.abs((ball.x - ball.r) - (monster.x + monster.w));
    const fromTop = Math.abs((ball.y + ball.r) - monster.y);
    const fromBottom = Math.abs((ball.y - ball.r) - (monster.y + monster.h));
    if (Math.min(fromLeft, fromRight) < Math.min(fromTop, fromBottom)) ball.vx *= -1;
    else ball.vy *= -1;

    const fire = performance.now() < ball.fireUntil;
    monster.hp -= fire ? 2 : 1;
    monster.hit = 0.14;
    shake = Math.max(shake, monster.type === "boss" ? 7 : 3);
    spawnParticles(ball.x, ball.y, palette[monster.type][0], fire ? 14 : 7, 110);
    sound(monster.hp <= 0 ? "monster" : "hit");

    if (monster.hp <= 0) {
      monster.dead = true;
      defeated++;
      addScore(monster.type === "boss" ? 1000 : 100 * monster.maxHp, monster.x + monster.w / 2, monster.y);
      spawnParticles(monster.x + monster.w / 2, monster.y + monster.h / 2, palette[monster.type][0], monster.type === "boss" ? 42 : 18, 260);
      maybeDrop(monster);
      updateHud();
    } else {
      addScore(20, ball.x, ball.y);
    }
  }

  function update(dt, now) {
    if (state !== "playing") return;

    if (keys.ArrowLeft || keys.KeyA) targetPaddleX = paddle.x + paddle.w / 2 - paddle.speed * dt;
    if (keys.ArrowRight || keys.KeyD) targetPaddleX = paddle.x + paddle.w / 2 + paddle.speed * dt;
    const desired = Math.max(paddle.w / 2 + 12, Math.min(W - paddle.w / 2 - 12, targetPaddleX));
    paddle.x += (desired - (paddle.x + paddle.w / 2)) * Math.min(1, dt * 16);
    paddle.x = Math.max(12, Math.min(W - paddle.w - 12, paddle.x));

    if (paddle.wideUntil && now > paddle.wideUntil) {
      paddle.w = paddle.baseW;
      paddle.wideUntil = 0;
    }

    comboTimer -= dt;
    if (comboTimer <= 0) combo = 0;
    shake = Math.max(0, shake - dt * 25);
    flash = Math.max(0, flash - dt * 2.5);

    balls.forEach((ball) => {
      if (ball.stuck) {
        ball.x = paddle.x + paddle.w / 2;
        ball.y = paddle.y - 13;
        return;
      }

      ball.trail.unshift({ x: ball.x, y: ball.y });
      if (ball.trail.length > (now < ball.fireUntil ? 13 : 8)) ball.trail.pop();

      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;

      if (ball.x - ball.r < 0) { ball.x = ball.r; ball.vx = Math.abs(ball.vx); sound("wall"); }
      if (ball.x + ball.r > W) { ball.x = W - ball.r; ball.vx = -Math.abs(ball.vx); sound("wall"); }
      if (ball.y - ball.r < 0) { ball.y = ball.r; ball.vy = Math.abs(ball.vy); sound("wall"); }

      if (ball.vy > 0 && circleRect(ball, paddle) && ball.y < paddle.y + paddle.h) {
        const offset = (ball.x - (paddle.x + paddle.w / 2)) / (paddle.w / 2);
        const angle = -Math.PI / 2 + offset * 1.05;
        ball.vx = Math.cos(angle) * ball.speed;
        ball.vy = Math.sin(angle) * ball.speed;
        ball.y = paddle.y - ball.r - 1;
        spawnParticles(ball.x, paddle.y, "#b5f04a", 6, 90);
        sound("paddle");
      }

      for (const monster of monsters) {
        if (!monster.dead && circleRect(ball, monster)) {
          hitMonster(ball, monster);
          break;
        }
      }
    });

    balls = balls.filter((ball) => {
      if (ball.y - ball.r <= H) return true;
      if (paddle.shield > 0) {
        paddle.shield = 0;
        ball.y = H - 22;
        ball.vy = -Math.abs(ball.vy);
        flash = 0.55;
        showToast("SHIELD SAVED YOU", "#55d8ff");
        sound("shield");
        return true;
      }
      return false;
    });

    if (!balls.length) loseLife();

    powerups.forEach((p) => {
      p.y += p.vy * dt;
      p.spin += dt * 3;
      if (p.y + p.r > paddle.y && p.y - p.r < paddle.y + paddle.h && p.x > paddle.x && p.x < paddle.x + paddle.w) {
        p.caught = true;
        activatePowerup(p.type);
      }
    });
    powerups = powerups.filter((p) => !p.caught && p.y < H + 30);

    particles.forEach((p) => {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 190 * dt;
      p.life -= dt;
    });
    particles = particles.filter((p) => p.life > 0);
    popups.forEach((p) => { p.y -= 34 * dt; p.life -= dt; });
    popups = popups.filter((p) => p.life > 0);
    monsters.forEach((m) => { m.hit = Math.max(0, m.hit - dt); });

    if (monsters.length && monsters.every((m) => m.dead)) completeWave();
  }

  function loseLife() {
    lives--;
    combo = 0;
    updateHud();
    sound("lose");
    if (lives <= 0) {
      state = "gameover";
      ui.finalScore.textContent = score.toLocaleString();
      ui.finalWave.textContent = wave;
      ui.gameOver.classList.add("active");
      return;
    }
    balls = [createBall(true)];
    paddle.w = paddle.baseW;
    paddle.shield = 0;
    showToast(lives === 1 ? "LAST LIFE" : "TRY AGAIN", "#ff4e9b");
  }

  function completeWave() {
    state = "between";
    flash = 1;
    score += 500 * wave;
    updateHud();
    sound("wave");
    const wasBoss = wave % 3 === 0;
    wave++;
    ui.nextWaveTitle.textContent = `Wave ${wave}`;
    ui.nextWaveCopy.textContent = wasBoss ? "Boss crushed. The deeper dungeon awaits…" : wave % 3 === 0 ? "Boss warning: something huge is waking up…" : "Meaner monsters are crawling out of the dark…";
    ui.wave.classList.add("active");
    waveTimeout = setTimeout(() => {
      ui.wave.classList.remove("active");
      buildWave();
      state = "playing";
    }, 2100);
  }

  function drawBackground(time) {
    const gradient = ctx.createLinearGradient(0, 0, 0, H);
    gradient.addColorStop(0, "#1a112b");
    gradient.addColorStop(1, "#100b1c");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    stars.forEach((s, i) => {
      ctx.globalAlpha = s.a + Math.sin(time * 0.0015 + i) * 0.08;
      ctx.fillStyle = i % 9 === 0 ? "#b5f04a" : "#c6b2e8";
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();

    ctx.strokeStyle = "rgba(255,255,255,.025)";
    ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 48) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 48) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    const glow = ctx.createRadialGradient(W / 2, H * .42, 10, W / 2, H * .42, 430);
    glow.addColorStop(0, "rgba(125,72,192,.14)");
    glow.addColorStop(1, "rgba(20,10,35,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
  }

  function drawMonster(m, time) {
    if (m.dead) return;
    const colors = palette[m.type];
    const bob = Math.sin(time * 0.002 + m.phase) * 2;
    const x = m.x;
    const y = m.y + bob;
    const hpRatio = m.hp / m.maxHp;
    const blink = Math.sin(time * 0.001 + m.phase * 2) > 0.985;

    ctx.save();
    if (m.hit) {
      ctx.translate((Math.random() - .5) * 5, (Math.random() - .5) * 3);
      ctx.globalCompositeOperation = "screen";
    }
    ctx.shadowColor = colors[0] + "55";
    ctx.shadowBlur = 14;
    roundedRect(x, y, m.w, m.h, m.type === "boss" ? 24 : 15);
    const body = ctx.createLinearGradient(x, y, x, y + m.h);
    body.addColorStop(0, m.hit ? "#ffffff" : colors[0]);
    body.addColorStop(1, colors[1]);
    ctx.fillStyle = body;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(13,7,23,.75)";
    ctx.stroke();

    ctx.fillStyle = "rgba(255,255,255,.2)";
    roundedRect(x + 8, y + 6, m.w - 16, 5, 3);
    ctx.fill();

    if (m.type === "bat") {
      ctx.fillStyle = colors[1];
      ctx.beginPath(); ctx.moveTo(x + 8, y + 18); ctx.lineTo(x - 12, y + 7); ctx.lineTo(x - 5, y + 37); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x + m.w - 8, y + 18); ctx.lineTo(x + m.w + 12, y + 7); ctx.lineTo(x + m.w + 5, y + 37); ctx.closePath(); ctx.fill();
    } else if (["imp", "boss"].includes(m.type)) {
      ctx.fillStyle = "#f3df9f";
      ctx.strokeStyle = "#170c23";
      ctx.lineWidth = 2;
      const hw = m.type === "boss" ? 21 : 13;
      ctx.beginPath(); ctx.moveTo(x + 10, y + 6); ctx.lineTo(x + 17, y - hw); ctx.lineTo(x + 31, y + 8); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + m.w - 10, y + 6); ctx.lineTo(x + m.w - 17, y - hw); ctx.lineTo(x + m.w - 31, y + 8); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (m.type === "slime") {
      ctx.fillStyle = colors[0];
      ctx.beginPath(); ctx.arc(x + m.w * .28, y + 2, 10, Math.PI, 0); ctx.fill();
      ctx.beginPath(); ctx.arc(x + m.w * .72, y + 2, 9, Math.PI, 0); ctx.fill();
    }

    const eyeY = y + m.h * .4;
    const eyeGap = m.type === "boss" ? 52 : 19;
    const eyeSize = m.type === "boss" ? 11 : 7;
    if (m.type === "cyclops") {
      drawEye(x + m.w / 2, eyeY, 12, blink, time, m.phase);
    } else {
      drawEye(x + m.w / 2 - eyeGap / 2, eyeY, eyeSize, blink, time, m.phase);
      drawEye(x + m.w / 2 + eyeGap / 2, eyeY, eyeSize, blink, time, m.phase + .4);
    }

    ctx.strokeStyle = "#251238";
    ctx.lineWidth = m.type === "boss" ? 5 : 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    if (m.type === "slime") {
      ctx.arc(x + m.w / 2, y + m.h * .66, 8, .1, Math.PI - .1);
    } else {
      ctx.moveTo(x + m.w / 2 - 9, y + m.h * .68);
      ctx.quadraticCurveTo(x + m.w / 2, y + m.h * .59, x + m.w / 2 + 9, y + m.h * .68);
    }
    ctx.stroke();

    if (m.type === "boss" || m.maxHp > 1) {
      const barW = m.w * .7;
      ctx.fillStyle = "rgba(15,8,24,.45)";
      roundedRect(x + (m.w - barW) / 2, y + m.h - 10, barW, 4, 2); ctx.fill();
      ctx.fillStyle = hpRatio > .5 ? "#b5f04a" : hpRatio > .25 ? "#ffc247" : "#fff";
      roundedRect(x + (m.w - barW) / 2, y + m.h - 10, barW * hpRatio, 4, 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawEye(x, y, size, blink, time, phase) {
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.ellipse(x, y, size, blink ? 1.2 : size * 1.15, 0, 0, Math.PI * 2);
    ctx.fill();
    if (!blink) {
      ctx.fillStyle = "#1b0e2a";
      ctx.beginPath();
      ctx.arc(x + Math.sin(time * .001 + phase) * 1.5, y + 1, size * .42, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "white";
      ctx.beginPath(); ctx.arc(x - 1, y - 2, size * .14, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawPaddle(now) {
    if (paddle.shield) {
      const g = ctx.createLinearGradient(0, H - 26, 0, H);
      g.addColorStop(0, "rgba(85,216,255,0)");
      g.addColorStop(1, "rgba(85,216,255,.38)");
      ctx.fillStyle = g;
      ctx.fillRect(0, H - 26, W, 26);
      ctx.strokeStyle = "#55d8ff";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, H - 3); ctx.lineTo(W, H - 3); ctx.stroke();
    }

    ctx.save();
    ctx.shadowColor = "rgba(181,240,74,.48)";
    ctx.shadowBlur = 18;
    roundedRect(paddle.x, paddle.y, paddle.w, paddle.h, 9);
    const g = ctx.createLinearGradient(paddle.x, paddle.y, paddle.x, paddle.y + paddle.h);
    g.addColorStop(0, "#d2ff77");
    g.addColorStop(1, "#75a625");
    ctx.fillStyle = g;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "#171020";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,.55)";
    roundedRect(paddle.x + 10, paddle.y + 4, paddle.w - 20, 3, 2); ctx.fill();
    ctx.fillStyle = "#28153b";
    ctx.beginPath(); ctx.arc(paddle.x + 15, paddle.y + paddle.h / 2, 4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(paddle.x + paddle.w - 15, paddle.y + paddle.h / 2, 4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    if (paddle.wideUntil) {
      const seconds = Math.max(0, Math.ceil((paddle.wideUntil - now) / 1000));
      ctx.fillStyle = "rgba(255,255,255,.6)";
      ctx.font = "800 10px Nunito";
      ctx.textAlign = "center";
      ctx.fillText(`${seconds}s`, paddle.x + paddle.w / 2, paddle.y + 31);
    }
  }

  function drawBalls(now) {
    balls.forEach((ball) => {
      const fire = now < ball.fireUntil;
      ball.trail.forEach((p, i) => {
        ctx.globalAlpha = (1 - i / ball.trail.length) * .35;
        ctx.fillStyle = fire ? "#ff642e" : "#a770ff";
        ctx.beginPath(); ctx.arc(p.x, p.y, ball.r * (1 - i / ball.trail.length * .6), 0, Math.PI * 2); ctx.fill();
      });
      ctx.globalAlpha = 1;
      ctx.shadowColor = fire ? "#ff5b2b" : "#c9a4ff";
      ctx.shadowBlur = fire ? 24 : 15;
      const g = ctx.createRadialGradient(ball.x - 2, ball.y - 3, 1, ball.x, ball.y, ball.r);
      g.addColorStop(0, "#fff");
      g.addColorStop(.35, fire ? "#ffe66a" : "#e6d9ff");
      g.addColorStop(1, fire ? "#ff4b1f" : "#8f5cff");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
    });
  }

  function drawPowerups() {
    const symbols = { wide: "↔", multi: "×3", shield: "◇", fire: "♨" };
    const colors = { wide: "#b5f04a", multi: "#a978ff", shield: "#55d8ff", fire: "#ff7c36" };
    powerups.forEach((p) => {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(Math.sin(p.spin) * .16);
      ctx.shadowColor = colors[p.type];
      ctx.shadowBlur = 14;
      ctx.fillStyle = colors[p.type];
      roundedRect(-p.r, -p.r, p.r * 2, p.r * 2, 8); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "#171020"; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = "#171020";
      ctx.font = `900 ${p.type === "multi" ? 10 : 17}px Nunito`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(symbols[p.type], 0, 1);
      ctx.restore();
    });
  }

  function drawEffects() {
    particles.forEach((p) => {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;
    popups.forEach((p) => {
      ctx.globalAlpha = p.life;
      ctx.fillStyle = "#fff";
      ctx.font = "900 13px Nunito";
      ctx.textAlign = "center";
      ctx.fillText(p.text, p.x, p.y);
    });
    ctx.globalAlpha = 1;
  }

  function render(now) {
    ctx.save();
    const sx = shake ? (Math.random() - .5) * shake : 0;
    const sy = shake ? (Math.random() - .5) * shake : 0;
    ctx.translate(sx, sy);
    drawBackground(now);
    monsters.forEach((m) => drawMonster(m, now));
    drawPowerups();
    drawPaddle(now);
    drawBalls(now);
    drawEffects();

    if (combo >= 3 && state === "playing") {
      ctx.textAlign = "left";
      ctx.fillStyle = "rgba(255,255,255,.62)";
      ctx.font = "900 11px Nunito";
      ctx.fillText("COMBO", 18, H - 32);
      ctx.fillStyle = combo >= 10 ? "#ff4e9b" : "#b5f04a";
      ctx.font = "400 22px Bungee";
      ctx.fillText(`×${combo}`, 18, H - 10);
    }

    if (balls.some((b) => b.stuck) && state === "playing") {
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(255,255,255,.65)";
      ctx.font = "900 11px Nunito";
      ctx.fillText("PRESS SPACE OR TAP TO LAUNCH", W / 2, H - 74);
    }
    ctx.restore();

    if (flash > 0) {
      ctx.fillStyle = `rgba(190,235,255,${flash * .3})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  let audioCtx;
  function sound(type) {
    if (muted) return;
    try {
      audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      const sounds = {
        start: [260, 520, .18, "triangle"], launch: [330, 500, .08, "sine"],
        hit: [170, 105, .055, "square"], monster: [190, 65, .12, "sawtooth"],
        paddle: [220, 320, .045, "triangle"], wall: [160, 180, .025, "sine"],
        power: [380, 780, .22, "triangle"], shield: [150, 650, .25, "sine"],
        lose: [180, 70, .32, "sawtooth"], wave: [310, 760, .38, "triangle"],
      };
      const [from, to, duration, waveType] = sounds[type];
      osc.type = waveType;
      osc.frequency.setValueAtTime(from, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(Math.max(to, 20), audioCtx.currentTime + duration);
      gain.gain.setValueAtTime(type === "wall" ? .025 : .06, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(.001, audioCtx.currentTime + duration);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(); osc.stop(audioCtx.currentTime + duration);
    } catch (_) { /* Audio is an enhancement. */ }
  }

  function setPointerPosition(clientX) {
    const rect = canvas.getBoundingClientRect();
    targetPaddleX = ((clientX - rect.left) / rect.width) * W;
  }

  window.addEventListener("keydown", (e) => {
    keys[e.code] = true;
    if (["ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
    if (e.code === "Space") {
      if (state === "start" || state === "gameover") startGame();
      else if (state === "playing") launchBalls();
    }
    if (e.code === "KeyP" || e.code === "Escape") togglePause();
  });
  window.addEventListener("keyup", (e) => { keys[e.code] = false; });
  window.addEventListener("blur", () => { if (state === "playing") togglePause(true); });
  canvas.addEventListener("pointermove", (e) => setPointerPosition(e.clientX));
  canvas.addEventListener("pointerdown", (e) => {
    setPointerPosition(e.clientX);
    if (state === "playing") launchBalls();
  });

  document.getElementById("startButton").addEventListener("click", startGame);
  document.getElementById("restartButton").addEventListener("click", startGame);
  document.getElementById("resumeButton").addEventListener("click", () => togglePause(false));
  document.getElementById("pauseButton").addEventListener("click", () => togglePause());
  ui.mute.addEventListener("click", () => {
    muted = !muted;
    ui.mute.textContent = muted ? "×" : "♪";
    ui.mute.setAttribute("aria-label", muted ? "Unmute sound" : "Mute sound");
  });

  const tips = [
    "Tip: Hit monsters without dropping the ball to build your combo.",
    "Tip: Purple drops split your orb into three.",
    "Tip: Every third wave brings a dungeon boss.",
    "Tip: The blue shield saves one missed ball.",
  ];
  let tipIndex = 0;
  setInterval(() => {
    tipIndex = (tipIndex + 1) % tips.length;
    ui.tip.textContent = tips[tipIndex];
  }, 6000);

  function loop(time) {
    const dt = Math.min((time - lastTime) / 1000 || 0, 0.025);
    lastTime = time;
    update(dt, time);
    render(time);
    requestAnimationFrame(loop);
  }

  initStars();
  buildWave();
  ui.best.textContent = String(best).padStart(6, "0");
  requestAnimationFrame(loop);
})();
