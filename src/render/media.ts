import type { MediaFields } from '../model/types';

// Les fichiers vidéo et son restent sur le disque : l'application les sert par son serveur local,
// ce qui permet aussi à OBS / vMix de les lire depuis la page de sortie.
let base = '';

export function setMediaBase(b: string) {
  base = b.replace(/\/$/, '');
}

export function mediaUrl(m: Pick<MediaFields, 'mediaPath' | 'src'>): string {
  if (m.mediaPath && base) return `${base}/media?p=${encodeURIComponent(m.mediaPath)}`;
  return m.src ?? '';
}

export const VIDEO_EXT = /\.(webm|mp4|m4v|mov|ogv)$/i;
export const AUDIO_EXT = /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus)$/i;
