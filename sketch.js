// ============================================================
//  BENEATH THE RIPPLES — optimized + monster AI state machine
// ============================================================
 
let cam;
let cols, rows;
let current, previous;
const damping = 0.8;
let res;
 
let boat, boatPrev;
let boatVel;
let monster;

let health = 3.0;
const MAX_HEALTH = 3.0;
let prevHeartCount = 3;

let damageFlash = 0;
let gameState = 'title';

let chargeLevel = 0;
const MAX_CHARGE = 100;
const CHARGE_PULSE_NEAR_DIST = 250;

let lastKnownMonsterDist = null;
 
let waterGraphics;
let totalEnergy = 0;
 
let rippleSources = [];
const MAX_RIPPLE_SOURCES = 20;
const RIPPLE_MAX_AGE = 120;

let stillTimer = 0;
const STEALTH_THRESHOLD = 60;
let stealthActive = false;
let stealthMessage = '';
let stealthMsgTimer = 0;

const DAMAGE_PER_FRAME = 0.025;

const BOAT_ACCEL = 0.08;
const BOAT_DAMPING = 0.72;

// --- instructions screen ---
let instrMoveTimer = 0;
let instrHideTimer = 0;
let instrMoveDone = false;
let instrHideDone = false;
let instrBtnTimer = 0;
let instrPageBtnTimer = 0;
let titleBoatY = 0;
let titleBoatTimer = 0;
let buttonHoverTimer = 0;
const BUTTON_HOLD_FRAMES = 90; // 1.5s @60fps
let pointer;
let rawPointer;
let trackingFound = false;
const BRIGHTNESS_THRESHOLD = 240;
const TRACKING_STEP = 3;
const TRACKING_LERP = 0.18;
 
function preload() {
  let link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'https://fonts.googleapis.com/css2?family=Press+Start+2P&display=swap';
  document.head.appendChild(link);
}

function setup() {
  createCanvas(windowWidth, windowHeight);
  pixelDensity(1);
 
  res = (width * height > 900000) ? 8 : 5;
  cols = floor(width / res);
  rows = floor(height / res);
 
  current  = new Float32Array(cols * rows);
  previous = new Float32Array(cols * rows);
 
  waterGraphics = createGraphics(width, height);
  waterGraphics.pixelDensity(1);
 
  cam = createCapture(VIDEO);
  cam.size(cols, rows);
  cam.hide();
 
  boat = createVector(width / 2, height / 2);
  boatPrev = boat.copy();
  boatVel = createVector(0, 0);
 
  monster = new FluidShadowMonster(50, 50, 60);

  pointer    = createVector(width / 2, height / 2);
  rawPointer = createVector(width / 2, height / 2);
}
 
// ============================================================
function draw() {
  if (gameState === 'instructions') {
    updateTracking();
    drawInstructions();
    return;
  }

  if (gameState === 'title') {
    updateTracking();
    drawTitle();
    return;
  }

  if (gameState === 'gameover') {
    drawGameOver();
    return;
  }

  if (gameState === 'victory') {
    drawVictory();
    return;
  }
 
  background(5, 5, 10);
 
  boatPrev = boat.copy();

  updateTracking();
  if (trackingFound) {
    boatVel.x += (pointer.x - boat.x) * BOAT_ACCEL;
    boatVel.y += (pointer.y - boat.y) * BOAT_ACCEL;
  }
  boatVel.x *= BOAT_DAMPING;
  boatVel.y *= BOAT_DAMPING;
  boat.x = constrain(boat.x + boatVel.x, 0, width);
  boat.y = constrain(boat.y + boatVel.y, 0, height);
 
  let moved = dist(boat.x, boat.y, boatPrev.x, boatPrev.y);

  let distToMonster = dist(boat.x, boat.y, monster.pos.x, monster.pos.y);
  let damageRadius = monster.getDamageRadius();

  if (!stealthActive) {
    lastKnownMonsterDist = distToMonster;
  }

  if (moved > 2) {
    stillTimer = 0;
    if (stealthActive) {
      stealthActive = false;
      stealthMessage = 'Sensed!';
      stealthMsgTimer = 90;
    }

    let bc = floor(boat.x / res);
    let br = floor(boat.y / res);
    let energy = map(moved, 2, 30, 800, 3000);
 
    for (let di = -2; di <= 2; di++) {
      for (let dj = -2; dj <= 2; dj++) {
        let ni = bc + di;
        let nj = br + dj;
        if (ni > 0 && ni < cols - 1 && nj > 0 && nj < rows - 1) {
          previous[ni * rows + nj] = energy * (1 - dist(0, 0, di, dj) / 4);
        }
      }
    }
    recordRipple(boat.x, boat.y, energy);

  } else {
    stillTimer++;
    if (stillTimer >= STEALTH_THRESHOLD && !stealthActive) {
      stealthActive = true;
      stealthMessage = 'Lost Trail...';
      stealthMsgTimer = 120;
    }
  }

  if (stealthActive) {
    totalEnergy *= 0.92;
    for (let r of rippleSources) r.energy *= 0.90;
    rippleSources = rippleSources.filter(r => r.energy > 50);

    health = min(health + 0.005, MAX_HEALTH);

    // charge rate scales with proximity — closer = faster
    if (lastKnownMonsterDist !== null) {
      let chargeRate = constrain(map(lastKnownMonsterDist, 400, 0, 0.0065, 0.104), 0.0065, 0.104);
      chargeLevel = min(MAX_CHARGE, chargeLevel + chargeRate);
    }

    if (chargeLevel >= MAX_CHARGE) {
      gameState = 'victory';
    }
  }

  if (stealthMsgTimer > 0) stealthMsgTimer--;
 
  updateRippleSources();
  calculateWater();
 
  if (frameCount % 3 === 0) {
    totalEnergy = 0;
    let sampleStep = 10;
    for (let i = 0; i < cols; i += sampleStep) {
      for (let j = 0; j < rows; j += sampleStep) {
        totalEnergy += abs(previous[i * rows + j]);
      }
    }
  }
 
  monster.update(boat, rippleSources, totalEnergy, stealthActive);
 
  renderWater();
  image(waterGraphics, 0, 0);

  if (distToMonster < damageRadius) {
    let dmgMult = map(distToMonster, damageRadius, 0, 0.5, 1.5);
    health -= DAMAGE_PER_FRAME * dmgMult;
    health = max(health, 0);

    damageFlash = max(damageFlash, map(distToMonster, 0, damageRadius, 0.6, 0.15));

    if (health <= 0) gameState = 'gameover';
  }

  let currentHeartCount = ceil(health);
  if (currentHeartCount < prevHeartCount && prevHeartCount > 0) {
    monster.growPermanently();
    damageFlash = max(damageFlash, 0.8);
  }
  prevHeartCount = currentHeartCount;
 
  damageFlash *= 0.88;
  if (damageFlash > 0.01) {
    noStroke();
    fill(255, 0, 0, damageFlash * 120);
    rect(0, 0, width, height);
  }

  if (stealthActive && lastKnownMonsterDist !== null) {
    let proximity = constrain(map(lastKnownMonsterDist, CHARGE_PULSE_NEAR_DIST * 1.5, 0, 0, 1), 0, 1);
    let pulseFreq = map(proximity, 0, 1, 0.04, 0.25);
    let pulseAlpha = (sin(frameCount * pulseFreq) + 1) / 2;
    let maxAlpha = map(proximity, 0, 1, 10, 55);
    noStroke();
    fill(180, 0, 0, pulseAlpha * maxAlpha);
    rect(0, 0, width, height);
  }

  drawVignette(distToMonster, damageRadius);

  if (!stealthActive) {
    monster.display();
  }
  drawBoat();
 
  drawUI(monster.state, totalEnergy, distToMonster, damageRadius);
}

