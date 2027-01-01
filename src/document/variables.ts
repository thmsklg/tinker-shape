import { newId } from './factory';
import { findFeature } from './features';
import { mapBodies } from './operations';
import { clean } from './transform';
import type { Doc, Feature, SketchFeature, Variable, VariableType } from './types';

/**
 * Numbers with a name, and the formulas that use them. A formula is kept beside the number it gives,
 * so everything else can go on working with plain numbers.
 */

const NAME = /^[\p{L}_][\p{L}\p{N}_]*$/u;
const TOKEN = /\s*(?:(\d+(?:[.,]\d+)?|[.,]\d+)|#?([\p{L}_][\p{L}\p{N}_]*)|([-+*/()^−–×÷]))/uy;
const SIGNS: Record<string, string> = { '−': '-', '–': '-', '×': '*', '÷': '/' };
const UNITS = new Set(['mm']);

type Token = { number: number } | { name: string } | { sign: string };

function tokens(text: string): Token[] {
  const found: Token[] = [];
  const end = text.trimEnd().length;
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < end) {
    const at = TOKEN.lastIndex;
    const match = TOKEN.exec(text);
    if (!match) throw new Error(`“${text.slice(at).trim()}” cannot be read as a formula`);
    const [, number, name, sign] = match;
    if (number) found.push({ number: Number(number.replace(',', '.')) });
    else if (name) found.push({ name });
    else found.push({ sign: SIGNS[sign] ?? sign });
  }
  return found;
}

/** What a formula gives. `valueOf` looks up names. */
export function calculated(text: string, valueOf: (name: string) => number): number {
  const list = tokens(text);
  let at = 0;
  const isNext = (...signs: string[]) => {
    const token = list[at];
    return !!token && 'sign' in token && signs.includes(token.sign);
  };
  const sign = () => (list[at++] as { sign: string }).sign;
  const unfinished = () => new Error(`“${text.trim()}” is not a complete formula`);

  const single = (): number => {
    const token = list[at++];
    if (!token) throw unfinished();
    if ('number' in token) {
      const unit = list[at];
      if (unit && 'name' in unit && UNITS.has(unit.name)) at++;
      return token.number;
    }
    if ('name' in token) return valueOf(token.name);
    if (token.sign !== '(') throw unfinished();
    const value = sum();
    if (!isNext(')')) throw unfinished();
    at++;
    return value;
  };
  const signed = (): number => {
    if (isNext('-', '+')) return sign() === '-' ? -signed() : signed();
    const base = single();
    if (!isNext('^')) return base;
    at++;
    return base ** signed();
  };
  const product = (): number => {
    let value = signed();
    while (isNext('*', '/')) value = sign() === '*' ? value * signed() : value / signed();
    return value;
  };
  const sum = (): number => {
    let value = product();
    while (isNext('+', '-')) value = sign() === '+' ? value + product() : value - product();
    return value;
  };
  const result = sum();
  if (at < list.length) throw unfinished();
  if (!Number.isFinite(result)) throw new Error(`“${text.trim()}” has no result`);
  return clean(result);
}

const variablesOf = (doc: Doc): Variable[] => doc.variables ?? [];

/** Looks up variables by name. Each may use the others, but not itself. */
function lookup(doc: Doc): (name: string) => number {
  const known = new Map<string, number>();
  const open = new Set<string>();
  const valueOf = (name: string): number => {
    const value = known.get(name);
    if (value !== undefined) return value;
    const variable = variablesOf(doc).find((v) => v.name === name);
    if (!variable) throw new Error(`there is no variable called ${name}`);
    if (open.has(name)) throw new Error(`${name} would depend on itself`);
    open.add(name);
    const result = calculated(variable.text, valueOf);
    open.delete(name);
    known.set(name, result);
    return result;
  };
  return valueOf;
}

/** What a variable is worth now, or why it is worth nothing. */
export function variableValue(doc: Doc, name: string): number | string {
  try {
    return lookup(doc)(name);
  } catch (error) {
    return (error as Error).message;
  }
}

/** The number in a text that is nothing but one. */
export function plainNumber(text: string): number | undefined {
  const typed = Number(text.trim().replace(/[−–]/g, '-').replace(',', '.'));
  return text.trim() && Number.isFinite(typed) ? typed : undefined;
}

