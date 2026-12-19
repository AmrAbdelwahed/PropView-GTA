// Bake a deterministic cutout for instanced street trees without a runtime canvas.
import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || (existsSync(chrome) ? chrome : undefined),
});
try {
  const page = await browser.newPage();
  const webp = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 768;
    const pen = canvas.getContext('2d');
    let seed = 38;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const crowns = [];
    function limb(x, y, angle, length, width) {
      const endX = x + length * Math.sin(angle),
        endY = y - length * Math.cos(angle);
      pen.lineWidth = width;
      pen.lineCap = 'round';
      pen.strokeStyle = '#413835';
      pen.beginPath();
      pen.moveTo(x, y);
      pen.lineTo(endX, endY);
      pen.stroke();
      if (width < 1.5) {
        crowns.push([endX, endY, random()]);
        return;
      }
      for (const turn of [-1, 1]) {
        limb(
          endX,
          endY,
          angle * 0.83 + turn * (0.11 + random() * 0.71),
          length * (0.67 + random() * 0.14),
          width * 0.64,
        );
      }
    }
    for (let i = 0; i < 7; i++) limb(384, 630, (i - 3) * 0.33, 125 + random() * 39, 11);
    pen.fillStyle = '#382f2a';
    pen.fillRect(374, 618, 20, 150);
    crowns.sort((a, b) => a[2] - b[2]);
    for (const [x, y, z] of crowns) {
      const size = 22 + random() * 43;
      const base = 9 + random() * 14 + z * 7 + (340 - y) * 0.034;
      for (let i = 0; i < 310; i++) {
        const dx = (random() + random() - 1) * size,
          dy = (random() + random() - 1) * size * 0.84;
        const light = base + random() * 17 - 0.21 * dy - 0.12 * dx;
        pen.fillStyle = 'hsl(' + (64 + random() * 35) + ' 36% ' + light + '%)';
        pen.beginPath();
        pen.ellipse(
          x + dx,
          y + dy,
          2 + random() * 4,
          1.6 + random() * 1.9,
          random() * Math.PI,
          0,
          2 * Math.PI,
        );
        pen.fill();
      }
    }
    return canvas.toDataURL('image/webp', 0.85).split(',')[1];
  });
  await writeFile('public/models/absolute-world/canopy.webp', Buffer.from(webp, 'base64'));
} finally {
  await browser.close();
}