// ============================================================
function updateTracking() {
  cam.loadPixels();
  if (cam.pixels.length === 0) return;

  let maxB = 0;
  let maxX = -1, maxY = -1;
  let brightCount = 0;

  for (let j = 0; j < rows; j += TRACKING_STEP) {
    for (let i = 0; i < cols; i += TRACKING_STEP) {
      let idx = (j * cols + i) * 4;
      let brightness = (cam.pixels[idx] + cam.pixels[idx+1] + cam.pixels[idx+2]) / 3;
      if (brightness > maxB) {
        maxB = brightness;
        maxX = i;
        maxY = j;
      }
      if (brightness > BRIGHTNESS_THRESHOLD) brightCount++;
    }
  }

  // valid range: at least 1 pixel, at most 50 (flashlight beam size)
  if (maxB > BRIGHTNESS_THRESHOLD && brightCount >= 1 && brightCount <= 50) {
    trackingFound = true;
    rawPointer.x = (1 - maxX / (cols - 1)) * width;
    rawPointer.y = (maxY / (rows - 1)) * height;
  } else {
    trackingFound = false;
  }

  if (trackingFound) {
    pointer.x = lerp(pointer.x, rawPointer.x, TRACKING_LERP);
    pointer.y = lerp(pointer.y, rawPointer.y, TRACKING_LERP);
  }
}
 
// ============================================================
function recordRipple(x, y, energy) {
  for (let r of rippleSources) {
    if (dist(r.x, r.y, x, y) < 32) {
      r.energy = max(r.energy, energy);
      r.age = 0;
      return;
    }
  }
  rippleSources.push({ x, y, energy, age: 0 });
  if (rippleSources.length > MAX_RIPPLE_SOURCES) rippleSources.shift();
}
 
function updateRippleSources() {
  for (let r of rippleSources) {
    r.age++;
    r.energy *= 0.97;
  }
  rippleSources = rippleSources.filter(r => r.age < RIPPLE_MAX_AGE && r.energy > 50);
}
 
// ============================================================
function calculateWater() {
  for (let i = 1; i < cols - 1; i++) {
    for (let j = 1; j < rows - 1; j++) {
      let idx = i * rows + j;
      current[idx] = (
        (previous[(i-1) * rows + j] +
         previous[(i+1) * rows + j] +
         previous[i * rows + (j-1)] +
         previous[i * rows + (j+1)]) / 2 - current[idx]
      ) * damping;
    }
  }
  let temp = previous;
  previous = current;
  current = temp;
}
 
// ============================================================
function renderWater() {
  cam.loadPixels();
  waterGraphics.loadPixels();
  if (cam.pixels.length === 0) return;
 
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      let h = previous[i * rows + j];
      let offsetX = floor(h / 32);
      let offsetY = floor(h / 32);
      let stageX = constrain(i + offsetX, 0, cols - 1);
      let stageY = constrain(j + offsetY, 0, rows - 1);
 
      let camIdx = (stageY * cols + (cols - 1 - stageX)) * 4;
      let r = cam.pixels[camIdx];
      let g = cam.pixels[camIdx + 1];
      let b = cam.pixels[camIdx + 2];
      let gray = pow((r + g + b) / 3 / 255, 1.3) * 255;
 
      for (let xi = 0; xi < res; xi++) {
        for (let yi = 0; yi < res; yi++) {
          let sx = i * res + xi;
          let sy = j * res + yi;
          if (sx < width && sy < height) {
            let idx = (sy * width + sx) * 4;
            waterGraphics.pixels[idx]     = gray;
            waterGraphics.pixels[idx + 1] = gray;
            waterGraphics.pixels[idx + 2] = gray;
            waterGraphics.pixels[idx + 3] = 255;
          }
        }
      }
    }
  }
  waterGraphics.updatePixels();
}
 
