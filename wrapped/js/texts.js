// Every word in the film lives in texts.txt. This reads that file and fills in the {numbers}.
const LINE = /^(?:\[[^\]]*\]\s*)?([^=]+?)\s*=\s?(.*)$/;

// A one- or two-letter word never ends a line in Polish typography.
const glue = (s) => s.replace(/(^|[\s„(])([aiouwz]|na|do|ze|we|po|od|za|że)\s+(?=\S)/giu, "$1$2 ");

export function parseTexts(source) {
  const lines = new Map();
  for (const raw of source.replace(/^﻿/, "").split(/\r?\n/)) {
    const row = raw.trim();
    if (!row || row.startsWith("#")) continue;
    const m = LINE.exec(row);
    if (m) lines.set(m[1].trim(), m[2].trim());
    else console.warn("texts.txt: skipped a line without “=”:", row);
  }
  const T = (key, values = {}) => {
    if (!lines.has(key)) { console.warn(`texts.txt: “${key}” is missing, so nothing is shown there`); return ""; }
    return glue(lines.get(key).replace(/\{([^}]+)\}/g, (all, name) => {
      if (name.trim() in values) return values[name.trim()];
      console.warn(`texts.txt: “${key}” has no value called ${all}`);
      return all;
    }));
  };
  T.has = (key) => lines.has(key);
  // Whether every value the line asks for exists today: a value that is null has stopped being true.
  T.holds = (key, values) => [...(lines.get(key) ?? "").matchAll(/\{([^}]+)\}/g)].every(([, name]) => values[name.trim()] !== null);
  T.letters = () => [...new Set([...lines.values()].join(""))].join("");
  return T;
}

export async function loadTexts() {
  const response = await fetch("texts.txt", { cache: "no-store" });
  if (!response.ok) throw new Error(`Cannot load texts (${response.status})`);
  return parseTexts(await response.text());
}