// ---- where a formula belongs --------------------------------------------------

/** Changed together with where the body stands, which is not always what is stored. */
const OF_BODY = new Set(['size', 'position', 'rotation']);
const MORE_THAN_0 = new Set(['size', 'depth', 'thickness', 'amount', 'count', 'rules']);

/** The entry of a list with an id, or else by its position. */
const entry = (holder: unknown, key: string): string | number =>
  Array.isArray(holder) && !/^\d+$/.test(key) ? holder.findIndex((v) => v?.id === key) : key;

/** The number at a path such as `repeat.rows.0.distance`. Entries with an id are given by that. */
function numberAt(feature: Feature | undefined, path: string): number | undefined {
  const value = path.split('.').reduce<unknown>(
    (holder, key) => (holder as Record<string | number, unknown> | undefined)?.[entry(holder, key)], feature,
  );
  return typeof value === 'number' ? value : undefined;
}

function replacedAt<T>(holder: T, [key, ...rest]: string[], value: number): T {
  const at = entry(holder, key);
  const inner = (holder as Record<string | number, unknown>)[at];
  const next = rest.length ? replacedAt(inner, rest, value) : value;
  if (Array.isArray(holder)) return holder.with(Number(at), next) as T;
  return { ...holder, [at]: next };
}

const changed = (doc: Doc, id: string, change: (feature: Feature) => Feature): Doc => ({
  ...doc, features: doc.features.map((f) => (f.id === id ? change(f) : f)),
});

function withNumber(doc: Doc, id: string, path: string, value: number): Doc {
  const keys = path.split('.');
  // An angle that turns the other way is stored as a negative one, and shown without the sign.
  const sign = keys[0] === 'rules' && numberAt(findFeature(doc, id), path)! < 0 ? -1 : 1;
  const set = <T>(holder: T) => replacedAt(holder, keys, sign * value);
  return OF_BODY.has(keys[0]) ? mapBodies([id], set)(doc) : changed(doc, id, set);
}

/** Puts a formula where a number is; one that is only a number takes the formula's place. */
export function withFormula(doc: Doc, id: string, path: string, text: string): Doc {
  const number = plainNumber(text);
  const noted = changed(doc, id, (feature) => {
    const { [path]: old, ...others } = feature.formulas ?? {};
    const formulas = number === undefined ? { ...others, [path]: text.trim() } : others;
    return { ...feature, formulas: Object.keys(formulas).length ? formulas : undefined };
  });
  if (number === undefined) return noted;
  checkLimit(path, number, text);
  return withNumber(noted, id, path, number);
}

function checkLimit(path: string, value: number, text: string): void {
  const [first, ...others] = path.split('.');
  const isLimited = MORE_THAN_0.has(first) || others.at(-1) === 'count';
  if (isLimited && value <= 0) throw new Error(`“${text.trim()}” is ${value}, but it has to be more than 0`);
}

/** A change to numbers that formulas give, without them: whatever was set by hand since stays. */
function withoutOverruled(doc: Doc, before: Doc | undefined): Doc {
  let features = doc.features;
  for (const feature of doc.features) {
    if (!feature.formulas) continue;
    const old = before && findFeature(before, feature.id);
    const kept = Object.entries(feature.formulas).filter(([path, text]) => {
      const now = numberAt(findFeature(doc, feature.id), path);
      if (now === undefined) return false;
      return old?.formulas?.[path] !== text || numberAt(old, path) === now;
    });
    if (kept.length === Object.keys(feature.formulas).length) continue;
    const formulas = kept.length ? Object.fromEntries(kept) : undefined;
    features = features.map((f) => (f.id === feature.id ? { ...f, formulas } : f));
  }
  return features === doc.features ? doc : { ...doc, features };
}

export interface Calculated {
  doc: Doc;
  /** Sketches with other dimensions than they are drawn with, and which ones. */
  sketches: Map<string, string[]>;
}

/**
 * Works out every formula. `strict` refuses a change that leaves one without a result; otherwise
 * that number stays as it was.
 */
