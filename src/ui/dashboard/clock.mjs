import { pad } from '../../domain/dates.cjs';
import { $ } from '../shared/dom.mjs';
import { dateLabel } from './components.mjs';

function drawDial(canvas, now) {
  const pixels = Math.max(1, Math.round(canvas.getBoundingClientRect().width * window.devicePixelRatio));
  if (canvas.width !== pixels) canvas.width = canvas.height = pixels;
  const context = canvas.getContext('2d');
  if (!context) return;
  const scale = pixels / 360;
  context.setTransform(scale, 0, 0, scale, 0, 0);
  const color = getComputedStyle(canvas);
  const ink = color.getPropertyValue('--ink').trim();
  const rule = color.getPropertyValue('--rule').trim();
  const signal = color.getPropertyValue('--signal').trim();
  /** @returns {[number, number]} */
  const point = (fraction, radius) => {
    const angle = fraction * 2 * Math.PI - Math.PI / 2;
    return [180 + radius * Math.cos(angle), 180 + radius * Math.sin(angle)];
  };
  const line = (from, to, stroke, width) => {
    context.beginPath();
    context.moveTo(from[0], from[1]);
    context.lineTo(to[0], to[1]);
    context.strokeStyle = stroke;
    context.lineWidth = width;
    context.stroke();
  };
  context.clearRect(0, 0, 360, 360);
  for (const radius of [125, 154, 172]) {
    context.beginPath();
    context.arc(180, 180, radius, 0, 2 * Math.PI);
    context.lineWidth = 2;
    context.strokeStyle = rule;
    context.stroke();
  }
  for (let tick = 0; tick < 60; tick++) {
    const major = tick % 5 === 0;
    line(point(tick / 60, major ? 128 : 140), point(tick / 60, 152), major ? ink : rule, major ? 4 : 2);
  }
  context.font = '650 21px Saira';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = ink;
  for (const digit of [3, 6, 9, 12]) context.fillText(String(digit), ...point(digit / 12, 102));
  line([180, 180], point((now.getHours() + now.getMinutes() / 60) / 12, 64), ink, 7);
  line([180, 180], point((now.getMinutes() + now.getSeconds() / 60) / 60, 88), ink, 4);
  const [x, y] = point(now.getSeconds() / 60, 163);
  context.fillStyle = signal;
  context.strokeStyle = ink;
  context.lineWidth = 1.6;
  context.fillRect(x - 5, y - 5, 10, 10);
  context.strokeRect(x - 5, y - 5, 10, 10);
  context.fillStyle = ink;
  context.fillRect(175, 175, 10, 10);
}

let lastCanvas, displayedSecond;

export function updateClock(now) {
  const canvas = $('dial');
  if (!canvas) return;
  const second = Math.floor(now.getTime() / 1000);
  if (canvas === lastCanvas && second === displayedSecond) return;
  lastCanvas = canvas;
  displayedSecond = second;
  $('clock-main').textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  $('clock-seconds').textContent = pad(now.getSeconds());
  $('clock-date').textContent = dateLabel(now);
  drawDial(canvas, now);
}
