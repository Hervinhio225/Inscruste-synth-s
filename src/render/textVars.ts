// Variables de la logique visuelle utilisables dans les textes : « Score : {{score}} ».
let vars: Record<string, string> = {};
let version = 0;

export function setTextVars(v: Record<string, string>) {
  vars = v;
  version++;
}

export function textVarsVersion() {
  return version;
}

export function getTextVars() {
  return vars;
}

const RE = /\{\{\s*([^{}]+?)\s*\}\}/g;

export function interpolate(s: string): string {
  if (!s.includes('{{')) return s;
  return s.replace(RE, (m, name: string) => (name in vars ? vars[name] : m));
}
