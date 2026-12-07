// Générateur de faux commentaires et réactions pour tester la logique hors antenne.

export interface SocialComment {
  id: string;
  author: string;
  authorId: string;
  text: string;
  initials: string;
  color: string;
  platform: 'facebook';
  time: number;
  simulated: boolean;
}

export interface SocialReaction {
  type: string;
  emoji: string;
  total: Record<string, number>;
  simulated: boolean;
}

const FIRST = ['Aïcha', 'Yao', 'Mariam', 'Kouassi', 'Fatou', 'Didier', 'Awa', 'Serge', 'Nadia', 'Ibrahim', 'Clarisse', 'Moussa', 'Léa', 'Junior', 'Grâce', 'Hervé', 'Salimata', 'Arnaud', 'Chantal', 'Ousmane', 'Inès', 'Patrick', 'Bintou', 'Kevin'];
const LAST = ['Koné', 'Kouadio', 'Traoré', 'N’Guessan', 'Diallo', 'Bamba', 'Yao', 'Coulibaly', 'Touré', 'Ouattara', 'Konan', 'Diabaté', 'Martin', 'Brou', 'Aka', 'Sangaré'];
const COLORS = ['#ff6a3d', '#3f8cff', '#2fd27c', '#8f6bff', '#f3a530', '#29c3c9', '#ff4f8b', '#b38b59'];

const NORMAL = [
  'Bonsoir à toute l’équipe !',
  'Très bonne émission ce soir 👏',
  'Salut depuis Abidjan 🇨🇮',
  'On vous suit depuis Bouaké !',
  'Question pour l’invitée : quand sortent les résultats ?',
  'Bravo pour le reportage',
  'Le son est un peu faible',
  'Merci pour ces explications claires',
  '🔥🔥🔥',
  'Je suis d’accord avec Madame Koné',
  'Vous pouvez répéter le numéro ?',
  'Bonne soirée à tous 🙏',
  'C’est quand la prochaine émission ?',
  'Top !',
  'Salut la famille 👋',
  'Merci de parler de ce sujet',
];

const EDGE = [
  // texte très long
  'Je voulais simplement dire que cette émission est vraiment excellente, que je la regarde chaque semaine avec toute ma famille depuis le début de la saison, et que j’aimerais beaucoup que vous invitiez des spécialistes de l’éducation pour parler de la rentrée scolaire et des examens de fin d’année qui inquiètent beaucoup de parents ici.',
  // langues variées
  'Great show, greetings from Accra!',
  '¡Saludos desde Madrid!',
  'Akwaba à tous les invités',
  'مرحبا من الدار البيضاء',
  'I ni sogoma 🙏',
  // injures à filtrer (mots de la liste noire de démonstration)
  'Cette émission c’est de l’arnaque',
  'Vous êtes nuls, imbéciles',
  'SPAM gagnez 1000 € ici www.exemple.test',
  // emojis seuls
  '😂😂😂😂😂😂😂😂😂😂',
  '',
];

const REACTIONS: [string, string][] = [
  ['like', '👍'],
  ['love', '❤️'],
  ['haha', '😂'],
  ['wow', '😮'],
  ['sad', '😢'],
  ['care', '🤗'],
];

let seq = 0;

function pick<T>(a: T[]) {
  return a[Math.floor(Math.random() * a.length)];
}

export function makeComment(edge: boolean, override?: Partial<SocialComment>): SocialComment {
  const first = pick(FIRST);
  const last = pick(LAST);
  const author = override?.author ?? `${first} ${last}`;
  const parts = author.split(/\s+/);
  return {
    id: `sim-${Date.now()}-${++seq}`,
    author,
    authorId: `u-${author.toLowerCase().replace(/[^a-z]/g, '')}`,
    text: override?.text ?? (edge && Math.random() < 0.3 ? pick(EDGE) : pick(NORMAL)),
    initials: ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase(),
    color: COLORS[Math.abs([...author].reduce((h, c) => h * 31 + c.charCodeAt(0), 7)) % COLORS.length],
    platform: 'facebook',
    time: Date.now(),
    simulated: true,
  };
}

/** Délai avant le prochain commentaire simulé, en millisecondes. */
export function nextDelay(rate: string) {
  const base = rate === 'calm' ? 6000 : rate === 'flood' ? 250 : 2000;
  return base * (0.4 + Math.random() * 1.2);
}

export function makeReaction(total: Record<string, number>): SocialReaction {
  // Les « j'aime » et « j'adore » dominent, comme en vrai.
  const r = Math.random();
  const [type, emoji] = r < 0.5 ? REACTIONS[0] : r < 0.8 ? REACTIONS[1] : pick(REACTIONS);
  total[type] = (total[type] ?? 0) + 1;
  total.all = (total.all ?? 0) + 1;
  return { type, emoji, total: { ...total }, simulated: true };
}

export const REACTION_EMOJI: Record<string, string> = Object.fromEntries(REACTIONS);
