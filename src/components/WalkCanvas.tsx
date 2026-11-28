import { useEffect, useRef } from 'react';
import {
  GenderRole,
  HandHoldState,
  PACE_SPEED_MULTIPLIER,
  PaceLevel,
  stepRelativeLead,
  TimeOfDay,
  WalkerState,
} from '../shared/walkLogic';

export interface WalkSceneProps {
  mode: 'lobby' | 'waiting' | 'walking' | 'partner_left';
  timeOfDay: TimeOfDay;
  selfId: string | null;
  selfNickname: string;
  selfGender: GenderRole;
  selfPace: PaceLevel;
  walkers: [WalkerState, WalkerState] | null;
  handHold: HandHoldState;
  matchedAt: number;
  partnerLeftAt: number | null;
  lastPartnerSnapshot: WalkerState | null;
}

interface SkyPalette {
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  horizonGlow: string;
  hillFar: string;
  hillNear: string;
  groundLeft: string;
  groundRight: string;
  roadTop: string;
  roadBottom: string;
  curb: string;
  centerDash: string;
  lampPole: string;
  lampBulb: string;
  lampHaloInner: string;
  lampHaloOuter: string;
  lampPool: string;
  treeColor: string;
  starAlpha: number;
  showSun: boolean;
  sunColor: string;
  showMoon: boolean;
}

const PALETTES: Record<TimeOfDay, SkyPalette> = {
  day: {
    skyTop: '#60A5FA',
    skyMid: '#93C5FD',
    skyBottom: '#E0F2FE',
    horizonGlow: 'rgba(255, 251, 235, 0.35)',
    hillFar: '#94B49F',
    hillNear: '#7A9E87',
    groundLeft: '#89AC76',
    groundRight: '#7FA36C',
    roadTop: '#CBD5E1',
    roadBottom: '#94A3B8',
    curb: '#E2E8F0',
    centerDash: 'rgba(255, 255, 255, 0.65)',
    lampPole: '#475569',
    lampBulb: '#CBD5E1',
    lampHaloInner: 'rgba(255, 255, 255, 0)',
    lampHaloOuter: 'rgba(255, 255, 255, 0)',
    lampPool: 'rgba(255, 255, 255, 0)',
    treeColor: '#5B8253',
    starAlpha: 0,
    showSun: true,
    sunColor: '#FEF3C7',
    showMoon: false,
  },
  sunset: {
    skyTop: '#2B2248',
    skyMid: '#9D4E6D',
    skyBottom: '#F59E6C',
    horizonGlow: 'rgba(253, 186, 116, 0.32)',
    hillFar: '#4A3352',
    hillNear: '#392642',
    groundLeft: '#3E2F42',
    groundRight: '#36283B',
    roadTop: '#4E4156',
    roadBottom: '#2F2638',
    curb: '#76617A',
    centerDash: 'rgba(253, 224, 178, 0.42)',
    lampPole: '#261D2E',
    lampBulb: '#FDE68A',
    lampHaloInner: 'rgba(254, 240, 138, 0.42)',
    lampHaloOuter: 'rgba(251, 191, 36, 0.14)',
    lampPool: 'rgba(251, 191, 36, 0.14)',
    treeColor: '#2A1F33',
    starAlpha: 0.28,
    showSun: true,
    sunColor: '#FDBA74',
    showMoon: false,
  },
  night: {
    skyTop: '#070B1A',
    skyMid: '#111A38',
    skyBottom: '#243158',
    horizonGlow: 'rgba(71, 96, 155, 0.18)',
    hillFar: '#121930',
    hillNear: '#0D1326',
    groundLeft: '#11182C',
    groundRight: '#0E1426',
    roadTop: '#242D45',
    roadBottom: '#161C2E',
    curb: '#3A4666',
    centerDash: 'rgba(203, 213, 225, 0.28)',
    lampPole: '#1E293B',
    lampBulb: '#FDE68A',
    lampHaloInner: 'rgba(254, 240, 138, 0.48)',
    lampHaloOuter: 'rgba(253, 224, 71, 0.16)',
    lampPool: 'rgba(253, 224, 71, 0.16)',
    treeColor: '#0A1020',
    starAlpha: 0.9,
    showSun: false,
    sunColor: '#FEF9C3',
    showMoon: true,
  },
};