// ============================================================
function drawBoat() {
  const sprite = [
    [0, 0, 3, 0, 0],
    [0, 2, 3, 0, 0],
    [0, 2, 3, 2, 0],
    [1, 1, 1, 1, 1],
    [0, 1, 1, 1, 0],
  ];
  const DOT = 5;
  push();
  noStroke();
  translate(boat.x - (5 * DOT) / 2, boat.y - (5 * DOT) / 2);
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 5; col++) {
      let val = sprite[row][col];
      if (val === 0) continue;
      if (val === 1) fill(255, 255, 255);
      else if (val === 2) fill(200, 200, 200);
      else if (val === 3) fill(160, 160, 160);
      rect(col * DOT, row * DOT, DOT, DOT);
    }
  }
  pop();
}
 
// ============================================================
function drawVignette(distToMonster, damageRadius) {
  let danger = constrain(map(distToMonster, damageRadius * 2, 0, 0, 1), 0, 1);
  let jitterX = danger > 0.1 ? random(-danger * 4, danger * 4) : 0;
  let jitterY = danger > 0.1 ? random(-danger * 4, danger * 4) : 0;
  let cx = width / 2 + jitterX;
  let cy = height / 2 + jitterY;
  let r = floor(lerp(0, 160, danger));

  let gradient = drawingContext.createRadialGradient(
    cx, cy, width * 0.1,
    cx, cy, width * 0.7
  );
  gradient.addColorStop(0, 'rgba(0,0,0,0)');
  gradient.addColorStop(1, `rgba(${r},0,0,${0.85 + danger * 0.1})`);
  drawingContext.fillStyle = gradient;
  drawingContext.fillRect(0, 0, width, height);
}
 
// ============================================================
const HEART_PIXEL = [
  [0,1,1,0,1,1,0],
  [1,1,1,1,1,1,1],
  [1,1,1,1,1,1,1],
  [1,1,1,1,1,1,1],
  [0,1,1,1,1,1,0],
  [0,0,1,1,1,0,0],
  [0,0,0,1,0,0,0],
];
const HEART_PIXEL_EMPTY = [
  [0,1,1,0,1,1,0],
  [1,2,2,1,2,2,1],
  [1,2,2,2,2,2,1],
  [1,2,2,2,2,2,1],
  [0,1,2,2,2,1,0],
  [0,0,1,2,1,0,0],
  [0,0,0,1,0,0,0],
];

function drawPixelHeart(ox, oy, ps, filled) {
  let grid = filled ? HEART_PIXEL : HEART_PIXEL_EMPTY;
  noStroke();
  for (let row = 0; row < 7; row++) {
    for (let col = 0; col < 7; col++) {
      let v = grid[row][col];
      if (v === 0) continue;
      if (v === 1) fill(filled ? color(220, 50, 50) : color(80, 40, 50));
      else         fill(color(40, 20, 28));
      rect(ox + col * ps, oy + row * ps, ps, ps);
    }
  }
}

function drawPixelHeartPartial(ox, oy, ps, ratio) {
  noStroke();
  drawPixelHeart(ox, oy, ps, false);
  drawingContext.save();
  drawingContext.beginPath();
  drawingContext.rect(ox, oy, 7 * ps * ratio, 7 * ps);
  drawingContext.clip();
  drawPixelHeart(ox, oy, ps, true);
  drawingContext.restore();
}

function drawUI(monsterState, energy, distToMonster, damageRadius) {
  push();
  noStroke();
  textFont('Press Start 2P');

  const PS = 5;
  const GAP = 40;
  const HX0 = 16;
  const HY0 = 14;

  for (let i = 0; i < MAX_HEALTH; i++) {
    let heartFill = constrain(health - i, 0, 1);
    let ox = HX0 + i * GAP;
    if (heartFill <= 0) {
      drawPixelHeart(ox, HY0, PS, false);
    } else if (heartFill >= 1) {
      drawPixelHeart(ox, HY0, PS, true);
    } else {
      drawPixelHeartPartial(ox, HY0, PS, heartFill);
    }
  }

  drawChargeBar(HX0 + MAX_HEALTH * GAP + 20, HY0);

  textSize(8);
  textAlign(RIGHT);
  if (monsterState === 'hunting') {
    fill(220, 80, 80, 220);
    text('IT HAS FOUND YOU', width - 20, 28);
  } else if (monsterState === 'alert') {
    fill(220, 160, 60, 200);
    text('IT SENSES DISTURBANCE', width - 20, 28);
  } else {
    fill(150, 200, 220, 120);
    text('still water...', width - 20, 28);
  }

  if (stealthMsgTimer > 0) {
    let alpha = stealthMsgTimer > 30 ? 255 : map(stealthMsgTimer, 0, 30, 0, 255);
    textAlign(CENTER);
    textSize(10);
    fill(stealthMessage === 'Lost Trail...'
      ? color(150, 220, 200, alpha)
      : color(240, 120, 60, alpha));
    text(stealthMessage, width / 2, height * 0.18);
  }

  if (distToMonster < damageRadius * 1.5) {
    let pulse = (sin(frameCount * 0.2) + 1) / 2;
    textAlign(CENTER, CENTER);
    textSize(28);
    fill(255, 60, 60, 180 + pulse * 75);
    text('TOO CLOSE', width / 2, height / 2);
  }

  if (stealthActive && lastKnownMonsterDist !== null && lastKnownMonsterDist < CHARGE_PULSE_NEAR_DIST) {
    let alpha = map(sin(frameCount * 0.08), -1, 1, 80, 200);
    textAlign(CENTER);
    textSize(8);
    fill(100, 200, 255, alpha);
    text('ABSORBING THE ABYSS', width / 2, height * 0.82);
  }

  // show compass in stealth mode
  if (stealthActive) {
    drawCompass(monster);
  }

  pop();
}

