const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// While the app runs from this computer, the same server also reads prescription photos.
// The AI key stays in this process and is never part of the app. See server/scan.mjs.
let scan;
config.server.enhanceMiddleware = (metro) => (req, res, next) => {
  if (req.url?.split('?')[0] !== '/scan') return metro(req, res, next);
  scan ??= import('./server/scan.mjs').then((m) => m.scanRoute());
  scan.then((handle) => handle(req, res)).catch(next);
};

module.exports = config;
