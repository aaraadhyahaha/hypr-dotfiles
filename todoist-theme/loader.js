// Starts the untouched Todoist bundle (todoist.asar) and adds theme.css to its pages.
const { app } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const THEME = path.join(app.getPath('home'), '.config/todoist-theme/theme.css');
const bundle = path.join(process.resourcesPath, 'todoist.asar');

function isTodoist(url) {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === 'https:' && (hostname === 'todoist.com' || hostname.endsWith('.todoist.com'));
  } catch {
    return false;
  }
}

app.on('web-contents-created', (_event, contents) => {
  contents.on('did-navigate', (_e, url) => {
    if (!isTodoist(url)) return;
    fs.promises.readFile(THEME, 'utf8')
      .then((css) => contents.insertCSS(css))
      .catch((err) => console.error('[todoist-theme]', err.message));
  });
});

// The window colour shown before the page paints: Todoist's dark grey -> the theme's page colour.
app.on('browser-window-created', (_event, win) => {
  if (win.getBackgroundColor().toLowerCase() === '#282828') win.setBackgroundColor('#1f1f28');
});

app.setAppPath(bundle);
require(path.join(bundle, require(path.join(bundle, 'package.json')).main));
