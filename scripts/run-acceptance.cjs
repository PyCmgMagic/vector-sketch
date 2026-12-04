const { spawn } = require('node:child_process');
const path = require('node:path');

async function run(script, url) {
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(__dirname, script), url], { stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', code => code === 0 ? resolve() : reject(new Error(`${script} exited with ${code}`)));
  });
}

(async () => {
  const { preview } = await import('vite');
  const server = await preview({ preview: { host: '127.0.0.1', port: 0, strictPort: true } });
  try {
    const address = server.httpServer.address();
    if (!address || typeof address === 'string') throw new Error('Preview server did not bind a port');
    const url = `http://127.0.0.1:${address.port}`;
    const scenarios = process.argv.slice(2);
    for (const script of scenarios.length ? scenarios : ['acceptance.cjs', 'editing-regression.cjs', 'diagram-workflow.cjs', 'editor-efficiency.cjs', 'style-reuse.cjs', 'command-palette.cjs', 'keyboard-flow.cjs', 'workspace-layout.cjs']) await run(script, url);
  } finally {
    await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve()));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