function drawChargeBar(x, y) {
  const SEG = 10;
  const SEG_W = 8;
  const SEG_H = 7 * 5;
  const GAP = 2;
  let filled = floor((chargeLevel / MAX_CHARGE) * SEG);
  let partial = (chargeLevel / MAX_CHARGE) * SEG - filled;

  noStroke();
  for (let i = 0; i < SEG; i++) {
    let sx = x + i * (SEG_W + GAP);
    if (i < filled) {
      let pulse = (sin(frameCount * 0.12 + i * 0.5) + 1) / 2;
      fill(lerpColor(color(60, 160, 220), color(180, 240, 255), pulse));
      rect(sx, y, SEG_W, SEG_H, 1);
    } else if (i === filled && partial > 0) {
      fill(30, 60, 80);
      rect(sx, y, SEG_W, SEG_H, 1);
      fill(60, 160, 220);
      rect(sx, y + SEG_H * (1 - partial), SEG_W, SEG_H * partial, 1);
    } else {
      fill(20, 35, 45);
      rect(sx, y, SEG_W, SEG_H, 1);
    }
  }

  textSize(6);
  textAlign(LEFT);
  fill(80, 140, 180, 160);
  text('ABYSS', x, y + SEG_H + 10);
}

// ============================================================
// compass — stealth mode only, points toward monster with noise jitter
// ============================================================
function drawCompass(monster) {
  const CX = width - 60;
  const CY = height - 60;
  const R = 28;

  // angle toward monster
  let angle = atan2(monster.pos.y - boat.y, monster.pos.x - boat.x);

  // noise jitter — stronger when monster is closer
  let jitter = map(noise(frameCount * 0.04), 0, 1, -0.18, 0.18);
  if (lastKnownMonsterDist !== null) {
    let proximity = constrain(map(lastKnownMonsterDist, 400, 0, 0, 1), 0, 1);
    jitter *= 1 + proximity * 3.5;
  }
  angle += jitter;

  push();

  // outer ring
  noFill();
  stroke(80, 130, 160, 160);
  strokeWeight(1);
  ellipse(CX, CY, R * 2, R * 2);

  // tick marks (8 directions)
  stroke(80, 130, 160, 100);
  strokeWeight(0.5);
  for (let i = 0; i < 8; i++) {
    let a = (TWO_PI / 8) * i;
    let tickLen = (i % 2 === 0) ? 5 : 3;
    line(
      CX + cos(a) * (R - tickLen),
      CY + sin(a) * (R - tickLen),
      CX + cos(a) * R,
      CY + sin(a) * R
    );
  }

  // needle geometry
  let tipX  = CX + cos(angle) * (R - 5);
  let tipY  = CY + sin(angle) * (R - 5);
  let tailX = CX + cos(angle + PI) * (R * 0.4);
  let tailY = CY + sin(angle + PI) * (R * 0.4);
  let perpX = cos(angle + HALF_PI) * 4;
  let perpY = sin(angle + HALF_PI) * 4;

  // tail (dark blue)
  fill(60, 100, 140, 180);
  noStroke();
  triangle(
    tailX + perpX, tailY + perpY,
    tailX - perpX, tailY - perpY,
    CX, CY
  );

  // tip (dark red, pulsing)
  let pulseAlpha = map(sin(frameCount * 0.12), -1, 1, 160, 240);
  fill(200, 50, 50, pulseAlpha);
  triangle(
    tipX, tipY,
    CX + perpX, CY + perpY,
    CX - perpX, CY - perpY
  );

  // center dot
  fill(200, 200, 220, 200);
  noStroke();
  ellipse(CX, CY, 5, 5);

  // label
  textFont('Press Start 2P');
  textSize(6);
  textAlign(CENTER);
  fill(80, 130, 160, 140);
  text('SENSE', CX, CY + R + 13);

  pop();
}
 
