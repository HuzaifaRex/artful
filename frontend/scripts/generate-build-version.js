const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const version = process.env.RENDER_GIT_COMMIT || process.env.GITHUB_SHA || `build-${Date.now()}`;
const payload = JSON.stringify({ version }, null, 2) + '\n';

fs.writeFileSync(path.join(root, 'public', 'build-version.json'), payload);
fs.writeFileSync(
  path.join(root, 'src', 'buildVersion.js'),
  `// Generated automatically before each production build.\nconst BUILD_VERSION = ${JSON.stringify(version)};\nexport default BUILD_VERSION;\n`
);
console.log(`[build-version] ${version}`);
