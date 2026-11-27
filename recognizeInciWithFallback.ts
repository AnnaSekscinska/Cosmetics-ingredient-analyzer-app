import {HybridOcr} from 'react-native-ocr-fast';
import {NativeModules} from 'react-native';
import {extractIngredients, trimAfterInci} from './extractIngredients';
import {matchIngredients, type MatchedIngredient} from './ingredientMatcher';


type DetectionWithFallback = {
    cropPath: string;
    frameCropPath?: string;
};

type ParsingMode = 'header' | 'database-recovery' | 'none';

type Attempt = {
    rawText: string;
    ingredients: string;
    matched: MatchedIngredient[];
    source: string;
    score: number;
    good: boolean;
    partial: boolean;
    parsing: ParsingMode;
    matchRate: number;
    coverage: number;
};

const {YoloModule} = NativeModules;

const countKnown = (items: MatchedIngredient[]): number =>
    items.filter(item => item.ingredient !== null).length;


function recoverWithoutHeader(rawText: string): string {
    const segments = rawText
        .replace(/\r\n?/g, '\n')
        .replace(/[ \t]+/g, ' ')
        .split(',')
        .map(part => part.replace(/\s+/g, ' ').trim());

    if (segments.length < 4) return '';

    const recognizedIndices: number[] = [];
    for (let i = 0; i < segments.length; i++) {
        const segment = segments[i];
        if (!segment || segment.length > 100) continue;
        if (countKnown(matchIngredients(segment)) > 0) {
            recognizedIndices.push(i);
        }
    }

    if (recognizedIndices.length < 6) return '';

    const first = recognizedIndices[0];
    const last = recognizedIndices[recognizedIndices.length - 1];
    const candidate = segments.slice(first, last + 1).join(', ').trim();


    if (/\b(?:directions?|how to use|cautions?|warnings?|made in|www\.|keep out of reach|single use only)\b/i.test(candidate)) {
        return '';
    }

    return candidate;
}

type Candidate = {
    ingredients: string;
    matched: MatchedIngredient[];
    found: number;
    ratio: number;
    good: boolean;
    parsing: ParsingMode;
};

function makeCandidate(
    ingredients: string,
    parsing: ParsingMode,
): Candidate {

    ingredients = trimAfterInci(ingredients);
    const matched = ingredients ? matchIngredients(ingredients) : [];
    const found = countKnown(matched);
    const ratio = matched.length ? found / matched.length : 0;


    const good = parsing === 'header'
        ? found >= 3 && ratio >= 0.80
        : parsing === 'database-recovery'
            ? found >= 6 && ratio >= 0.90
            : false;

    return {ingredients, matched, found, ratio, good, parsing};
}

function evaluate(rawText: string, source: string): Attempt {
    const fromHeader = makeCandidate(
        extractIngredients(rawText || ''),
        'header',
    );
    const fromDatabase = makeCandidate(
        recoverWithoutHeader(rawText || ''),
        'database-recovery',
    );


    let selected: Candidate = fromHeader;
    if (fromHeader.found < 3 && fromDatabase.found > fromHeader.found) {
        selected = fromDatabase;
    }


    const priority = selected.good
        ? (selected.parsing === 'header' ? 10000 : 5000)
        : 0;
    const score = priority + selected.found * 15 +
        Math.round(selected.ratio * 100) -
        (selected.matched.length - selected.found) * 15;

    console.log('OCR ATTEMPT:', {
        source,
        parsing: selected.parsing,
        chars: rawText.length,
        parts: selected.matched.length,
        found: selected.found,
        matchRate: `${Math.round(selected.ratio * 100)}%`,
        accepted: selected.good,
        score,
        rawPreview: rawText.slice(0, 250),
        inciPreview: selected.ingredients.slice(0, 250),
    });

    return {
        rawText,
        ingredients: selected.ingredients,
        matched: selected.matched,
        source,
        score,
        good: selected.good,
        partial: false,
        parsing: selected.parsing,
        matchRate: selected.ratio,
        coverage: rawText.trim().length > 0
            ? selected.ingredients.length / rawText.trim().length
            : 0,
    };
}

export async function recognizeInciWithFallback(
    detection: DetectionWithFallback,
): Promise<Attempt> {
    const paths = [
        {path: detection.cropPath, label: 'yolo'},
        ...(detection.frameCropPath
            ? [{path: detection.frameCropPath, label: 'frame'}]
            : []),
    ];

    const attempts: Attempt[] = [];
    let lastError: unknown = null;

    const tryOcr = async (
        path: string,
        label: string,
    ): Promise<Attempt | null> => {
        try {
            const raw = String((await HybridOcr.scanImage(path)) ?? '');
            const attempt = evaluate(raw, label);
            attempts.push(attempt);
            return attempt;
        } catch (error) {
            console.error('OCR ATTEMPT FAILED:', label, error);
            lastError = error;
            return null;
        }
    };


    for (const item of paths) {
        const attempt = await tryOcr(item.path, item.label);
        if (attempt?.good && attempt.parsing === 'header') return attempt;

        if (attempt?.good &&
            attempt.parsing === 'database-recovery' &&
            attempt.matchRate >= 0.98 &&
            attempt.coverage >= 0.85) {
            return attempt;
        }
    }

    for (const degrees of [90, 270, 180]) {
        for (const item of paths) {
            try {
                const rotatedPath: string = await YoloModule.rotateCrop(
                    item.path,
                    degrees,
                );
                const attempt = await tryOcr(
                    rotatedPath,
                    `${item.label}-rot${degrees}`,
                );
                if (attempt?.good && attempt.parsing === 'header') {
                    return attempt;
                }
            } catch (error) {
                console.error('OCR ROTATION FAILED:', degrees, error);
                lastError = error;
            }
        }
    }

    const best = attempts.slice().sort((a, b) => b.score - a.score)[0];
    if (best?.good) return best;


    const partial = attempts
        .filter(attempt =>
            attempt.parsing === 'header' &&
            attempt.matched.filter(item => item.ingredient !== null).length >= 6 &&
            attempt.matchRate >= 0.40,
        )
        .sort((a, b) => {
            const foundA = countKnown(a.matched);
            const foundB = countKnown(b.matched);
            return foundB - foundA || b.matchRate - a.matchRate;
        })[0];

    if (partial) {
        const known = partial.matched.filter(item => item.ingredient !== null);
        console.warn('OCR PARTIAL: list may be incomplete', {
            source: partial.source,
            found: known.length,
            matchRate: `${Math.round(partial.matchRate * 100)}%`,
        });
        return {
            ...partial,
            matched: known,
            partial: true,
            good: false,
        };
    }


    if (best) {
        console.warn('OCR REJECTED: insufficient confidence', {
            source: best.source,
            score: best.score,
        });
        return {
            ...best,
            ingredients: '',
            matched: [],
            good: false,
            partial: false,
        };
    }

    throw lastError ?? new Error('OCR nie zwrócił wyniku z żadnego obrazu');
}
