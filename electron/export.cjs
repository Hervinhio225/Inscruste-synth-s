// Exports : images (PNG, JPEG, séquence PNG) écrites directement, vidéos encodées par FFmpeg
// (WebM avec transparence, MP4, ProRes 4444, GIF). Les images arrivent de l'interface une par une
// en RGBA brut et sont envoyées dans l'entrée de FFmpeg.
const { spawn } = require('child_process');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');

/** FFmpeg fourni avec l'application (ffmpeg-static), sinon celui installé sur l'ordinateur. */
function ffmpegPath() {
  try {
    let p = require('ffmpeg-static');
    // Dans l'application installée, le binaire est sorti de l'archive asar.
    if (p) p = p.replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);
    if (p && fs.existsSync(p)) return p;
  } catch {
    /* pas fourni */
  }
  return 'ffmpeg';
}

function checkFfmpeg() {
  return new Promise((resolve) => {
    const bin = ffmpegPath();
    let out = '';
    let p;
    try {
      p = spawn(bin, ['-hide_banner', '-version']);
    } catch {
      return resolve({ ok: false, path: bin });
    }
    p.stdout.on('data', (d) => (out += d));
    p.on('error', () => resolve({ ok: false, path: bin }));
    p.on('close', (code) => resolve({ ok: code === 0, path: bin, version: (out.split('\n')[0] || '').replace(/^ffmpeg version /, '').split(' ')[0] }));
  });
}

const VIDEO = {
  webm: {
    v: ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '28', '-deadline', 'good', '-cpu-used', '4', '-row-mt', '1', '-auto-alt-ref', '0'],
    a: ['-c:a', 'libopus', '-b:a', '160k'],
    vf: 'scale=out_color_matrix=bt709',
  },
  mp4: {
    v: ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '17', '-preset', 'medium', '-movflags', '+faststart', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'],
    a: ['-c:a', 'aac', '-b:a', '192k'],
    vf: 'scale=out_color_matrix=bt709:out_range=tv',
  },
  prores: {
    // ProRes 4444 avec couche alpha : le format de référence pour les logiciels de montage et les serveurs de diffusion.
    v: ['-c:v', 'prores_ks', '-profile:v', '4', '-pix_fmt', 'yuva444p10le', '-alpha_bits', '16', '-vendor', 'apl0', '-qscale:v', '9'],
    a: ['-c:a', 'pcm_s16le'],
    vf: 'scale=out_color_matrix=bt709',
  },
  gif: {
    v: [],
    a: null,
    // Palette calculée sur toute l'animation, avec une couleur réservée à la transparence.
    vf: 'split[g1][g2];[g1]palettegen=reserve_transparent=1:stats_mode=full[pal];[g2][pal]paletteuse=alpha_threshold=128:dither=sierra2_4a',
  },
};

const jobs = new Map();
let nextId = 1;

/**
 * Démarre un encodage.
 * opts: { format, file, width, height, fps, duration (s), audio: [{ path, delay (s), volume (0..1), loop }] }
 */
async function startVideo(opts) {
  const fmt = VIDEO[opts.format];
  if (!fmt) throw new Error(`Format inconnu : ${opts.format}`);
  const bin = ffmpegPath();
  const args = ['-hide_banner', '-y', '-loglevel', 'error'];
  args.push('-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${opts.width}x${opts.height}`, '-r', String(opts.fps), '-i', 'pipe:0');
  const audio = fmt.a ? (opts.audio || []).filter((a) => a.path && fs.existsSync(a.path)) : [];
  for (const a of audio) {
    if (a.loop) args.push('-stream_loop', '-1');
    args.push('-i', a.path);
  }
  const graph = [`[0:v]${fmt.vf}[vout]`];
  if (audio.length) {
    audio.forEach((a, i) => {
      const parts = ['aresample=48000', 'aformat=channel_layouts=stereo'];
      // Son commencé avant le début de l'export : on coupe le début.
      if (a.delay < 0) parts.push(`atrim=start=${(-a.delay).toFixed(3)}`, 'asetpts=PTS-STARTPTS');
      parts.push(`volume=${a.volume.toFixed(3)}`);
      if (a.delay > 0) parts.push(`adelay=delays=${Math.round(a.delay * 1000)}:all=1`);
      graph.push(`[${i + 1}:a]${parts.join(',')}[a${i}]`);
    });
    const ins = audio.map((_, i) => `[a${i}]`).join('');
    const mix = audio.length > 1 ? `amix=inputs=${audio.length}:normalize=0:duration=longest,` : '';
    graph.push(`${ins}${mix}atrim=0:${opts.duration.toFixed(3)}[aout]`);
  }
  args.push('-filter_complex', graph.join(';'), '-map', '[vout]');
  if (audio.length) args.push('-map', '[aout]', ...fmt.a);
  args.push(...fmt.v);
  if (opts.format === 'gif') args.push('-loop', '0');
  args.push('-t', opts.duration.toFixed(3), opts.file);

  const proc = spawn(bin, args, { stdio: ['pipe', 'ignore', 'pipe'] });
  const job = { proc, file: opts.file, err: '', exited: null, failed: null };
  proc.stderr.on('data', (d) => {
    job.err = (job.err + d).slice(-4000);
  });
  job.done = new Promise((resolve) => {
    proc.on('error', (e) => {
      job.failed = e.code === 'ENOENT' ? 'FFmpeg est introuvable sur cet ordinateur' : String(e.message || e);
      resolve(-1);
    });
    proc.on('close', (code) => {
      job.exited = code;
      resolve(code);
    });
  });
  proc.stdin.on('error', () => undefined); // l'erreur réelle est lue dans la sortie de FFmpeg
  const id = nextId++;
  jobs.set(id, job);
  return id;
}

function writeFrame(id, buf) {
  const job = jobs.get(id);
  if (!job) return Promise.resolve({ ok: false, error: 'Export introuvable' });
  if (job.exited != null || job.failed) return Promise.resolve({ ok: false, error: job.failed || job.err.trim() || `FFmpeg s'est arrêté (${job.exited})` });
  return new Promise((resolve) => {
    const ok = job.proc.stdin.write(Buffer.from(buf));
    if (ok) resolve({ ok: true });
    else job.proc.stdin.once('drain', () => resolve({ ok: true }));
  });
}

async function finishVideo(id) {
  const job = jobs.get(id);
  if (!job) return { ok: false, error: 'Export introuvable' };
  job.proc.stdin.end();
  const code = await job.done;
  jobs.delete(id);
  if (code !== 0) return { ok: false, error: job.failed || job.err.trim() || `FFmpeg a échoué (${code})` };
  const st = await fsp.stat(job.file).catch(() => null);
  return { ok: !!st, file: job.file, bytes: st ? st.size : 0 };
}

async function cancelVideo(id) {
  const job = jobs.get(id);
  if (!job) return;
  jobs.delete(id);
  job.proc.kill('SIGKILL');
  await job.done;
  await fsp.rm(job.file, { force: true });
}

async function writeFile(file, buf) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  await fsp.writeFile(file, Buffer.from(buf));
  return true;
}

function cancelAll() {
  for (const id of [...jobs.keys()]) cancelVideo(id);
}

module.exports = { checkFfmpeg, startVideo, writeFrame, finishVideo, cancelVideo, writeFile, cancelAll };
