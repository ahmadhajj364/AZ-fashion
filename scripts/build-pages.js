// Builds the website as plain files for GitHub Pages, connected to Supabase.
// Output goes to the repository root (index.html, product.html, ..., admin/, assets/).
// Run: node scripts/build-pages.js
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const PUB = path.join(ROOT, 'public');
const OUT = process.env.OUT || ROOT; // set OUT to build somewhere else (for testing)
const REPO_PATH = '/AZ-fashion/'; // GitHub Pages folder; on a custom domain the site sits at /

// absolute links ("/css/..", "/product?id=..") become links relative to the site folder
function rewrite(s) {
  return s
    .replace(/(["'(`])\/admin\/admin\.(js|css)/g, '$1assets/admin/admin.$2')
    .replace(/(["'(`])\/(css|js|img)\//g, '$1assets/$2/')
    .replace(/(["'(`])\/uploads\//g, '$1data/seed/')
    .replace(/(["`])\/(product|bag|privacy|terms)(?=[?#"`])/g, '$1$2.html')
    .replace(/(["`])\/admin\/?(?=["#])/g, '$1admin.html')
    .replace(/(["`])\/(?=["?#])/g, '$1./')
    .replace(/'\/(?=[?#])/g, "'./");
}

const HEAD = `<script>window.AZ_ROOT=(location.pathname+'/').indexOf('${REPO_PATH}')===0?'${REPO_PATH}':'/';document.write('<base href="'+window.AZ_ROOT+'">');</script>`;
// the shop talks to Supabase with plain requests; only the dashboard needs the full Supabase library
const DATA = '<script src="assets/js/az-config.js"></script><script src="assets/js/az-supabase.js"></script>';
const ADMIN_DATA = '<script src="assets/js/supabase.js"></script>' + DATA;
const SB_HOST = (fs.readFileSync(path.join(PUB, 'js/az-config.js'), 'utf8').match(/https:\/\/[\w.-]+\.supabase\.co/) || [''])[0];

function page(src, dest) {
  let h = rewrite(fs.readFileSync(src, 'utf8'));
  h = h.replace(/<head>/i, (m) => m + '\n  ' + HEAD + (SB_HOST ? `\n  <link rel="preconnect" href="${SB_HOST}" crossorigin>` : ''));
  const hook = /<script src="assets\/(js\/common|admin\/admin)\.js"><\/script>/;
  if (!hook.test(h)) throw new Error('no page script in ' + src);
  h = h.replace(hook, (m) => (/admin\.js/.test(m) ? ADMIN_DATA : DATA) + '\n  ' + m);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, h);
}
function copy(src, dest, transform) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (transform) fs.writeFileSync(dest, transform(fs.readFileSync(src, 'utf8')));
  else fs.copyFileSync(src, dest);
}

for (const f of ['index', 'product', 'bag', 'privacy', 'terms', '404']) page(path.join(PUB, f + '.html'), path.join(OUT, f + '.html'));
page(path.join(PUB, 'admin/index.html'), path.join(OUT, 'admin.html'));
// old address /admin/ still works
fs.mkdirSync(path.join(OUT, 'admin'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'admin/index.html'), '<!DOCTYPE html><meta charset="utf-8"><meta name="robots" content="noindex"><script>location.replace("../admin.html" + location.hash)</script><a href="../admin.html">Dashboard</a>');

fs.rmSync(path.join(OUT, 'assets'), { recursive: true, force: true });
copy(path.join(PUB, 'css/style.css'), path.join(OUT, 'assets/css/style.css'), rewrite);
copy(path.join(PUB, 'js/common.js'), path.join(OUT, 'assets/js/common.js'), rewrite);
copy(path.join(PUB, 'js/az-supabase.js'), path.join(OUT, 'assets/js/az-supabase.js'));
copy(path.join(PUB, 'js/az-config.js'), path.join(OUT, 'assets/js/az-config.js'));
copy(require.resolve('@supabase/supabase-js/dist/umd/supabase.js', { paths: [ROOT] }), path.join(OUT, 'assets/js/supabase.js'));
copy(path.join(PUB, 'admin/admin.css'), path.join(OUT, 'assets/admin/admin.css'), rewrite);
copy(path.join(PUB, 'admin/admin.js'), path.join(OUT, 'assets/admin/admin.js'), rewrite);
for (const f of fs.readdirSync(path.join(PUB, 'img'))) copy(path.join(PUB, 'img', f), path.join(OUT, 'assets/img', f));
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
console.log('built site: index.html, product.html, bag.html, privacy.html, terms.html, 404.html, admin.html, assets/');
