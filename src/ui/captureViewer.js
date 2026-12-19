import {
  MathUtils, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, SphereGeometry, SRGBColorSpace, Texture,
} from 'three';

const { clamp, degToRad } = MathUtils;

// A complete equirectangular capture can wrap. A cropped or ordinary photo
// always stays on a flat plane, with its original boundaries intact.
function sphericalView(renderer, image) {
  if (image.naturalWidth !== image.naturalHeight * 2) throw new Error('Invalid panorama');
  const world = new Scene();
  const camera = new PerspectiveCamera(70, 1, 0.1, 10);
  const texture = new Texture(image);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  const material = new MeshBasicMaterial({ map: texture, toneMapped: false });
  const geometry = new SphereGeometry(2, 96, 56).scale(-1, 1, 1);
  world.add(new Mesh(geometry, material));
  return {
    draw(x, y, zoom, aspect) {
      camera.aspect = aspect;
      camera.fov = 75 / zoom;
      camera.updateProjectionMatrix();
      camera.rotation.set(degToRad(y), degToRad(90 - x), 0, 'YXZ');
      renderer.render(world, camera);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}

export function createCaptureViewer(renderer) {
  const stage = document.getElementById('capture-stage');
  const image = document.getElementById('capture-image');
  const plane = document.getElementById('capture-plane');
  const detail = document.getElementById('capture-detail');
  const message = document.getElementById('capture-message');
  const tools = document.getElementById('capture-tools');
  const pointers = new Map();
  let sphere, capture, frame;
  let x = 0, y = 0, zoom = 1;
  let maxX = 0, maxY = 0;

  // Optional static images from prepare_balcony.py. Leave the overview beneath
  // each tile while loading and discard detail outside the current viewport.
  function updateDetail(width, height, scale) {
    const { tilePath, columns, rows } = capture;
    if (!tilePath || scale * devicePixelRatio <= 1) {
      if (detail.childElementCount) detail.replaceChildren();
      return;
    }
    const tileWidth = image.naturalWidth * scale / columns;
    const tileHeight = image.naturalHeight * scale / rows;
    const firstCol = Math.max(0, Math.floor(columns / 2 - (width / 2 + x) / tileWidth));
    const firstRow = Math.max(0, Math.floor(rows / 2 - (height / 2 + y) / tileHeight));
    const endCol = Math.min(columns, Math.ceil(columns / 2 + (width / 2 - x) / tileWidth));
    const endRow = Math.min(rows, Math.ceil(rows / 2 + (height / 2 - y) / tileHeight));
    const stale = new Map([...detail.children].map(tile => [tile.dataset.id, tile]));
    for (let row = firstRow; row < endRow; row++) {
      for (let col = firstCol; col < endCol; col++) {
        const id = col + '-' + row;
        if (stale.delete(id)) continue;
        const tile = new Image();
        tile.dataset.id = id;
        tile.alt = '';
        tile.decoding = 'async';
        tile.style.left = (col * 100 / columns) + '%';
        tile.style.top = (row * 100 / rows) + '%';
        tile.style.width = (100 / columns) + '%';
        tile.style.height = (100 / rows) + '%';
        tile.src = tilePath + '/' + id + '.jpg';
        detail.append(tile);
      }
    }
    for (const tile of stale.values()) tile.remove();
  }

  function draw() {
    frame = 0;
    if (tools.hidden) return;
    const { clientWidth: width, clientHeight: height } = stage;
    if (!width || !height) return;
    if (sphere) {
      x %= 360;
      y = clamp(y, -89, 89);
      sphere.draw(x, y, zoom, width / height);
    } else {
      const fit = Math.min(width / image.naturalWidth, height / image.naturalHeight);
      const scale = fit * zoom;
      maxX = Math.max(0, (scale * image.naturalWidth - width) / 2);
      maxY = Math.max(0, (scale * image.naturalHeight - height) / 2);
      x = clamp(x, -maxX, maxX);
      y = clamp(y, -maxY, maxY);
      plane.style.transform = 'translate(-50%, -50%) translate(' + x + 'px,' + y + 'px) scale(' + scale + ')';
      updateDetail(width, height, scale);
    }
    for (const button of tools.querySelectorAll('button')) {
      const { action } = button.dataset;
      button.disabled = (action === 'out' && zoom <= 1) || (action === 'in' && zoom >= 5)
        || (!sphere && ((action === 'left' && x >= maxX) || (action === 'right' && x <= -maxX)));
    }
  }

  function redraw() {
    if (!frame && !tools.hidden) frame = requestAnimationFrame(draw);
  }

  function pan(dx, dy) {
    const degrees = 75 / (stage.clientHeight * zoom);
    x += sphere ? -dx * degrees : dx;
    y += sphere ? dy * degrees : dy;
    redraw();
  }

  function magnify(factor) {
    const next = clamp(zoom * factor, 1, 5);
    if (!sphere) {
      x *= next / zoom;
      y *= next / zoom;
    }
    zoom = next;
    redraw();
  }

  const actions = {
    left: () => pan(stage.clientWidth * 0.18, 0),
    right: () => pan(-stage.clientWidth * 0.18, 0),
    up: () => pan(0, stage.clientHeight * 0.18),
    down: () => pan(0, -stage.clientHeight * 0.18),
    in: () => magnify(1.35),
    out: () => magnify(1 / 1.35),
    reset() {
      zoom = 1;
      x = y = 0;
      redraw();
    },
  };
  tools.addEventListener('click', event => actions[event.target.dataset.action]?.());
  stage.addEventListener('keydown', event => {
    const action = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
      '+': 'in', '=': 'in', '-': 'out', Home: 'reset' }[event.key];
    if (!action || tools.hidden || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    actions[action]();
  });
  stage.addEventListener('wheel', event => {
    if (event.ctrlKey || tools.hidden) return;
    event.preventDefault();
    magnify(event.deltaY < 0 ? 1.12 : 1 / 1.12);
  }, { passive: false });
  stage.addEventListener('pointerdown', event => {
    if (tools.hidden || event.button !== 0) return;
    stage.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, event);
  });
  stage.addEventListener('pointermove', event => {
    const prev = pointers.get(event.pointerId);
    if (!prev) return;
    pointers.set(event.pointerId, event);
    if (pointers.size === 1) pan(event.clientX - prev.clientX, event.clientY - prev.clientY);
    if (pointers.size === 2) {
      const other = [...pointers.values()].find(p => p !== event);
      const distance = p => Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY);
      if (distance(prev) > 0) magnify(distance(event) / distance(prev));
    }
  });
  stage.addEventListener('lostpointercapture', event => pointers.delete(event.pointerId));
  function initialZoom() {
    const ratio = image.naturalWidth / image.naturalHeight;
    const screen = stage.clientWidth / stage.clientHeight;
    return capture.type === 'wide' || (screen < 1 && ratio > 1)
      ? clamp(ratio / screen, 1, 5)
      : 1;
  }
  window.addEventListener('resize', () => {
    if (tools.hidden) return;
    if (!sphere) {
      x = y = 0;
      zoom = initialZoom();
    }
    redraw();
  });
  renderer.domElement.addEventListener('webglcontextrestored', redraw);

  function hide() {
    cancelAnimationFrame(frame);
    frame = 0;
    capture = null;
    pointers.clear();
    sphere?.dispose();
    sphere = null;
    detail.replaceChildren();
    image.removeAttribute('src');
    stage.classList.remove('spherical');
    stage.hidden = image.hidden = tools.hidden = true;
  }

  async function show(view) {
    hide();
    capture = view;
    stage.hidden = false;
    message.textContent = 'Loading balcony view…';
    image.alt = view.alt || 'View from the selected balcony';
    image.src = view.src;
    try {
      await image.decode();
      if (capture !== view) return;
      if (view.type === 'sphere') {
        sphere = sphericalView(renderer, image);
        stage.classList.add('spherical');
      } else {
        image.hidden = false;
      }
      x = y = 0;
      zoom = sphere ? 1 : initialZoom();
      tools.querySelector('[data-action="reset"]').textContent = sphere ? 'Reset' : 'Fit photo';
      tools.hidden = false;
      message.textContent = '';
      draw();
    } catch {
      if (capture === view) message.textContent = 'This image could not be opened. Explore the 3D view or return to the listing.';
    }
  }

  return { show, hide };
}