// ============================================================
function drawInstructions() {
  background(5, 5, 10);

  // camera background
  if (cam.pixels.length > 0) {
    tint(255, 50);
    image(cam, width, 0, -width, height);
    noTint();
  }

  // water ripple background
  let t = frameCount * 0.012;
  noStroke();
  for (let y = height * 0.0; y < height; y += 18) {
    let alpha = map(y, 0, height, 8, 30);
    fill(30, 60, 90, alpha);
    let waveOffset = sin(t + y * 0.04) * 8;
    rect(0, y + waveOffset, width, 10);
  }

  textFont('Press Start 2P');
  textAlign(CENTER);

  // narrative text
  let fadeA = constrain(map(frameCount, 0, 60), 0, 1);
  textSize(8);
  fill(100, 180, 220, 180 * fadeA);
  text('THE LIGHT DRAWS THE ATTENTION OF THE DEEP.', width / 2, height * 0.12);
  fill(120, 160, 180, 150 * fadeA);
  text('THE VOID OFFERS REFUGE TO THE VOICELESS.', width / 2, height * 0.18);

  // divider
  stroke(40, 80, 100, 80);
  strokeWeight(1);
  line(width * 0.2, height * 0.23, width * 0.8, height * 0.23);
  noStroke();

  // -- practice 1: move --
  let box1X = width * 0.15;
  let box1Y = height * 0.27;
  let boxW  = width * 0.32;
  let boxH  = height * 0.28;

  // update move timer
  let bprev = boat.copy();
  if (trackingFound) {
    boatVel.x += (pointer.x - boat.x) * BOAT_ACCEL;
    boatVel.y += (pointer.y - boat.y) * BOAT_ACCEL;
  }
  boatVel.x *= BOAT_DAMPING;
  boatVel.y *= BOAT_DAMPING;
  boat.x = constrain(boat.x + boatVel.x, 0, width);
  boat.y = constrain(boat.y + boatVel.y, 0, height);
  let moved = dist(boat.x, boat.y, bprev.x, bprev.y);

  if (moved > 2) {
    instrMoveTimer = min(instrMoveTimer + 1, 40);
    if (instrMoveTimer >= 40) instrMoveDone = true;
  } else {
    instrMoveTimer = max(instrMoveTimer - 1, 0);
  }

  // practice 1 border
  stroke(instrMoveDone ? color(60, 200, 120, 160) : color(60, 120, 160, 100));
  strokeWeight(1);
  noFill();
  rect(box1X, box1Y, boxW, boxH, 4);

  // practice 1 text
  noStroke();
  textSize(7);
  fill(150, 200, 220, 200);
  textAlign(CENTER);
  text('MOVE', box1X + boxW / 2, box1Y + 20);
  textSize(6);
  fill(100, 150, 180, 160);
  text('aim light at the boat', box1X + boxW / 2, box1Y + 38);

  // progress bar
  let moveProgress = instrMoveTimer / 40;
  fill(20, 40, 55);
  rect(box1X + 20, box1Y + boxH - 28, boxW - 40, 10, 2);
  fill(instrMoveDone ? color(60, 200, 120) : color(60, 160, 220));
  rect(box1X + 20, box1Y + boxH - 28, (boxW - 40) * moveProgress, 10, 2);

  // good feedback
  if (instrMoveDone) {
    textSize(9);
    fill(60, 220, 120, 220);
    text('GOOD', box1X + boxW / 2, box1Y + boxH / 2 + 10);
  }

  // -- practice 2: vanish --
  let box2X = width * 0.53;
  let box2Y = height * 0.27;

  // update hide timer
  if (!trackingFound) {
    instrHideTimer = min(instrHideTimer + 1, STEALTH_THRESHOLD);
    if (instrHideTimer >= STEALTH_THRESHOLD) instrHideDone = true;
  } else {
    instrHideTimer = max(instrHideTimer - 1, 0);
  }

  // practice 2 border
  stroke(instrHideDone ? color(60, 200, 120, 160) : color(60, 120, 160, 100));
  strokeWeight(1);
  noFill();
  rect(box2X, box2Y, boxW, boxH, 4);

  // practice 2 text
  noStroke();
  textSize(7);
  fill(150, 200, 220, 200);
  textAlign(CENTER);
  text('VANISH', box2X + boxW / 2, box2Y + 20);
  textSize(6);
  fill(100, 150, 180, 160);
  text('cover your light', box2X + boxW / 2, box2Y + 38);

  // progress bar
  let hideProgress = instrHideTimer / STEALTH_THRESHOLD;
  fill(20, 40, 55);
  rect(box2X + 20, box2Y + boxH - 28, boxW - 40, 10, 2);
  fill(instrHideDone ? color(60, 200, 120) : color(60, 160, 220));
  rect(box2X + 20, box2Y + boxH - 28, (boxW - 40) * hideProgress, 10, 2);

  // hidden feedback
  if (instrHideDone) {
    textSize(9);
    fill(60, 220, 120, 220);
    text('HIDDEN', box2X + boxW / 2, box2Y + boxH / 2 + 10);
  }

  drawBoat();

  // -- deep dive button --
  const DBTN_W = 200;
  const DBTN_H = 36;
  const DBTN_X = width / 2 - DBTN_W / 2;
  const DBTN_Y = height * 0.74;

  let onDBtn = trackingFound &&
    pointer.x > DBTN_X && pointer.x < DBTN_X + DBTN_W &&
    pointer.y > DBTN_Y && pointer.y < DBTN_Y + DBTN_H;

  if (onDBtn) {
    instrPageBtnTimer++;
  } else {
    instrPageBtnTimer = max(0, instrPageBtnTimer - 2);
  }

  if (instrPageBtnTimer >= BUTTON_HOLD_FRAMES) {
    gameState = 'playing';
    instrPageBtnTimer = 0;
    boat = createVector(width / 2, height / 2);
    boatVel = createVector(0, 0);
    return;
  }

  let dProgress = instrPageBtnTimer / BUTTON_HOLD_FRAMES;

  noStroke();
  fill(15, 30, 45);
  rect(DBTN_X, DBTN_Y, DBTN_W, DBTN_H, 3);

  if (dProgress > 0) {
    fill(60, 160, 220, 200);
    rect(DBTN_X, DBTN_Y, DBTN_W * dProgress, DBTN_H, 3);
  }

  let dBorderAlpha = onDBtn
    ? map(sin(frameCount * 0.25), -1, 1, 160, 255)
    : 100;
  stroke(60, 140, 200, dBorderAlpha);
  strokeWeight(1.5);
  noFill();
  rect(DBTN_X, DBTN_Y, DBTN_W, DBTN_H, 3);

  noStroke();
  textAlign(CENTER, CENTER);
  textSize(9);
  fill(dProgress > 0.5 ? color(5, 5, 10) : color(180, 220, 255));
  text('[ DEEP DIVE ]', width / 2, DBTN_Y + DBTN_H / 2);

  // light pointer indicator
  if (trackingFound) {
    noFill();
    stroke(255, 255, 100, 200);
    strokeWeight(1.5);
    ellipse(pointer.x, pointer.y, 20, 20);
    noStroke();
    fill(255, 255, 100, 160);
    ellipse(pointer.x, pointer.y, 6, 6);
  }

  // vignette
  let grad = drawingContext.createRadialGradient(
    width / 2, height / 2, width * 0.2,
    width / 2, height / 2, width * 0.75
  );
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.65)');
  drawingContext.fillStyle = grad;
  drawingContext.fillRect(0, 0, width, height);
}

