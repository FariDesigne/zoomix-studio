import { CursorPoint, ZoomSegment } from '../types/studio';
import { applyEasing } from './easing';

export const SAMPLE_DURATION = 10;
export const SAMPLE_WIDTH = 1280;
export const SAMPLE_HEIGHT = 720;

export const SAMPLE_CURSOR_TRACK: CursorPoint[] = [
  { time: 0.0, x: 0.5, y: 0.5 },
  { time: 1.0, x: 0.14, y: 0.32 },
  { time: 1.5, x: 0.14, y: 0.32, isClick: true },
  { time: 2.4, x: 0.48, y: 0.48 },
  { time: 3.6, x: 0.62, y: 0.44, isClick: true },
  { time: 5.0, x: 0.84, y: 0.19 },
  { time: 5.7, x: 0.84, y: 0.19, isClick: true },
  { time: 7.1, x: 0.55, y: 0.52 },
  { time: 7.7, x: 0.55, y: 0.52, isClick: true },
  { time: 9.0, x: 0.5, y: 0.5 },
  { time: 10.0, x: 0.5, y: 0.5 },
];

export function createSampleZoomSegments(): ZoomSegment[] {
  return [
    {
      id: 'zoom-sample-1',
      startTime: 1.1,
      endTime: 3.4,
      scale: 1.85,
      focusX: 0.16,
      focusY: 0.34,
      transitionDuration: 0.55,
      easing: 'cubic',
      followCursor: false,
    },
    {
      id: 'zoom-sample-2',
      startTime: 4.8,
      endTime: 7.0,
      scale: 2.05,
      focusX: 0.82,
      focusY: 0.22,
      transitionDuration: 0.6,
      easing: 'expo',
      followCursor: false,
    },
    {
      id: 'zoom-sample-3',
      startTime: 7.4,
      endTime: 9.3,
      scale: 1.65,
      focusX: 0.54,
      focusY: 0.52,
      transitionDuration: 0.5,
      easing: 'spring',
      followCursor: false,
    },
  ];
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function renderSampleFrameToCanvas(
  canvas: HTMLCanvasElement,
  time: number
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;

  ctx.save();
  ctx.clearRect(0, 0, w, h);

  // Clean dark dashboard UI simulation
  ctx.fillStyle = '#0F1219';
  ctx.fillRect(0, 0, w, h);

  // Left sidebar
  const sideW = 240;
  ctx.fillStyle = '#141822';
  ctx.fillRect(0, 0, sideW, h);
  ctx.fillStyle = '#222838';
  ctx.fillRect(sideW, 0, 1, h);

  // Brand inside simulated screen
  ctx.fillStyle = '#4F6EF7';
  roundRect(ctx, 24, 24, 28, 28, 7);
  ctx.fill();
  ctx.fillStyle = '#F8FAFC';
  ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('MetricFlow', 62, 44);

  const navItems = ['Overview', 'Revenue', 'Funnels', 'Retention', 'Exports'];
  const activeNav = time >= 1.5 ? 1 : 0;
  navItems.forEach((label, i) => {
    const iy = 92 + i * 44;
    if (i === activeNav) {
      ctx.fillStyle = 'rgba(79, 110, 247, 0.16)';
      roundRect(ctx, 16, iy, sideW - 32, 36, 8);
      ctx.fill();
      ctx.fillStyle = '#93C5FD';
    } else {
      ctx.fillStyle = '#8E98B0';
    }
    ctx.font = '500 14px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(label, 32, iy + 23);
  });

  // Top Header inside simulated app
  const mainX = sideW + 32;
  const mainW = w - mainX - 32;
  ctx.fillStyle = '#F8FAFC';
  ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(activeNav === 1 ? 'Quarterly Revenue & Growth' : 'Workspace Overview', mainX, 46);

  // Action button top right (clicked around 5.7s)
  const btnX = w - 196;
  const btnY = 22;
  const btnPressed = time >= 5.65 && time <= 5.95;
  ctx.fillStyle = btnPressed ? '#3B5BDB' : '#4F6EF7';
  roundRect(ctx, btnX, btnY, 164, 38, 8);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Generate Report', btnX + 30, btnY + 24);

  // 3 KPI blocks
  const cardGap = 18;
  const kpiW = (mainW - cardGap * 2) / 3;
  const kpis = [
    { label: 'Net Revenue', val: time >= 5.7 ? '$148,920' : '$124,400', delta: '+18.4%' },
    { label: 'Active Workspaces', val: time >= 5.7 ? '3,412' : '2,980', delta: '+11.2%' },
    { label: 'Conversion Rate', val: time >= 5.7 ? '4.82%' : '4.25%', delta: '+0.57%' },
  ];

  kpis.forEach((item, idx) => {
    const kx = mainX + idx * (kpiW + cardGap);
    const ky = 84;
    ctx.fillStyle = '#161B26';
    roundRect(ctx, kx, ky, kpiW, 102, 12);
    ctx.fill();
    ctx.strokeStyle = '#242B3D';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#8E98B0';
    ctx.font = '500 12px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(item.label, kx + 20, ky + 30);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '600 26px "IBM Plex Mono", monospace';
    ctx.fillText(item.val, kx + 20, ky + 66);

    ctx.fillStyle = '#34D399';
    ctx.font = '500 12px "IBM Plex Mono", monospace';
    ctx.fillText(item.delta, kx + 20, ky + 88);
  });

  // Main Chart Card
  const chartX = mainX;
  const chartY = 210;
  const chartW = mainW;
  const chartH = 290;
  ctx.fillStyle = '#161B26';
  roundRect(ctx, chartX, chartY, chartW, chartH, 12);
  ctx.fill();
  ctx.strokeStyle = '#242B3D';
  ctx.stroke();

  ctx.fillStyle = '#E2E8F0';
  ctx.font = '600 15px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Monthly Recurring Performance', chartX + 24, chartY + 34);

  // Animated bars
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct'];
  const baseVals = [0.42, 0.51, 0.48, 0.63, 0.59, 0.72, 0.68, 0.81, 0.77, 0.92];
  const barAreaX = chartX + 36;
  const barAreaW = chartW - 72;
  const slotW = barAreaW / months.length;
  const barW = slotW * 0.54;
  const chartBottom = chartY + chartH - 42;
  const maxBarH = chartH - 104;

  const growProgress = applyEasing(Math.min(1, time / 1.4), 'cubic');
  const highlightBar = time >= 3.5 && time <= 4.7 ? 7 : time >= 7.5 ? 9 : -1;

  months.forEach((m, idx) => {
    const bx = barAreaX + idx * slotW + (slotW - barW) / 2;
    const boost = activeNav === 1 ? 1.04 : 0.92;
    const bh = Math.min(1, baseVals[idx] * boost) * maxBarH * growProgress;
    const by = chartBottom - bh;

    ctx.fillStyle = idx === highlightBar ? '#60A5FA' : '#314585';
    roundRect(ctx, bx, by, barW, bh, 6);
    ctx.fill();

    ctx.fillStyle = '#7A859E';
    ctx.font = '500 11px "IBM Plex Mono", monospace';
    ctx.fillText(m, bx + 4, chartBottom + 20);
  });

  // Bottom Status Strip / Table Row Preview
  const tblY = 522;
  ctx.fillStyle = '#161B26';
  roundRect(ctx, mainX, tblY, mainW, 162, 12);
  ctx.fill();
  ctx.strokeStyle = '#242B3D';
  ctx.stroke();

  const rows = [
    { name: 'Enterprise Annual Plan', region: 'EMEA', amount: '$42,000' },
    { name: 'Growth Team Seats (x48)', region: 'MENA', amount: '$18,240' },
    { name: 'Studio Pro Renewal', region: 'NA', amount: '$11,800' },
  ];

  rows.forEach((r, idx) => {
    const ry = tblY + 38 + idx * 42;
    ctx.fillStyle = idx === 1 && time >= 7.4 ? 'rgba(79, 110, 247, 0.14)' : 'transparent';
    if (idx === 1 && time >= 7.4) {
      roundRect(ctx, mainX + 12, ry - 22, mainW - 24, 34, 6);
      ctx.fill();
    }
    ctx.fillStyle = '#E2E8F0';
    ctx.font = '500 13px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(r.name, mainX + 24, ry);
    ctx.fillStyle = '#8E98B0';
    ctx.fillText(r.region, mainX + 420, ry);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '500 13px "IBM Plex Mono", monospace';
    ctx.fillText(r.amount, mainX + mainW - 110, ry);
  });

  // Modal toast when Generate Report clicked (5.8s - 8.2s)
  if (time >= 5.75 && time <= 8.4) {
    const alpha = time < 6.0 ? (time - 5.75) / 0.25 : time > 8.0 ? (8.4 - time) / 0.4 : 1;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.fillStyle = '#1E293B';
    roundRect(ctx, w - 340, 74, 308, 56, 10);
    ctx.fill();
    ctx.strokeStyle = '#4F6EF7';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '500 13px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Exported Q3_Revenue_Summary.csv', w - 318, 107);
    ctx.restore();
  }

  // Simulated crisp OS mouse arrow following SAMPLE_CURSOR_TRACK
  const cursor = interpolateCursor(time);
  const cx = cursor.x * w;
  const cy = cursor.y * h;
  drawArrowCursor(ctx, cx, cy);

  ctx.restore();
}

function interpolateCursor(time: number): { x: number; y: number } {
  const track = SAMPLE_CURSOR_TRACK;
  if (time <= track[0].time) return { x: track[0].x, y: track[0].y };
  if (time >= track[track.length - 1].time) {
    return { x: track[track.length - 1].x, y: track[track.length - 1].y };
  }
  for (let i = 0; i < track.length - 1; i++) {
    if (time >= track[i].time && time <= track[i + 1].time) {
      const span = Math.max(0.001, track[i + 1].time - track[i].time);
      const a = applyEasing((time - track[i].time) / span, 'cubic');
      return {
        x: track[i].x + (track[i + 1].x - track[i].x) * a,
        y: track[i].y + (track[i + 1].y - track[i].y) * a,
      };
    }
  }
  return { x: 0.5, y: 0.5 };
}

function drawArrowCursor(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;

  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 22);
  ctx.lineTo(6, 17);
  ctx.lineTo(11, 26);
  ctx.lineTo(14.5, 24.5);
  ctx.lineTo(9.5, 15.5);
  ctx.lineTo(17, 15);
  ctx.closePath();

  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
}
