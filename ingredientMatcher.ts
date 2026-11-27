import ingredientsDatabase from './data/skincoda_5_pol-8.json';


export type Ingredient = {
    nazwa: string;
    ocena: number | null;
    opis: string;
    wystepowanie: string | null;
    alergennosc: number;
};

export type MatchedIngredient = {
    scannedName: string;
    ingredient: Ingredient | null;
};

const database = ingredientsDatabase as Ingredient[];

const normalizeName = (value: string): string =>
    value
        .toUpperCase()
        .replace(/\u00a0/g, ' ')
        .replace(/[‘’]/g, "'")
        .replace(/\s*,\s*/g, ',')
        .replace(/\s+/g, ' ')
        .replace(/\.$/, '')
        .trim();

const ingredientMap = new Map<string, Ingredient>();
for (const ingredient of database) {
    ingredientMap.set(normalizeName(ingredient.nazwa), ingredient);
}

const namesByLength = new Map<number, string[]>();
let maxWords = 1;
for (const name of ingredientMap.keys()) {
    const names = namesByLength.get(name.length) ?? [];
    names.push(name);
    namesByLength.set(name.length, names);
    maxWords = Math.max(maxWords, name.split(/\s+/).length);
}
maxWords = Math.min(maxWords + 1, 14);

function oneEditApart(a: string, b: string): boolean {
    if (a === b || Math.abs(a.length - b.length) > 1) return false;

    let i = 0;
    let j = 0;
    let edits = 0;

    while (i < a.length && j < b.length) {
        if (a[i] === b[j]) {
            i++;
            j++;
        } else {
            edits++;
            if (edits > 1) return false;
            if (a.length > b.length) i++;
            else if (a.length < b.length) j++;
            else { i++; j++; }
        }
    }

    return edits + (a.length - i) + (b.length - j) === 1;
}

const fuzzyCache = new Map<string, Ingredient | null>();

function findFuzzy(value: string): Ingredient | null {
    const normalized = normalizeName(value);
    if (normalized.length < 5 || normalized.length > 90) return null;
    if (fuzzyCache.has(normalized)) return fuzzyCache.get(normalized) ?? null;

    let found: Ingredient | null = null;
    for (let length = normalized.length - 1; length <= normalized.length + 1; length++) {
        for (const candidate of namesByLength.get(length) ?? []) {
            if (!oneEditApart(normalized, candidate)) continue;
            const ingredient = ingredientMap.get(candidate)!;
            if (found && found !== ingredient) {
                // Niejednoznaczna korekta nie jest bezpieczna.
                fuzzyCache.set(normalized, null);
                return null;
            }
            found = ingredient;
        }
    }
    fuzzyCache.set(normalized, found);
    return found;
}