// ============================================================
function drawTitle() {
  background(5, 5, 10);

  // camera background (semi-transparent, helps player aim)
  if (cam.pixels.length > 0) {
    tint(255, 60);
    image(cam, width, 0, -width, height);
    noTint();
  }

  // water ripple background
  let t = frameCount * 0.012;
  noStroke();
  for (let y = height * 0.55; y < height; y += 18) {
    let alpha = map(y, height * 0.55, height, 20, 60);
    fill(30, 60, 90, alpha);
    let waveOffset = sin(t + y * 0.04) * 8;
    rect(0, y + waveOffset, width, 10);
  }

  textFont('Press Start 2P');

  // subtitle
  textAlign(CENTER);
  textSize(9);
  fill(80, 130, 160, 180);
  text('A GAME OF LIGHT AND SHADOW', width / 2, height * 0.28);

  // main title
  let titlePulse = (sin(frameCount * 0.03) + 1) / 2;
  textSize(36);
  fill(lerpColor(color(180, 220, 255), color(100, 180, 240), titlePulse));
  text('BENEATH', width / 2, height * 0.38);
  text('THE RIPPLES', width / 2, height * 0.46);

  // boat bobbing animation
  titleBoatTimer += 0.04;
  titleBoatY = sin(titleBoatTimer) * 6;
  let bx = width / 2;
  let by = height * 0.595 + titleBoatY;

  // boat wake ripples
  noStroke();
  for (let i = 0; i < 3; i++) {
    let ww = 30 + i * 18;
    let wy = by + 14 + i * 5;
    let wa = map(i, 0, 2, 80, 20);
    let wShift = sin(frameCount * 0.08 + i * 1.2) * 3;
    fill(40, 80, 120, wa);
    ellipse(bx + wShift, wy, ww, 6);
  }

  // draw boat sprite
  const sprite = [
    [0, 0, 3, 0, 0],
    [0, 2, 3, 0, 0],
    [0, 2, 3, 2, 0],
    [1, 1, 1, 1, 1],
    [0, 1, 1, 1, 0],
  ];
  const DOT = 5;
  push();
  noStroke();
  translate(bx - (5 * DOT) / 2, by - (5 * DOT) / 2);
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 5; col++) {
      let val = sprite[row][col];
      if (val === 0) continue;
      if (val === 1) fill(255, 255, 255);
      else if (val === 2) fill(200, 200, 200);
      else if (val === 3) fill(160, 160, 160);
      rect(col * DOT, row * DOT, DOT, DOT);
    }
  }
  pop();

  // start button
  const BTN_W = 220;
  const BTN_H = 36;
  const BTN_X = width / 2 - BTN_W / 2;
  const BTN_Y = height * 0.72;

  // detect if light is on button
  let onButton = trackingFound &&
    pointer.x > BTN_X && pointer.x < BTN_X + BTN_W &&
    pointer.y > BTN_Y && pointer.y < BTN_Y + BTN_H;

  if (onButton) {
    buttonHoverTimer++;
  } else {
    buttonHoverTimer = max(0, buttonHoverTimer - 2);
  }

  if (buttonHoverTimer >= BUTTON_HOLD_FRAMES) {
    gameState = 'playing';
    buttonHoverTimer = 0;
    return;
  }

  let progress = buttonHoverTimer / BUTTON_HOLD_FRAMES;

  // button background
  noStroke();
  fill(15, 30, 45);
  rect(BTN_X, BTN_Y, BTN_W, BTN_H, 3);

  // progress fill
  if (progress > 0) {
    fill(60, 160, 220, 200);
    rect(BTN_X, BTN_Y, BTN_W * progress, BTN_H, 3);
  }

  // button border pulse
  let borderAlpha = onButton
    ? map(sin(frameCount * 0.25), -1, 1, 160, 255)
    : 100;
  stroke(60, 140, 200, borderAlpha);
  strokeWeight(1.5);
  noFill();
  rect(BTN_X, BTN_Y, BTN_W, BTN_H, 3);

  // button text
  noStroke();
  textAlign(CENTER, CENTER);
  textSize(9);
  fill(progress > 0.5 ? color(5, 5, 10) : color(180, 220, 255));
  text('[ AIM LIGHT TO START ]', width / 2, BTN_Y + BTN_H / 2);

  // how to play button
  const BTN2_W = 160;
  const BTN2_H = 28;
  const BTN2_X = width / 2 - BTN2_W / 2;
  const BTN2_Y = height * 0.82;

  let onBtn2 = trackingFound &&
    pointer.x > BTN2_X && pointer.x < BTN2_X + BTN2_W &&
    pointer.y > BTN2_Y && pointer.y < BTN2_Y + BTN2_H;

  if (onBtn2) {
    instrBtnTimer++;
  } else {
    instrBtnTimer = max(0, instrBtnTimer - 2);
  }

  if (instrBtnTimer >= BUTTON_HOLD_FRAMES) {
    gameState = 'instructions';
    instrBtnTimer = 0;
    instrMoveDone = false;
    instrHideDone = false;
    instrMoveTimer = 0;
    instrHideTimer = 0;
    instrPageBtnTimer = 0;
    buttonHoverTimer = 0;
    return;
  }

  let progress2 = instrBtnTimer / BUTTON_HOLD_FRAMES;

  noStroke();
  fill(15, 30, 45);
  rect(BTN2_X, BTN2_Y, BTN2_W, BTN2_H, 3);

  if (progress2 > 0) {
    fill(60, 120, 160, 180);
    rect(BTN2_X, BTN2_Y, BTN2_W * progress2, BTN2_H, 3);
  }

  let border2Alpha = onBtn2
    ? map(sin(frameCount * 0.25), -1, 1, 140, 220)
    : 70;
  stroke(60, 120, 160, border2Alpha);
  strokeWeight(1);
  noFill();
  rect(BTN2_X, BTN2_Y, BTN2_W, BTN2_H, 3);

  noStroke();
  textAlign(CENTER, CENTER);
  textSize(7);
  fill(progress2 > 0.5 ? color(5, 5, 10) : color(120, 180, 220));
  text('[ HOW TO PLAY ]', width / 2, BTN2_Y + BTN2_H / 2);

  // hint text
  let hintAlpha = map(sin(frameCount * 0.05), -1, 1, 80, 180);
  textSize(7);
  fill(80, 120, 160, hintAlpha);
  textAlign(CENTER);
  text('hold light on button for 1.5s', width / 2, BTN2_Y + BTN2_H + 22);

  // light pointer indicator
  if (trackingFound) {
    noFill();
    stroke(255, 255, 100, 200);
    strokeWeight(1.5);
    ellipse(pointer.x, pointer.y, 20, 20);
    noStroke();
    fill(255, 255, 100, 160);
    ellipse(pointer.x, pointer.y, 6, 6);
  }

  // vignette
  let grad = drawingContext.createRadialGradient(
    width / 2, height / 2, width * 0.2,
    width / 2, height / 2, width * 0.75
  );
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.7)');
  drawingContext.fillStyle = grad;
  drawingContext.fillRect(0, 0, width, height);
}