const STARS = Array.from({ length: 42 }, (_, idx) => {
  const s1 = Math.sin(idx * 12.9898) * 43758.5453;
  const s2 = Math.sin(idx * 78.233) * 19341.123;
  return {
    nx: s1 - Math.floor(s1),
    ny: (s2 - Math.floor(s2)) * 0.41,
    r: 0.9 + (idx % 3) * 0.65,
    twinkleOffset: idx * 0.9,
  };
});

interface DrawWalkerOptions {
  x: number;
  footY: number;
  scale: number;
  gender: GenderRole;
  accessoryColor: string;
  walkPhase: number;
  isMoving: boolean;
  isNight: boolean;
  opacity: number;
  reachDir: -1 | 0 | 1;
  isHolding: boolean;
  rejectAnim: number;
  glanceDir: -1 | 0 | 1;
  label?: string;
  isSelf?: boolean;
}

function drawStickWalker(ctx: CanvasRenderingContext2D, opts: DrawWalkerOptions) {
  const {
    x,
    footY,
    scale,
    gender,
    accessoryColor,
    walkPhase,
    isMoving,
    isNight,
    opacity,
    reachDir,
    isHolding,
    rejectAnim,
    glanceDir,
    label,
    isSelf,
  } = opts;

  if (opacity <= 0.01) return;

  ctx.save();
  ctx.globalAlpha = opacity;

  const stride = isMoving ? Math.sin(walkPhase) : 0;
  const bob = isMoving ? Math.abs(Math.sin(walkPhase)) * 3.5 * scale : 0;
  const leanX = rejectAnim > 0 ? Math.sin(rejectAnim * Math.PI) * -reachDir * 14 * scale : 0;

  ctx.translate(x + leanX, footY - bob);
  ctx.scale(scale, scale);

  // Ground shadow
  ctx.fillStyle = isNight ? 'rgba(4, 6, 15, 0.5)' : 'rgba(15, 23, 42, 0.22)';
  ctx.beginPath();
  ctx.ellipse(0, bob + 3, 18, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();

  const strokeColor = isNight ? '#F8FAFC' : '#1E293B';
  const fillHead = isNight ? '#F8FAFC' : '#FFFFFF';
  const outlineDark = '#0F172A';

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const hipY = -36;
  const shoulderY = -74;
  const headY = -94;
  const headR = 14.5;

  const leftLift = isMoving ? Math.max(0, Math.sin(walkPhase)) * 9 : 0;
  const rightLift = isMoving ? Math.max(0, -Math.sin(walkPhase)) * 9 : 0;
  const leftSwing = stride * 5;
  const rightSwing = -stride * 5;

  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 4.2;

  // Left leg
  ctx.beginPath();
  ctx.moveTo(-4, hipY);
  ctx.quadraticCurveTo(-7 + leftSwing * 0.4, hipY + 18, -8 + leftSwing * 0.5, -leftLift);
  ctx.stroke();

  // Right leg
  ctx.beginPath();
  ctx.moveTo(4, hipY);
  ctx.quadraticCurveTo(7 + rightSwing * 0.4, hipY + 18, 8 + rightSwing * 0.5, -rightLift);
  ctx.stroke();

  // Torso
  if (gender === 'woman') {
    ctx.beginPath();
    ctx.moveTo(0, shoulderY);
    ctx.lineTo(0, hipY - 8);
    ctx.stroke();

    ctx.fillStyle = isNight ? 'rgba(248, 250, 252, 0.16)' : 'rgba(30, 41, 59, 0.1)';
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-6, hipY - 12);
    ctx.lineTo(6, hipY - 12);
    ctx.lineTo(13, hipY + 4);
    ctx.lineTo(-13, hipY + 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(0, shoulderY);
    ctx.lineTo(0, hipY);
    ctx.stroke();
  }

  // Arms
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 3.8;
  const armSwing = stride * 6;

  ctx.beginPath();
  ctx.moveTo(-2, shoulderY + 4);
  if (reachDir === -1 && (isHolding || rejectAnim === 0)) {
    const extX = isHolding ? -30 : -24;
    const extY = shoulderY + 26;
    ctx.quadraticCurveTo(-14, shoulderY + 18, extX, extY);
  } else {
    ctx.quadraticCurveTo(-14, shoulderY + 18, -12, hipY + 2 - armSwing * 0.5);
  }
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(2, shoulderY + 4);
  if (reachDir === 1 && (isHolding || rejectAnim === 0)) {
    const extX = isHolding ? 30 : 24;
    const extY = shoulderY + 26;
    ctx.quadraticCurveTo(14, shoulderY + 18, extX, extY);
  } else {
    ctx.quadraticCurveTo(14, shoulderY + 18, 12, hipY + 2 + armSwing * 0.5);
  }
  ctx.stroke();

  // Zolaman fluttering necktie/scarf
  if (gender === 'man') {
    const flutter = Math.sin(walkPhase * 1.1 + 0.5) * (isMoving ? 4 : 1.2);
    ctx.fillStyle = accessoryColor;
    ctx.strokeStyle = isNight ? '#0F172A' : '#1E293B';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(1, shoulderY + 1);
    ctx.lineTo(11 + flutter * 0.5, shoulderY + 10);
    ctx.lineTo(14 + flutter, shoulderY + 24);
    ctx.lineTo(7 + flutter * 0.6, shoulderY + 27);
    ctx.lineTo(3, shoulderY + 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Head
  const headShiftX = glanceDir * 2.2;
  ctx.fillStyle = fillHead;
  ctx.strokeStyle = isNight ? '#CBD5E1' : outlineDark;
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.arc(headShiftX, headY, headR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (gender === 'woman') {
    const sway = Math.sin(walkPhase) * (isMoving ? 3 : 0.8);
    ctx.fillStyle = isNight ? '#64748B' : '#334155';
    ctx.beginPath();
    ctx.moveTo(headShiftX - 4, headY + 3);
    ctx.quadraticCurveTo(headShiftX + sway * 0.5, headY + 18, headShiftX + 2 + sway, headY + 25);
    ctx.quadraticCurveTo(headShiftX + 7 + sway * 0.6, headY + 16, headShiftX + 4, headY + 3);
    ctx.closePath();
    ctx.fill();

    // Distinct colored hairclip / ribbon bow on rear-upper side of head
    ctx.fillStyle = accessoryColor;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(headShiftX + 8, headY - 5, 5.2, 3.2, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(headShiftX + 2, headY - 7, 4.5, 2.8, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(headShiftX - 4, headY - headR + 1);
    ctx.lineTo(headShiftX - 1, headY - headR - 4);
    ctx.lineTo(headShiftX + 3, headY - headR + 1);
    ctx.stroke();
  }

  if (rejectAnim > 0.05) {
    ctx.save();
    ctx.globalAlpha = Math.sin(rejectAnim * Math.PI);
    ctx.font = '700 16px "IBM Plex Sans KR", sans-serif';
    ctx.fillStyle = '#FB7185';
    ctx.textAlign = 'center';
    ctx.fillText('앗..!', headShiftX + 18, headY - 22 - rejectAnim * 10);
    ctx.restore();
  }

  if (label) {
    ctx.font = '500 11.5px "IBM Plex Sans KR", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = isNight ? 'rgba(226, 232, 240, 0.88)' : 'rgba(15, 23, 42, 0.8)';
    const tag = isSelf ? `${label} (나)` : label;
    ctx.fillText(tag, 0, 22);
  }

  ctx.restore();
}

export function WalkCanvas(props: WalkSceneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<WalkSceneProps>(props);
  sceneRef.current = props;

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = container.clientWidth || 1280;
    let height = container.clientHeight || 800;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      width = Math.max(300, rect.width);
      height = Math.max(300, rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(container);

    // Pre-render smooth radial glow sprites once (zero per-frame gradient allocation)
    const makeGlowSprite = (innerRgba: string, midRgba: string, outerRgba: string) => {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const g = c.getContext('2d');
      if (g) {
        const grad = g.createRadialGradient(64, 64, 2, 64, 64, 64);
        grad.addColorStop(0, innerRgba);
        grad.addColorStop(0.38, midRgba);
        grad.addColorStop(1, outerRgba);
        g.fillStyle = grad;
        g.fillRect(0, 0, 128, 128);
      }
      return c;
    };

    const lampGlowNight = makeGlowSprite(
      'rgba(254, 249, 195, 0.92)',
      'rgba(253, 224, 71, 0.28)',
      'rgba(253, 224, 71, 0)'
    );
    const lampGlowSunset = makeGlowSprite(
      'rgba(254, 240, 138, 0.78)',
      'rgba(251, 191, 36, 0.22)',
      'rgba(251, 191, 36, 0)'
    );
    const handGlowSprite = makeGlowSprite(
      'rgba(254, 240, 138, 0.75)',
      'rgba(251, 191, 36, 0.28)',
      'rgba(251, 191, 36, 0)'
    );

    let rafId = 0;
    let lastTime = performance.now();
    let roadProgress = 0;
    let leftWalkPhase = 0;
    let rightWalkPhase = 0;
    let soloWalkPhase = 0;
    let relativeLead = 0;
    let rejectAnimTimer = 0;
    let lastRejectedAt = 0;

    const frame = (nowMs: number) => {
      const rawDt = (nowMs - lastTime) / 1000;
      lastTime = nowMs;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

      const s = sceneRef.current;
      const palette = PALETTES[s.timeOfDay];
      const isNight = s.timeOfDay === 'night';
      const isMobile = width < 640;

      let leftPace: PaceLevel = s.selfPace;
      let rightPace: PaceLevel = s.selfPace;

      if (s.mode === 'walking' && s.walkers) {
        const leftW = s.walkers[0].side === 'left' ? s.walkers[0] : s.walkers[1];
        const rightW = s.walkers[0].side === 'right' ? s.walkers[0] : s.walkers[1];
        leftPace = leftW.pace;
        rightPace = rightW.pace;
      } else if (s.mode === 'partner_left') {
        leftPace = 0;
        rightPace = 0;
      }

      const avgSpeed =
        s.mode === 'walking'
          ? (PACE_SPEED_MULTIPLIER[leftPace] + PACE_SPEED_MULTIPLIER[rightPace]) * 0.5
          : s.mode === 'partner_left'
            ? 0.15
            : s.mode === 'lobby'
              ? 0.55
              : PACE_SPEED_MULTIPLIER[s.selfPace];

      roadProgress = (roadProgress + avgSpeed * 0.48 * dt) % 1;
      soloWalkPhase += PACE_SPEED_MULTIPLIER[s.selfPace] * 6.5 * dt;
      leftWalkPhase += PACE_SPEED_MULTIPLIER[leftPace] * 6.5 * dt;
      rightWalkPhase += PACE_SPEED_MULTIPLIER[rightPace] * 6.5 * dt;

      if (s.mode === 'walking') {
        relativeLead = stepRelativeLead(
          relativeLead,
          leftPace,
          rightPace,
          s.handHold.status === 'holding',
          dt
        );
      } else {
        relativeLead = 0;
      }

      if (s.handHold.status === 'rejected' && s.handHold.lastUpdatedAt !== lastRejectedAt) {
        lastRejectedAt = s.handHold.lastUpdatedAt;
        rejectAnimTimer = 1.25;
      }
      if (rejectAnimTimer > 0) {
        rejectAnimTimer = Math.max(0, rejectAnimTimer - dt);
      }

      // --- 1. SKY (Simple 3-band sky gradient) ---
      const horizonY = height * 0.43;
      const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
      skyGrad.addColorStop(0, palette.skyTop);
      skyGrad.addColorStop(0.55, palette.skyMid);
      skyGrad.addColorStop(1, palette.skyBottom);
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, width, horizonY + 4);

      if (palette.starAlpha > 0) {
        for (const star of STARS) {
          const twinkle = 0.55 + 0.45 * Math.sin(nowMs * 0.0022 + star.twinkleOffset);
          ctx.fillStyle = `rgba(255, 250, 230, ${palette.starAlpha * twinkle})`;
          ctx.beginPath();
          ctx.arc(star.nx * width, star.ny * height, star.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      const vpX = width * 0.5;
      if (palette.showMoon) {
        const mx = width * 0.74;
        const my = height * 0.16;
        ctx.fillStyle = '#FEF9C3';
        ctx.beginPath();
        ctx.arc(mx, my, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = palette.skyTop;
        ctx.beginPath();
        ctx.arc(mx + 7, my - 4, 15, 0, Math.PI * 2);
        ctx.fill();
      } else if (palette.showSun) {
        const sunY = s.timeOfDay === 'sunset' ? horizonY - 18 : height * 0.17;
        const sunX = s.timeOfDay === 'sunset' ? vpX + width * 0.06 : width * 0.76;
        ctx.fillStyle = palette.horizonGlow;
        ctx.beginPath();
        ctx.arc(sunX, sunY, 54, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = palette.sunColor;
        ctx.beginPath();
        ctx.arc(sunX, sunY, 22, 0, Math.PI * 2);
        ctx.fill();
      }

      // Horizon atmospheric band (zero-allocation layered ellipses)
      ctx.fillStyle = palette.horizonGlow;
      ctx.beginPath();
      ctx.ellipse(vpX, horizonY, width * 0.38, 46, 0, 0, Math.PI * 2);
      ctx.fill();

      // Distant hills
      ctx.fillStyle = palette.hillFar;
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      ctx.quadraticCurveTo(width * 0.22, horizonY - 34, width * 0.48, horizonY - 6);
      ctx.quadraticCurveTo(width * 0.76, horizonY - 38, width, horizonY - 12);
      ctx.lineTo(width, horizonY + 8);
      ctx.lineTo(0, horizonY + 8);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = palette.hillNear;
      ctx.beginPath();
      ctx.moveTo(0, horizonY + 4);
      ctx.quadraticCurveTo(width * 0.16, horizonY - 18, width * 0.42, horizonY);
      ctx.quadraticCurveTo(width * 0.8, horizonY - 22, width, horizonY);
      ctx.lineTo(width, horizonY + 8);
      ctx.lineTo(0, horizonY + 8);
      ctx.closePath();
      ctx.fill();

      // --- 2. GROUND & 2.5D PERSPECTIVE ROAD ---
      const roadHalfBottom = isMobile ? width * 0.44 : Math.min(width * 0.34, 430);
      const roadHalfTop = isMobile ? 16 : 24;

      ctx.fillStyle = palette.groundLeft;
      ctx.fillRect(0, horizonY, width * 0.5, height - horizonY);
      ctx.fillStyle = palette.groundRight;
      ctx.fillRect(width * 0.5, horizonY, width * 0.5, height - horizonY);

      const roadGrad = ctx.createLinearGradient(0, horizonY, 0, height);
      roadGrad.addColorStop(0, palette.roadTop);
      roadGrad.addColorStop(1, palette.roadBottom);
      ctx.fillStyle = roadGrad;
      ctx.beginPath();
      ctx.moveTo(vpX - roadHalfTop, horizonY);
      ctx.lineTo(vpX + roadHalfTop, horizonY);
      ctx.lineTo(vpX + roadHalfBottom, height);
      ctx.lineTo(vpX - roadHalfBottom, height);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = palette.curb;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(vpX - roadHalfTop, horizonY);
      ctx.lineTo(vpX - roadHalfBottom, height);
      ctx.moveTo(vpX + roadHalfTop, horizonY);
      ctx.lineTo(vpX + roadHalfBottom, height);
      ctx.stroke();

      const dashCount = 8;
      ctx.fillStyle = palette.centerDash;
      for (let i = 0; i < dashCount; i++) {
        const z0 = (i + roadProgress) / dashCount;
        const z1 = z0 + 0.045;
        if (z0 > 1) continue;
        const p0 = Math.pow(z0, 1.9);
        const p1 = Math.pow(Math.min(1.05, z1), 1.9);
        const y0 = horizonY + p0 * (height - horizonY);
        const y1 = horizonY + p1 * (height - horizonY);
        const w0 = 1 + p0 * 3.5;
        const w1 = 1 + p1 * 3.5;
        ctx.beginPath();
        ctx.moveTo(vpX - w0, y0);
        ctx.lineTo(vpX + w0, y0);
        ctx.lineTo(vpX + w1, y1);
        ctx.lineTo(vpX - w1, y1);
        ctx.closePath();
        ctx.fill();
      }

      // --- 3. STREETLAMPS & TREES RUSHING PAST ---
      const lampCount = 5;
      const activeGlowSprite = s.timeOfDay === 'sunset' ? lampGlowSunset : lampGlowNight;

      for (let i = 0; i < lampCount; i++) {
        const rawZ = (i + roadProgress) / lampCount;
        const persp = Math.pow(rawZ, 1.95);
        const yBase = horizonY + persp * (height - horizonY);
        const roadEdgeOffset = roadHalfTop + persp * (roadHalfBottom - roadHalfTop);
        const propScale = 0.14 + persp * 1.15;
        const alpha = Math.min(1, rawZ * 3.5);

        for (const sideSign of [-1, 1] as const) {
          const lx = vpX + sideSign * (roadEdgeOffset + 12 * propScale);
          const poleH = 140 * propScale;
          const armW = 24 * propScale * -sideSign;

          ctx.save();
          ctx.globalAlpha = alpha;

          const treeX = vpX + sideSign * (roadEdgeOffset + 58 * propScale);
          ctx.fillStyle = palette.treeColor;
          ctx.beginPath();
          ctx.arc(treeX, yBase - 46 * propScale, 28 * propScale, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = palette.lampPole;
          ctx.lineWidth = Math.max(1.5, 4 * propScale);
          ctx.beginPath();
          ctx.moveTo(lx, yBase);
          ctx.lineTo(lx, yBase - poleH);
          ctx.lineTo(lx + armW, yBase - poleH + 4 * propScale);
          ctx.stroke();

          const bulbX = lx + armW;
          const bulbY = yBase - poleH + 6 * propScale;

          if (s.timeOfDay !== 'day') {
            const haloSize = 112 * propScale;
            ctx.drawImage(
              activeGlowSprite,
              bulbX - haloSize * 0.5,
              bulbY - haloSize * 0.5,
              haloSize,
              haloSize
            );

            const poolW = 148 * propScale;
            const poolH = 38 * propScale;
            ctx.drawImage(
              activeGlowSprite,
              bulbX - poolW * 0.5,
              yBase - poolH * 0.5,
              poolW,
              poolH
            );
          }

          ctx.fillStyle = palette.lampBulb;
          ctx.beginPath();
          ctx.arc(bulbX, bulbY, Math.max(1.8, 4.5 * propScale), 0, Math.PI * 2);
          ctx.fill();

          ctx.restore();
        }
      }

      // --- 4. WALKERS (Only visible once user enters Waiting/Walking/Left) ---
      const baseFootY = isMobile ? height * 0.78 : height * 0.83;
      const baseCharScale = isMobile ? 0.92 : 1.12;

      if (s.mode === 'waiting') {
        const soloColor = s.selfGender === 'man' ? '#E11D48' : '#FB7185';
        drawStickWalker(ctx, {
          x: vpX,
          footY: baseFootY,
          scale: baseCharScale,
          gender: s.selfGender,
          accessoryColor: soloColor,
          walkPhase: soloWalkPhase,
          isMoving: s.selfPace > 0,
          isNight,
          opacity: 1,
          reachDir: 0,
          isHolding: false,
          rejectAnim: 0,
          glanceDir: 0,
          label: s.selfNickname,
          isSelf: true,
        });
      } else if (s.mode === 'walking' && s.walkers) {
        const leftW = s.walkers[0].side === 'left' ? s.walkers[0] : s.walkers[1];
        const rightW = s.walkers[0].side === 'right' ? s.walkers[0] : s.walkers[1];

        const isHolding = s.handHold.status === 'holding';
        const isRequested = s.handHold.status === 'requested';
        const joinElapsed = Math.max(0, (Date.now() - s.matchedAt) / 1000);
        const joinProgress = Math.min(1, joinElapsed / 1.15);

        const spread = isHolding
          ? isMobile
            ? 0.085
            : 0.048
          : isMobile
            ? 0.165
            : 0.115;

        const leftLead = Math.max(0, relativeLead);
        const rightLead = Math.max(0, -relativeLead);

        const leftScale = baseCharScale * (1 - leftLead * 0.22);
        const rightScale = baseCharScale * (1 - rightLead * 0.22);
        const leftY = baseFootY - leftLead * (height * 0.085);
        const rightY = baseFootY - rightLead * (height * 0.085);

        const leftX = vpX - width * spread * (1 - leftLead * 0.26);
        const rightX = vpX + width * spread * (1 - rightLead * 0.26);

        const leftIsSelf = leftW.id === s.selfId;
        const rightIsSelf = rightW.id === s.selfId;

        const leftJoinT = leftIsSelf ? 1 : joinProgress;
        const rightJoinT = rightIsSelf ? 1 : joinProgress;

        const leftEffectiveY = leftY - (1 - leftJoinT) * (height * 0.14);
        const rightEffectiveY = rightY - (1 - rightJoinT) * (height * 0.14);
        const leftEffectiveScale = leftScale * (0.55 + 0.45 * leftJoinT);
        const rightEffectiveScale = rightScale * (0.55 + 0.45 * rightJoinT);

        const leftReach: -1 | 0 | 1 =
          isHolding || (isRequested && s.handHold.requesterId === leftW.id) ? 1 : 0;
        const rightReach: -1 | 0 | 1 =
          isHolding || (isRequested && s.handHold.requesterId === rightW.id) ? -1 : 0;

        const leftReject =
          rejectAnimTimer > 0 && s.handHold.requesterId !== leftW.id ? 1 - rejectAnimTimer / 1.25 : 0;
        const rightReject =
          rejectAnimTimer > 0 && s.handHold.requesterId !== rightW.id ? 1 - rejectAnimTimer / 1.25 : 0;

        const drawOrder =
          leftEffectiveY < rightEffectiveY ? (['left', 'right'] as const) : (['right', 'left'] as const);

        for (const side of drawOrder) {
          if (side === 'left') {
            drawStickWalker(ctx, {
              x: leftX,
              footY: leftEffectiveY,
              scale: leftEffectiveScale,
              gender: leftW.gender,
              accessoryColor: leftW.accessoryColor,
              walkPhase: leftWalkPhase,
              isMoving: leftW.pace > 0,
              isNight,
              opacity: leftJoinT,
              reachDir: leftReach,
              isHolding,
              rejectAnim: leftReject,
              glanceDir: rightLead > 0.25 ? 1 : 0,
              label: leftW.nickname,
              isSelf: leftIsSelf,
            });
          } else {
            drawStickWalker(ctx, {
              x: rightX,
              footY: rightEffectiveY,
              scale: rightEffectiveScale,
              gender: rightW.gender,
              accessoryColor: rightW.accessoryColor,
              walkPhase: rightWalkPhase,
              isMoving: rightW.pace > 0,
              isNight,
              opacity: rightJoinT,
              reachDir: rightReach,
              isHolding,
              rejectAnim: rightReject,
              glanceDir: leftLead > 0.25 ? -1 : 0,
              label: rightW.nickname,
              isSelf: rightIsSelf,
            });
          }
        }

        if (isHolding) {
          const midX = (leftX + rightX) * 0.5;
          const midY = (leftY + rightY) * 0.5 - 48 * baseCharScale;
          const glowSize = (46 + 10 * Math.sin(nowMs * 0.004)) * baseCharScale;
          ctx.drawImage(
            handGlowSprite,
            midX - glowSize * 0.5,
            midY - glowSize * 0.5,
            glowSize,
            glowSize
          );
        }
      } else if (s.mode === 'partner_left') {
        const selfSide = s.lastPartnerSnapshot?.side === 'left' ? 'right' : 'left';
        const partnerSide = selfSide === 'left' ? 'right' : 'left';
        const spread = isMobile ? 0.165 : 0.115;

        const selfX = vpX + (selfSide === 'left' ? -1 : 1) * width * spread;
        const partnerX = vpX + (partnerSide === 'left' ? -1 : 1) * width * spread;

        drawStickWalker(ctx, {
          x: selfX,
          footY: baseFootY,
          scale: baseCharScale,
          gender: s.selfGender,
          accessoryColor: s.selfGender === 'man' ? '#E11D48' : '#FB7185',
          walkPhase: soloWalkPhase,
          isMoving: false,
          isNight,
          opacity: 1,
          reachDir: 0,
          isHolding: false,
          rejectAnim: 0,
          glanceDir: partnerSide === 'left' ? -1 : 1,
          label: s.selfNickname,
          isSelf: true,
        });

        if (s.lastPartnerSnapshot && s.partnerLeftAt) {
          const elapsed = (Date.now() - s.partnerLeftAt) / 1000;
          const fadeOpacity = Math.max(0, 1 - elapsed / 1.85);
          if (fadeOpacity > 0.01) {
            drawStickWalker(ctx, {
              x: partnerX,
              footY: baseFootY - elapsed * 10,
              scale: baseCharScale * (1 - elapsed * 0.04),
              gender: s.lastPartnerSnapshot.gender,
              accessoryColor: s.lastPartnerSnapshot.accessoryColor,
              walkPhase: 0,
              isMoving: false,
              isNight,
              opacity: fadeOpacity,
              reachDir: 0,
              isHolding: false,
              rejectAnim: 0,
              glanceDir: 0,
              label: s.lastPartnerSnapshot.nickname,
              isSelf: false,
            });
          }
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  return (
    <div ref={containerRef} className="absolute inset-0 overflow-hidden" data-testid="walk-canvas-wrap">
      <canvas ref={canvasRef} className="block w-full h-full" data-testid="walk-canvas" />
    </div>
  );
}
