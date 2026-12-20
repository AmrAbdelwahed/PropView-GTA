const params = new URLSearchParams(location.search);
const listing = params.get('tour') || '';
const saved = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(listing);
const callback =
  params.has('code') ||
  params.has('error') ||
  params.has('error_description') ||
  /[#&]error(_description)?=/.test(location.hash);
if (saved || params.has('draft') || params.has('workspace') || callback) {
  document.getElementById('app-shell').hidden = true;
  const { start } = await import('./listings/start.js');
  await start(params, async (item) => {
    const { initApp } = await import('./main.js');
    await initApp(item);
  });
} else {
  const { initApp } = await import('./main.js');
  await initApp();
}
