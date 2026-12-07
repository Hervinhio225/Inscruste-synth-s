// Paquet .incruste : une archive zip qui contient le projet et tous ses fichiers
// (vidéos, sons, polices), pour l'ouvrir tel quel sur un autre ordinateur, Windows ou Mac.
//
//   manifest.json   format, version, date
//   project.json    le projet ; les chemins des fichiers y sont relatifs (« @pkg/media/… »)
//   media/…         vidéos et sons
//   fonts/…         polices importées
//
// Les anciens fichiers .incruste (JSON brut) s'ouvrent toujours.
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const yazl = require('yazl');
const yauzl = require('yauzl');

const PKG = '@pkg/';
const FORMAT = 'incruste-paquet';

/** Parcourt tous les objets du projet qui pointent vers un fichier (calques média, polices). */
function fileRefs(project) {
  const refs = [];
  for (const sc of project.scenes || []) for (const l of sc.layers || []) if (l.mediaPath) refs.push({ obj: l, dir: 'media', name: l.fileName });
  for (const f of project.fonts || []) if (f.mediaPath) refs.push({ obj: f, dir: 'fonts', name: f.fileName });
  return refs;
}

function safeName(name) {
  return String(name || 'fichier').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 120);
}

function exists(p) {
  return fsp
    .stat(p)
    .then((s) => s.isFile())
    .catch(() => false);
}

/** Enregistre le projet et ses fichiers dans un paquet zip. Renvoie les fichiers introuvables. */
async function savePackage(target, json, appVersion) {
  const project = JSON.parse(json);
  const zip = new yazl.ZipFile();
  const byPath = new Map(); // chemin sur le disque -> chemin dans le paquet
  const used = new Set();
  const missing = [];
  for (const ref of fileRefs(project)) {
    const src = path.resolve(ref.obj.mediaPath);
    let inPkg = byPath.get(src);
    if (!inPkg) {
      if (!(await exists(src))) {
        missing.push(ref.obj.fileName || path.basename(src));
        continue; // on garde le chemin d'origine : le fichier pourra être relié plus tard
      }
      const base = safeName(ref.name || path.basename(src));
      let candidate = `${ref.dir}/${base}`;
      for (let i = 2; used.has(candidate.toLowerCase()); i++) candidate = `${ref.dir}/${i}-${base}`;
      used.add(candidate.toLowerCase());
      inPkg = candidate;
      byPath.set(src, inPkg);
      // Les vidéos sont déjà compressées : on les range sans recompresser (plus rapide).
      zip.addFile(src, inPkg, { compress: ref.dir === 'fonts' });
    }
    ref.obj.mediaPath = PKG + inPkg;
  }
  const manifest = { format: FORMAT, version: 1, app: appVersion, saved: new Date().toISOString(), files: byPath.size };
  zip.addBuffer(Buffer.from(JSON.stringify(manifest, null, 1)), 'manifest.json');
  zip.addBuffer(Buffer.from(JSON.stringify(project, null, 1)), 'project.json');
  zip.end();

  // Écriture dans un fichier temporaire puis remplacement : un enregistrement interrompu n'abîme pas l'ancien paquet.
  const tmp = `${target}.tmp-${process.pid}`;
  await new Promise((resolve, reject) => {
    const out = fs.createWriteStream(tmp);
    zip.outputStream.pipe(out).on('close', resolve).on('error', reject);
    zip.outputStream.on('error', reject);
  });
  await fsp.rename(tmp, target).catch(async (e) => {
    await fsp.rm(tmp, { force: true });
    throw e;
  });
  return { missing, files: byPath.size };
}

function openZip(file) {
  return new Promise((resolve, reject) => yauzl.open(file, { lazyEntries: true, autoClose: false }, (e, z) => (e ? reject(e) : resolve(z))));
}

/** Extrait le paquet dans le dossier de travail de l'application et renvoie le projet avec des chemins absolus. */
async function extractPackage(file, cacheRoot) {
  const key = crypto.createHash('sha1').update(path.resolve(file)).digest('hex').slice(0, 16);
  const dir = path.join(cacheRoot, key);
  await fsp.rm(dir, { recursive: true, force: true });
  await fsp.mkdir(dir, { recursive: true });
  const zip = await openZip(file);
  let projectJson = null;
  let manifest = null;
  try {
    await new Promise((resolve, reject) => {
      zip.on('error', reject);
      zip.on('end', resolve);
      zip.on('entry', (entry) => {
        const name = entry.fileName;
        if (/\/$/.test(name)) return zip.readEntry();
        const dest = path.resolve(dir, name);
        // Protection : aucun fichier ne doit sortir du dossier d'extraction.
        if (!dest.startsWith(dir + path.sep)) return reject(new Error(`Chemin invalide dans le paquet : ${name}`));
        zip.openReadStream(entry, async (err, stream) => {
          if (err) return reject(err);
          try {
            if (name === 'project.json' || name === 'manifest.json') {
              const chunks = [];
              for await (const c of stream) chunks.push(c);
              const text = Buffer.concat(chunks).toString('utf8');
              if (name === 'project.json') projectJson = text;
              else manifest = JSON.parse(text);
            } else {
              await fsp.mkdir(path.dirname(dest), { recursive: true });
              await new Promise((res, rej) => stream.pipe(fs.createWriteStream(dest)).on('close', res).on('error', rej));
            }
            zip.readEntry();
          } catch (e) {
            reject(e);
          }
        });
      });
      zip.readEntry();
    });
  } finally {
    zip.close();
  }
  if (!projectJson) throw new Error('Paquet incomplet : project.json absent');
  const project = JSON.parse(projectJson);
  for (const ref of fileRefs(project)) {
    const p = ref.obj.mediaPath;
    if (typeof p === 'string' && p.startsWith(PKG)) ref.obj.mediaPath = path.join(dir, ...p.slice(PKG.length).split('/'));
  }
  return { project, manifest, dir };
}

async function isZip(file) {
  const fh = await fsp.open(file, 'r');
  try {
    const b = Buffer.alloc(4);
    await fh.read(b, 0, 4, 0);
    return b[0] === 0x50 && b[1] === 0x4b;
  } finally {
    await fh.close();
  }
}

/** Ouvre un .incruste (paquet zip ou ancien JSON) et liste les fichiers introuvables sur cet ordinateur. */
async function openPackage(file, cacheRoot) {
  let project;
  let packaged = false;
  if (await isZip(file)) {
    project = (await extractPackage(file, cacheRoot)).project;
    packaged = true;
  } else project = JSON.parse(await fsp.readFile(file, 'utf8'));
  const missing = [];
  for (const ref of fileRefs(project)) if (!(await exists(ref.obj.mediaPath))) missing.push(ref.obj.fileName || path.basename(ref.obj.mediaPath));
  return { json: JSON.stringify(project), missing: [...new Set(missing)], packaged };
}

module.exports = { savePackage, openPackage, fileRefs };