function findIngredient(value: string): Ingredient | null {
    const name = normalizeName(value);
    if (!name) return null;

    const whole = ingredientMap.get(name);
    if (whole) return whole;

    if (value.includes('(') && value.includes(')')) {
        const withoutBrackets = value
            .replace(/\s*\([^()]*\)\s*/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();

        const outer = ingredientMap.get(normalizeName(withoutBrackets));
        if (outer) return outer;

        const entireEntryEndsWithBracket = /^[^()]+\([^()]+\)\s*$/.test(value);
        const bracketContents = value.match(/\([^()]*\)/g) ?? [];
        if (entireEntryEndsWithBracket) {
            for (const bracket of bracketContents) {
                const inside = bracket.slice(1, -1).trim();
                const exactInside = ingredientMap.get(normalizeName(inside));
                if (exactInside) return exactInside;
            }
        }


        const fuzzyOuter = findFuzzy(withoutBrackets);
        if (fuzzyOuter) return fuzzyOuter;
        if (entireEntryEndsWithBracket) {
            for (const bracket of bracketContents) {
                const fuzzyInside = findFuzzy(bracket.slice(1, -1));
                if (fuzzyInside) return fuzzyInside;
            }
        }
        return null;
    }

    return findFuzzy(value);
}

function item(scannedName: string, ingredient: Ingredient): MatchedIngredient {
    return {scannedName, ingredient};
}


function exposeJoinedWords(value: string): string {
    return value.replace(/([a-z])([A-Z])/g, '$1 $2');
}


function splitMergedWords(value: string): MatchedIngredient[] | null {
    const text = exposeJoinedWords(value).replace(/\s+/g, ' ').trim();
    const words = text.split(' ');
    if (words.length < 2 || words.length > 36) return null;

    type Solution = {parts: MatchedIngredient[]; fuzzyCount: number};
    const dp: Array<Solution | null> = Array(words.length + 1).fill(null);
    dp[words.length] = {parts: [], fuzzyCount: 0};

    for (let start = words.length - 1; start >= 0; start--) {
        let best: Solution | null = null;
        const last = Math.min(words.length, start + maxWords);

        for (let end = start + 1; end <= last; end++) {
            const rest = dp[end];
            if (!rest) continue;
            const fragment = words.slice(start, end).join(' ');
            const ingredient = findIngredient(fragment);
            if (!ingredient) continue;

            const exact = ingredientMap.has(normalizeName(fragment)) ||
                (fragment.includes('(') && fragment.includes(')') &&
                    (ingredientMap.has(normalizeName(fragment.replace(/\s*\([^()]*\)\s*/g, ' ').trim())) ||
                        (fragment.match(/\([^()]*\)/g) ?? []).some(
                            part => ingredientMap.has(normalizeName(part.slice(1, -1))),
                        )));

            const option: Solution = {
                parts: [item(fragment, ingredient), ...rest.parts],
                fuzzyCount: rest.fuzzyCount + (exact ? 0 : 1),
            };


            if (!best || option.parts.length < best.parts.length ||
                (option.parts.length === best.parts.length && option.fuzzyCount < best.fuzzyCount)) {
                best = option;
            }
        }
        dp[start] = best;
    }

    const result = dp[0]?.parts;
    return result && result.length > 1 ? result : null;
}


const compactNames = new Map<string, Ingredient | null>();
for (const ingredient of database) {
    const key = normalizeName(ingredient.nazwa).replace(/[^A-Z0-9]/g, '');
    if (key.length < 4) continue;
    if (compactNames.has(key) && compactNames.get(key) !== ingredient) {
        compactNames.set(key, null);
    } else if (!compactNames.has(key)) {
        compactNames.set(key, ingredient);
    }
}
const compactByInitial = new Map<string, string[]>();
for (const [key, ingredient] of compactNames) {
    if (!ingredient) continue;
    const names = compactByInitial.get(key[0]) ?? [];
    names.push(key);
    compactByInitial.set(key[0], names);
}
for (const names of compactByInitial.values()) names.sort((a, b) => b.length - a.length);

function splitMergedCompact(value: string): MatchedIngredient[] | null {
    if (/[\s(),]/.test(value) || value.length < 9 || value.length > 150) return null;
    const upper = value.toUpperCase();
    if (!/^[A-Z0-9-]+$/.test(upper)) return null;
    const compact = upper.replace(/[^A-Z0-9]/g, '');
    const dp: Array<MatchedIngredient[] | null> = Array(compact.length + 1).fill(null);
    dp[compact.length] = [];

    for (let i = compact.length - 1; i >= 0; i--) {
        let best: MatchedIngredient[] | null = null;
        for (const name of compactByInitial.get(compact[i]) ?? []) {
            if (!compact.startsWith(name, i)) continue;
            const rest = dp[i + name.length];
            if (!rest) continue;
            const ingredient = compactNames.get(name);
            if (!ingredient) continue;
            const candidate = [item(ingredient.nazwa, ingredient), ...rest];
            if (!best || candidate.length < best.length) best = candidate;
        }
        dp[i] = best;
    }

    return dp[0] && dp[0]!.length > 1 ? dp[0] : null;
}

export const matchIngredients = (inciText: string): MatchedIngredient[] => {
    if (!inciText.trim()) return [];

    const parts = inciText.split(',');
    const result: MatchedIngredient[] = [];

    for (let i = 0; i < parts.length; i++) {
        const scannedName = parts[i].trim();
        if (!scannedName) continue;

        // Zachowujemy poprawne nazwy zawierające przecinek:

        if (i + 1 < parts.length) {
            const combined = `${scannedName}, ${parts[i + 1].trim()}`;
            const exactCombined = ingredientMap.get(normalizeName(combined));
            if (exactCombined) {
                result.push(item(combined, exactCombined));
                i++;
                continue;
            }
        }

        const ingredient = findIngredient(scannedName);
        if (ingredient) {
            result.push(item(scannedName, ingredient));
            continue;
        }

        const separated = splitMergedWords(scannedName) ??
            splitMergedCompact(scannedName);
        if (separated) {
            result.push(...separated);
        } else {

            result.push({scannedName, ingredient: null});
        }
    }

    return result;
};


export function getLocalizedIngredient(
    ingredient: Ingredient,
    language: string,
): Ingredient {
    return language.toLowerCase().startsWith('en')
        ? {...ingredient, opis: '', wystepowanie: null}
        : ingredient;
}