export function withCalculations(doc: Doc, before?: Doc, strict = true): Calculated {
  const sketches = new Map<string, string[]>();
  if (!doc.variables?.length && !doc.features.some((f) => f.formulas)) return { doc, sketches };
  let result = withoutOverruled(doc, before);
  const valueOf = lookup(result);
  if (strict) variablesOf(result).forEach((v) => valueOf(v.name));
  for (const { id, kind, formulas } of result.features) {
    for (const [path, text] of Object.entries(formulas ?? {})) {
      try {
        const value = calculated(text, valueOf);
        const isCount = path.endsWith('count');
        const next = isCount ? Math.round(value) : value;
        checkLimit(path, next, text);
        const now = numberAt(findFeature(result, id), path)!;
        if (clean((kind === 'sketch' ? Math.abs(now) : now) - next) === 0) continue;
        result = withNumber(result, id, path, next);
        if (kind === 'sketch') sketches.set(id, [...(sketches.get(id) ?? []), path.split('.')[1]]);
      } catch (error) {
        if (strict) throw error;
      }
    }
  }
  return { doc: result, sketches };
}

// ---- the list of variables ----------------------------------------------------

const uses = (text: string, name: string) => tokens(text).some((t) => 'name' in t && t.name === name);

const isUsed = (text: string, name: string): boolean => {
  try {
    return uses(text, name);
  } catch {
    return false;
  }
};

const FIRST_NAME = 'size';
const FIRST_TEXT = '10';

/** What is written after a variable's number. */
export const UNIT_OF: Record<VariableType, string> = { length: ' mm', angle: '°', number: '' };

export function withNewVariable(doc: Doc, typed?: string): Doc {
  const taken = new Set(variablesOf(doc).map((v) => v.name));
  let name = FIRST_NAME;
  for (let i = 2; taken.has(name); i++) name = `${FIRST_NAME}${i}`;
  const id = newId();
  const next = { ...doc, variables: [...variablesOf(doc), { id, name, text: FIRST_TEXT }] };
  return typed === undefined ? next : withVariableName(next, id, typed);
}

export const withVariable = (doc: Doc, id: string, patch: Partial<Omit<Variable, 'id' | 'name'>>): Doc => ({
  ...doc, variables: variablesOf(doc).map((v) => (v.id === id ? { ...v, ...patch } : v)),
});

export const withVariableText = (doc: Doc, id: string, text: string): Doc => withVariable(doc, id, { text: text.trim() });

/** Renames a variable everywhere it is used. */
export function withVariableName(doc: Doc, id: string, typed: string): Doc {
  const name = typed.trim().replace(/^#/, '');
  const old = variablesOf(doc).find((v) => v.id === id);
  if (!old || old.name === name) return doc;
  if (!NAME.test(name)) throw new Error('a name has only letters, digits and _, and starts with a letter');
  if (UNITS.has(name)) throw new Error(`${name} is a unit already`);
  if (variablesOf(doc).some((v) => v.name === name)) throw new Error(`there is a variable called ${name} already`);
  const renamed = (text: string) =>
    text.replace(/[\p{L}_][\p{L}\p{N}_]*/gu, (word) => (word === old.name ? name : word));
  return {
    ...doc,
    variables: variablesOf(doc).map((v) => (v.id === id ? { ...v, name } : { ...v, text: renamed(v.text) })),
    features: doc.features.map((f) =>
      f.formulas
        ? { ...f, formulas: Object.fromEntries(Object.entries(f.formulas).map(([path, text]) => [path, renamed(text)])) }
        : f,
    ),
  };
}

export function withoutVariable(doc: Doc, id: string): Doc {
  const gone = variablesOf(doc).find((v) => v.id === id);
  if (!gone) return doc;
  const others = variablesOf(doc).filter((v) => v !== gone);
  const user =
    others.find((v) => isUsed(v.text, gone.name)) ??
    doc.features.find((f) => Object.values(f.formulas ?? {}).some((text) => isUsed(text, gone.name)));
  if (user) throw new Error(`${user.name} uses it`);
  return { ...doc, variables: others.length ? others : undefined };
}

/** The formula that gives a dimension of a sketch. */
export const ruleFormula = (sketch: SketchFeature, ruleId: string) => sketch.formulas?.[rulePath(ruleId)];
export const rulePath = (ruleId: string) => `rules.${ruleId}.value`;
