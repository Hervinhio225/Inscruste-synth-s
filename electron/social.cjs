// Connecteur Facebook (réel) : commentaires et réactions du direct d'une Page.
// Flux temps réel (Server-Sent Events) sur streaming-graph.facebook.com, avec repli
// sur une lecture toutes les 3 secondes si le flux est refusé.
// Doc : https://developers.facebook.com/documentation/live-video-api/interact-with-viewers
const GRAPH = 'https://graph.facebook.com';
const STREAM = 'https://streaming-graph.facebook.com';

const sessions = new Map();

async function graph(pathAndQuery, token) {
  const sep = pathAndQuery.includes('?') ? '&' : '?';
  const res = await fetch(`${GRAPH}/${pathAndQuery}${sep}access_token=${encodeURIComponent(token)}`);
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw new Error((json.error && json.error.message) || `Erreur ${res.status}`);
  return json;
}

/** Vérifie le jeton et trouve le direct en cours de la Page. */
async function test({ pageId, token }) {
  if (!token) throw new Error("Jeton d'accès manquant");
  const page = await graph(`${encodeURIComponent(pageId || 'me')}?fields=id,name`, token);
  const lives = await graph(`${page.id}/live_videos?broadcast_status=${encodeURIComponent('["LIVE"]')}&fields=id,title,status`, token).catch(() => ({ data: [] }));
  return { page: page.name, pageId: page.id, lives: (lives.data || []).map((l) => ({ id: l.id, title: l.title || '(sans titre)' })) };
}

async function resolveLive({ liveId, pageId, token }) {
  if (liveId) return liveId;
  const r = await test({ pageId, token });
  if (!r.lives.length) throw new Error(`Aucun direct en cours sur la Page « ${r.page} »`);
  return r.lives[0].id;
}

/** Lit un flux SSE et appelle onData pour chaque objet JSON reçu. */
async function readSse(url, signal, onData) {
  const res = await fetch(url, { signal, headers: { Accept: 'text/event-stream' } });
  if (!res.ok || !res.body) {
    const t = await res.text().catch(() => '');
    throw new Error(`Flux refusé (${res.status}) ${t.slice(0, 200)}`);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      try {
        onData(JSON.parse(line.slice(5).trim()));
      } catch {
        /* ligne incomplète */
      }
    }
  }
}

function toComment(c) {
  const name = (c.from && c.from.name) || 'Anonyme';
  const parts = name.split(/\s+/);
  return {
    id: c.id,
    author: name,
    authorId: (c.from && c.from.id) || '',
    text: c.message || '',
    initials: ((parts[0] || '')[0] || '').toUpperCase() + ((parts[1] || '')[0] || '').toUpperCase(),
    color: '#3f8cff',
    platform: 'facebook',
    time: c.created_time ? Date.parse(c.created_time) : Date.now(),
    simulated: false,
  };
}

const EMOJI = { LIKE: '👍', LOVE: '❤️', HAHA: '😂', WOW: '😮', SAD: '😢', ANGRY: '😡', CARE: '🤗' };

/** Démarre la réception. `send(event)` reçoit { type: 'status' | 'comment' | 'reaction' | 'error', … }. */
function start(id, opts, send) {
  stop(id);
  const ctrl = new AbortController();
  sessions.set(id, ctrl);
  (async () => {
    try {
      const live = await resolveLive(opts);
      send({ type: 'status', text: `Connecté au direct ${live}` });
      const tok = encodeURIComponent(opts.token);
      if (opts.kind === 'reactions') {
        const total = {};
        const url = `${STREAM}/${live}/live_reactions?access_token=${tok}&fields=reaction_stream`;
        await readSse(url, ctrl.signal, (d) => {
          for (const r of d.reaction_stream || []) {
            const type = String(r.key || '').toLowerCase();
            total[type] = (total[type] || 0) + (r.value || 0);
            total.all = (total.all || 0) + (r.value || 0);
            send({ type: 'reaction', data: { type, emoji: EMOJI[r.key] || '👍', total: { ...total }, simulated: false } });
          }
        });
      } else {
        const seen = new Set();
        const url = `${STREAM}/${live}/live_comments?access_token=${tok}&comment_rate=ten_per_second&fields=from{name,id},message,created_time`;
        try {
          await readSse(url, ctrl.signal, (c) => {
            if (seen.has(c.id)) return;
            seen.add(c.id);
            send({ type: 'comment', data: toComment(c) });
          });
        } catch (e) {
          if (ctrl.signal.aborted) return;
          // Repli : lecture régulière des commentaires.
          send({ type: 'status', text: `Flux indisponible, lecture toutes les 3 s (${e.message})` });
          while (!ctrl.signal.aborted) {
            const r = await graph(`${live}/comments?filter=stream&order=reverse_chronological&limit=25&fields=id,from{name,id},message,created_time`, opts.token);
            for (const c of (r.data || []).reverse()) {
              if (seen.has(c.id)) continue;
              seen.add(c.id);
              send({ type: 'comment', data: toComment(c) });
            }
            await new Promise((res) => setTimeout(res, 3000));
          }
        }
      }
      if (!ctrl.signal.aborted) send({ type: 'status', text: 'Direct terminé' });
    } catch (e) {
      if (!ctrl.signal.aborted) send({ type: 'error', text: String(e.message || e) });
    }
  })();
}

function stop(id) {
  const c = sessions.get(id);
  if (c) c.abort();
  sessions.delete(id);
}

function stopAll() {
  for (const id of [...sessions.keys()]) stop(id);
}

module.exports = { test, start, stop, stopAll };
