const rad = Math.PI / 180;
const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

// Representative June and December solstices, Toronto civil time.
// Equation of time in minutes on the two representative dates.
export function sunlight({ lat, lng, exposure }, winter, fraction) {
  const latitude = (lat ?? 43.6) * rad;
  const declination = (winter ? -23.44 : 23.44) * rad;
  const noon = 12 + (winter ? -5 : -4) - (lng ?? -79.4) / 15 - (winter ? 2 : -2) / 60;
  const half = Math.acos(-Math.tan(latitude) * Math.tan(declination));
  const hour = (fraction * 2 - 1) * half;
  const elevation =
    Math.asin(
      Math.sin(latitude) * Math.sin(declination) +
        Math.cos(latitude) * Math.cos(declination) * Math.cos(hour),
    ) / rad;
  const azimuth =
    180 +
    Math.atan2(
      Math.sin(hour),
      Math.cos(hour) * Math.sin(latitude) - Math.tan(declination) * Math.cos(latitude),
    ) /
      rad;
  const yard = directions.indexOf(exposure);
  const minutes = Math.round((noon + hour / rad / 15) * 60);
  const time =
    (Math.floor(minutes / 60) % 12 || 12) +
    ':' +
    String(minutes % 60).padStart(2, '0') +
    (minutes < 720 ? ' am' : ' pm') +
    (winter ? ' EST' : ' EDT');
  return {
    time,
    elevation: Math.max(0, elevation),
    azimuth,
    bearing: directions[Math.round(azimuth / 45) % 8],
    yardAngle: yard < 0 ? null : yard * 45,
    rear: yard < 0 ? null : Math.cos((azimuth - yard * 45) * rad) > 0,
  };
}

export function sunStudy(section, item) {
  section.innerHTML = `
    <div>
      <span class="eyebrow">Outdoor living</span>
      <h2>Sun through the day</h2>
      <p class="yard-text"></p>
      <div class="row-actions">
        <button class="hud-btn" aria-pressed="true">June 21</button>
        <button class="hud-btn" aria-pressed="false">Dec 21</button>
      </div>
      <output></output>
      <input type="range" aria-label="Time of day" min="0" max="100" value="65">
      <div class="time-ends"><span>Sunrise</span><span>Sunset</span></div>
      <p class="sun-estimate"></p>
      <p>Estimated sun direction only. The diagram excludes shadows from buildings, trees and fences.</p>
    </div>
    <figure>
      <canvas width="640" height="560" aria-hidden="true"></canvas>
      <figcaption></figcaption>
    </figure>`;
  section.querySelector('figcaption').textContent = item.exposure
    ? 'The shaded half shows the backyard side. The gold dot tracks the sun.'
    : 'The gold dot tracks the sun. The outer ring marks the horizon.';
  const text = section.querySelector('.yard-text');
  text.textContent = [
    item.outdoor,
    item.exposure
      ? 'Backyard faces ' + item.exposure + '.'
      : 'Backyard orientation unavailable. Compass shows north.',
  ]
    .filter(Boolean)
    .join('\n');
  const [summer, winter] = section.querySelectorAll('button');
  const range = section.querySelector('input');
  const canvas = section.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  let cold = false;
  function render() {
    summer.setAttribute('aria-pressed', String(!cold));
    winter.setAttribute('aria-pressed', String(cold));
    const value = sunlight(item, cold, range.valueAsNumber / 100);
    range.setAttribute('aria-valuetext', value.time);
    section.querySelector('output').value = value.time;
    section.querySelector('.sun-estimate').textContent = [
      Math.round(value.azimuth) + '° ' + value.bearing,
      Math.round(value.elevation) + '° above horizon',
      value.rear === null ? null : value.rear ? 'Sun on the backyard side' : 'Sun on the street side',
      item.lat == null ? 'GTA estimate' : null,
    ]
      .filter(Boolean)
      .join(' · ');
    if (!ctx) return;
    // A north-up compass. The horizon is the outer ring, zenith the centre.
    const style = getComputedStyle(section);
    const ink = style.getPropertyValue('--ink-primary');
    const accent = style.getPropertyValue('--accent');
    const base = style.getPropertyValue('--surface-base');
    const rule = style.getPropertyValue('--border-strong');
    ctx.setTransform(2, 0, 0, 2, 320, 280);
    ctx.clearRect(-160, -140, 320, 280);
    function circle(x, y, r, fill) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      } else ctx.stroke();
    }
    ctx.lineWidth = 1;
    ctx.strokeStyle = rule;
    circle(0, 0, 107);
    ctx.setLineDash([2, 4]);
    circle(0, 0, 71);
    circle(0, 0, 36);
    ctx.setLineDash([]);
    ctx.font = 'bold 12px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = ink;
    ['N', 'E', 'S', 'W'].forEach((letter, i) =>
      ctx.fillText(letter, 124 * Math.sin((i * Math.PI) / 2), -124 * Math.cos((i * Math.PI) / 2)),
    );
    if (value.yardAngle !== null) {
      ctx.save();
      ctx.rotate(value.yardAngle * rad);
      ctx.fillStyle = accent;
      ctx.globalAlpha = 0.13;
      ctx.beginPath();
      ctx.arc(0, 0, 106, Math.PI, 2 * Math.PI);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = accent;
      ctx.fillRect(-21, -10, 42, 27);
      ctx.fillRect(-12, -29, 24, 16);
      ctx.restore();
    }
    function point({ azimuth, elevation }) {
      const r = (1 - elevation / 90) * 107;
      return [r * Math.sin(azimuth * rad), -r * Math.cos(azimuth * rad)];
    }
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i <= 64; i++) ctx.lineTo(...point(sunlight(item, cold, i / 64)));
    ctx.stroke();
    const [x, y] = point(value);
    ctx.strokeStyle = ink;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.setLineDash([]);
    circle(x, y, 11, base);
    circle(x, y, 8, '#f3b744');
    circle(x, y, 8);
  }
  range.oninput = render;
  summer.onclick = () => {
    cold = false;
    render();
  };
  winter.onclick = () => {
    cold = true;
    render();
  };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', render);
  render();
}