// ============================================================
function drawGameOver() {
  background(0);
  textFont('Press Start 2P');
  let flicker = sin(frameCount * 0.1) * 20;
  fill(180 + flicker, 0, 0);
  textAlign(CENTER, CENTER);
  textSize(40);
  text('DEVOURED', width / 2, height / 2 - 60);
  textSize(10);
  fill(160, 120, 120);
  text('The abyss has claimed your soul.', width / 2, height / 2 + 10);
  textSize(9);
  fill(100, 80, 80);
  text('press R to return', width / 2, height / 2 + 60);
}

function drawVictory() {
  background(0, 5, 15);
  textFont('Press Start 2P');

  let pulse = (sin(frameCount * 0.04) + 1) / 2;
  drawingContext.save();
  let grad = drawingContext.createRadialGradient(
    width / 2, height / 2, 20,
    width / 2, height / 2, width * 0.5
  );
  grad.addColorStop(0, `rgba(30,80,160,${0.3 + pulse * 0.2})`);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  drawingContext.fillStyle = grad;
  drawingContext.fillRect(0, 0, width, height);
  drawingContext.restore();

  let titleAlpha = map(sin(frameCount * 0.06), -1, 1, 180, 255);
  fill(100, 200, 255, titleAlpha);
  textAlign(CENTER, CENTER);
  textSize(30);
  text('ASCENDED', width / 2, height / 2 - 70);

  textSize(8);
  fill(150, 210, 240, 200);
  text('You have drunk deep of the abyss.', width / 2, height / 2);
  text('The darkness bows.', width / 2, height / 2 + 28);

  textSize(7);
  fill(80, 120, 160, 160);
  text('press R to descend again', width / 2, height / 2 + 80);
}
 
// ============================================================
function keyPressed() {
  if ((key === 'r' || key === 'R') && (gameState === 'gameover' || gameState === 'victory')) {
    health = MAX_HEALTH;
    prevHeartCount = 3;
    damageFlash = 0;
    gameState = 'playing';
    stillTimer = 0;
    stealthActive = false;
    stealthMsgTimer = 0;
    chargeLevel = 0;
    lastKnownMonsterDist = null;
    buttonHoverTimer = 0;
    instrBtnTimer = 0;
    instrPageBtnTimer = 0;
    boat = createVector(width / 2, height / 2);
    boatVel = createVector(0, 0);
    monster.pos = createVector(random(width), random(height));
    monster.state = 'wandering';
    monster.resetSize();
    rippleSources = [];
    current.fill(0);
    previous.fill(0);
  }
}
 
function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  waterGraphics.resizeCanvas(windowWidth, windowHeight);
}
 
// ============================================================
class FluidShadowMonster {
  constructor(x, y, baseSize) {
    this.pos = createVector(x, y);
    this.baseSize = baseSize;
    this.sizeScale = 1.0;
    this.noiseOffset = random(1000);
    this.agitation = 0;

    this.state = 'wandering';
    this.stateCooldown = 0;

    this.target = createVector(random(width), random(height));
    this.wanderTimer = 0;

    this.speeds = {
      wandering: 0.005,
      alert:     0.02,
      hunting:   0.04
    };

    this.currentSpreadMult = 1.0;
    this.currentSizeMult   = 1.0;

    this.stealthDriftOffset = createVector(0, 0);
    this.stealthDriftTimer  = 0;

    this.offscreen = createGraphics(width, height);
    this.offscreen.pixelDensity(1);
    this.offscreen.noStroke();

    this.layers = [];
    for (let i = 0; i < 4; i++) {
      this.layers.push({
        offset: random(1000),
        speed: random(0.01, 0.02),
        particles: Array.from({length: 4}, () => ({ seed: random(1000) }))
      });
    }
  }

