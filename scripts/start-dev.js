const path = require('path');
const { spawn } = require('child_process');

const projectRoot = path.resolve(__dirname, '..');
const backendPort = Number(process.env.BACKEND_PORT || 5000);
const frontendPort = Number(process.env.WEB_PORT || 3000);
const backendUrl = `http://localhost:${backendPort}`;
const children = [];
let stopping = false;

function stop(exitCode) {
  if (stopping) return;
  stopping = true;
  process.exitCode = exitCode;
  children.forEach(child => {
    if (child.exitCode === null && !child.killed) child.kill('SIGTERM');
  });
}

function start(label, args, options) {
  const child = spawn(process.execPath, args, {
    cwd: options.cwd,
    env: options.env,
    stdio: 'inherit',
  });
  children.push(child);
  child.once('error', error => {
    console.error(`${label} failed to start: ${error.message}`);
    stop(1);
  });
  child.once('exit', (code, signal) => {
    if (stopping) return;
    console.error(`${label} exited${signal ? ` from ${signal}` : ` with code ${code}`}. Stopping the other dev server.`);
    stop(code || 1);
  });
}

process.once('SIGINT', () => stop(130));
process.once('SIGTERM', () => stop(143));

console.log(`Starting SomaLux API at ${backendUrl}`);
start('Backend', ['index.js'], {
  cwd: path.join(projectRoot, 'backend'),
  env: { ...process.env, PORT: String(backendPort) },
});

console.log(`Starting SomaLux web app at http://localhost:${frontendPort}`);
start('Frontend', [path.join(projectRoot, 'node_modules', 'react-scripts', 'scripts', 'start.js')], {
  cwd: projectRoot,
  env: {
    ...process.env,
    HOST: '0.0.0.0',
    PORT: String(frontendPort),
    BROWSER: 'none',
    REACT_APP_API_URL: process.env.REACT_APP_API_URL || backendUrl,
  },
});