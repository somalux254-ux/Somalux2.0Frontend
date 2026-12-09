const fs = require('fs');
const path = require('path');

const cachePath = path.resolve(__dirname, '..', 'node_modules', '.cache');
const green = '\x1b[32m';
const reset = '\x1b[0m';

if (fs.existsSync(cachePath)) {
  fs.rmSync(cachePath, { recursive: true, force: true });
  console.log(`${green}Cleared frontend${reset} cache at node_modules/.cache`);
} else {
  console.log(`${green}Frontend${reset} cache is already clear`);
}