  getDamageRadius() {
    return 90 * this.sizeScale;
  }

  growPermanently() {
    this.sizeScale += 0.4;
  }

  resetSize() {
    this.sizeScale = 1.0;
    this.currentSpreadMult = 1.0;
    this.currentSizeMult   = 1.0;
  }

  findBestRipple(rippleSources) {
    if (rippleSources.length === 0) return null;
    let best = null;
    let bestScore = -Infinity;
    for (let r of rippleSources) {
      let d = dist(this.pos.x, this.pos.y, r.x, r.y);
      let score = r.energy - d * 0.5;
      if (score > bestScore) {
        bestScore = score;
        best = r;
      }
    }
    return best;
  }

  update(boat, rippleSources, totalEnergy, stealthActive) {
    const ENERGY_WANDERING_THRESHOLD = 500;
    const ENERGY_ALERT_THRESHOLD     = 2000;
    const HUNTING_DIST               = 200;
    const STATE_COOLDOWN_FRAMES      = 30;

    if (this.stateCooldown > 0) this.stateCooldown--;

    let distToBoat = dist(this.pos.x, this.pos.y, boat.x, boat.y);
    let bestRipple = this.findBestRipple(rippleSources);

    let newState = this.state;
    if (distToBoat < HUNTING_DIST && totalEnergy > ENERGY_ALERT_THRESHOLD) {
      newState = 'hunting';
    } else if (bestRipple !== null && totalEnergy > ENERGY_WANDERING_THRESHOLD) {
      newState = 'alert';
    } else {
      newState = 'wandering';
    }

    if (newState !== this.state) {
      let isUpgrade = (
        (this.state === 'wandering' && newState !== 'wandering') ||
        (this.state === 'alert'     && newState === 'hunting')
      );
      if (isUpgrade || this.stateCooldown === 0) {
        this.state = newState;
        this.stateCooldown = STATE_COOLDOWN_FRAMES;
      }
    }

    let speed = this.speeds[this.state];

    if (this.state === 'hunting') {
      this.pos.x = lerp(this.pos.x, boat.x, speed);
      this.pos.y = lerp(this.pos.y, boat.y, speed);
      this.agitation = 0.45;
    } else if (this.state === 'alert') {
      if (bestRipple) {
        this.pos.x = lerp(this.pos.x, bestRipple.x, speed);
        this.pos.y = lerp(this.pos.y, bestRipple.y, speed);
      }
      this.agitation = 0.25;
    } else {
      this.wanderTimer--;
      if (this.wanderTimer <= 0) {
        this.target = createVector(random(width), random(height));
        this.wanderTimer = floor(random(120, 300));
      }

      if (stealthActive) {
        // drift toward last known boat position with random offset to simulate imprecise sensing
        this.stealthDriftTimer--;
        if (this.stealthDriftTimer <= 0) {
          let angle = random(TWO_PI);
          let radius = random(40, 120);
          this.stealthDriftOffset = createVector(
            cos(angle) * radius,
            sin(angle) * radius
          );
          this.stealthDriftTimer = 90;
        }

        let huntTarget = createVector(
          boat.x + this.stealthDriftOffset.x,
          boat.y + this.stealthDriftOffset.y
        );
        huntTarget.x = constrain(huntTarget.x, 0, width);
        huntTarget.y = constrain(huntTarget.y, 0, height);

        let stealthHuntSpeed = speed * 1.8;
        this.pos.x = lerp(this.pos.x, huntTarget.x, stealthHuntSpeed);
        this.pos.y = lerp(this.pos.y, huntTarget.y, stealthHuntSpeed);
      } else {
        this.pos.x = lerp(this.pos.x, this.target.x, speed);
        this.pos.y = lerp(this.pos.y, this.target.y, speed);
      }

      this.agitation = 0.08;
    }

    this.noiseOffset += this.agitation * 0.2;

    let targetSpreadMult = this.state === 'hunting' ? 2.5
                         : this.state === 'alert'   ? 1.5
                         : 1.0;
    let targetSizeMult   = this.state === 'hunting' ? 2.8
                         : this.state === 'alert'   ? 1.4
                         : 1.0;

    this.currentSpreadMult = lerp(this.currentSpreadMult, targetSpreadMult, 0.03);
    this.currentSizeMult   = lerp(this.currentSizeMult,   targetSizeMult,   0.03);
  }

  display() {
    let effectiveBase = this.baseSize * this.sizeScale;

    this.offscreen.clear();

    for (let i = 0; i < this.layers.length; i++) {
      let layer = this.layers[i];
      layer.offset += layer.speed + (this.agitation * 0.1);
      this.offscreen.fill(0, 0, 0, 64);

      for (let j = 0; j < layer.particles.length; j++) {
        let p = layer.particles[j];
        let spread = effectiveBase * 2.5 * this.currentSpreadMult;
        let x = this.pos.x + map(noise(p.seed + layer.offset), 0, 1, -spread, spread);
        let y = this.pos.y + map(noise(p.seed + layer.offset + 100), 0, 1, -spread, spread);
        let dynamicSize = effectiveBase * this.currentSizeMult
                        * map(noise(p.seed + layer.offset * 0.5), 0, 1, 0.5, 4.0);
        this.offscreen.ellipse(x, y, dynamicSize, dynamicSize);
      }
    }

    push();
    drawingContext.filter = 'blur(32px)';
    image(this.offscreen, 0, 0);
    drawingContext.filter = 'none';
    pop();
  }
}
