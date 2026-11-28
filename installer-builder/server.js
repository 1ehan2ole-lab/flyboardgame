/* Local installer builder. No npm dependencies — tools are bundled in ./tools. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const OUT = path.join(ROOT, 'output');
const TEMP = path.join(ROOT, 'temp');
const SEVENZA = path.join(ROOT, 'tools', '7za.exe');
const STUB = path.join(ROOT, 'tools', 'stub', 'InstallerStub.exe');
const MARKER = Buffer.from('FGPAYLOAD', 'ascii');
const PORT = 4321;

fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(TEMP, { recursive: true });

function run(exe, args, cwd) {
  return new Promise((resolve, reject) => {
    const p = spawn(exe, args, { cwd: cwd || ROOT, windowsHide: true });
    let out = '';
    let err = '';
    p.stdout.on('data', d => { out += d.toString(); });
    p.stderr.on('data', d => { err += d.toString(); });
    p.on('error', reject);
    p.on('close', code => {
      if (code === 0) resolve(out);
      else reject(new Error(((err ? err + '\n' : '') + out + '\nКод ' + code).trim().slice(-1000)));
    });
  });
}

function safeName(name) {
  return String(name || 'game')
    .replace(/[^a-zA-Z0-9а-яА-ЯёЁ_-]/g, '_')
    .slice(0, 60) || 'game';
}

function sendJson(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

async function build(body, res) {
  const title = String(body.title || '').trim();
  const description = String(body.description || '').trim();
  const folder = String(body.folderPath || '').trim();
  if (!title) return sendJson(res, 400, { error: 'Введи название игры.' });
  if (!folder || !fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) {
    return sendJson(res, 400, { error: 'Папка с игрой не найдена. Проверь путь.' });
  }
  if (!fs.existsSync(SEVENZA) || !fs.existsSync(STUB)) {
    return sendJson(res, 500, { error: 'Не найдены файлы 7za.exe или InstallerStub.exe в папке tools.' });
  }

  const stamp = Date.now().toString(36);
  const work = path.join(TEMP, 'build-' + stamp);
  fs.mkdirSync(work, { recursive: true });

  try {
    // Cover image
    let cover = '';
    if (body.coverDataUrl && /^data:image\/png;base64,/.test(body.coverDataUrl)) {
      cover = path.join(work, 'cover.png');
      fs.writeFileSync(cover, Buffer.from(body.coverDataUrl.split(',')[1], 'base64'));
    } else {
      cover = path.join(ROOT, 'tools', 'blank.png');
    }
    fs.copyFileSync(cover, path.join(work, 'cover.png'));

    fs.writeFileSync(path.join(work, 'metadata.json'),
      JSON.stringify({ title, description }, null, 2), 'utf8');

    // Strong compression: LZMA2, ultra
    await run(SEVENZA, [
      'a', '-t7z', '-mx=9', '-m0=LZMA2', '-md=64m', '-mfb=64', '-ms=on',
      path.join(work, 'payload.7z'),
      path.join(folder, '*'),
      path.join(work, 'metadata.json'),
      path.join(work, 'cover.png')
    ]);

    // Append files as streams with a length index — no 2 GB memory limit
    const stubBytes = fs.readFileSync(STUB);
    const parts = [
      SEVENZA,
      path.join(work, 'metadata.json'),
      path.join(work, 'cover.png')
    ];
    const sizes = parts.map(p => fs.statSync(p).size);

    const fileName = safeName(body.outputName || title) + '.exe';
    const outPath = path.join(OUT, fileName);
    const dataName = fileName.replace(/\.exe$/i, '') + '.data.7z';
    const dataPath = path.join(OUT, dataName);
    fs.copyFileSync(path.join(work, 'payload.7z'), dataPath);

    await new Promise((resolve, reject) => {
      const output = fs.createWriteStream(outPath);
      output.on('error', reject);
      output.on('finish', resolve);
      output.write(stubBytes);

      let i = 0;
      function nextPart() {
        if (i >= parts.length) {
          output.write(MARKER);
          sizes.forEach(size => {
            const b = Buffer.alloc(8);
            b.writeBigInt64LE(BigInt(size));
            output.write(b);
          });
          output.end();
          return;
        }
        const input = fs.createReadStream(parts[i]);
        input.on('error', reject);
        input.on('end', () => { i++; nextPart(); });
        input.pipe(output, { end: false });
      }
      nextPart();
    });

    sendJson(res, 200, {
      ok: true,
      file: fileName,
      size: fs.statSync(outPath).size,
      sourceSize: fs.statSync(dataPath).size,
      dataFile: dataName,
      url: '/output/' + encodeURIComponent(fileName),
      dataUrl: '/output/' + encodeURIComponent(dataName)
    });
  } catch (err) {
    sendJson(res, 500, { error: err.message });
  } finally {
    try { fs.rmSync(work, { recursive: true, force: true }); } catch {}
  }
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (req.method === 'POST' && url.pathname === '/api/build') {
    let data = '';
    req.on('data', chunk => {
      data += chunk;
      if (data.length > 20 * 1024 * 1024) req.destroy();
    });
    req.on('end', () => {
      try { build(JSON.parse(data || '{}'), res); }
      catch (e) { sendJson(res, 400, { error: 'Неверные данные: ' + e.message }); }
    });
    return;
  }

  if (url.pathname.startsWith('/output/')) {
    const name = path.basename(decodeURIComponent(url.pathname.slice(8)));
    const file = path.join(OUT, name);
    if (!fs.existsSync(file)) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': 'attachment; filename="' + name + '"',
      'Content-Length': fs.statSync(file).size
    });
    fs.createReadStream(file).pipe(res);
    return;
  }

  const rel = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\/+/, '');
  const file = path.join(PUBLIC, path.basename(rel));
  if (!fs.existsSync(file)) { res.writeHead(404); res.end('Not found'); return; }
  const ext = path.extname(file);
  const type = ext === '.html' ? 'text/html; charset=utf-8' : ext === '.js' ? 'text/javascript; charset=utf-8' : ext === '.css' ? 'text/css; charset=utf-8' : 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type });
  fs.createReadStream(file).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('Installer builder: http://localhost:' + PORT);
});
