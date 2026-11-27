
export const trimAfterInci = (text: string): string => {
    const nextSection =
        /\b(?:cautions?|warnings?|directions?|how\s+to\s+use|instructions?|usage|made\s+in|produced\s+by|manufactured\s+by|distributed\s+by|keep\s+out\s+of\s+reach|single\s+use\s+only|volume|vol\.?)\b|www\./iu;
    const marker = nextSection.exec(text);
    const inci = marker ? text.slice(0, marker.index) : text;
    return inci.replace(/[\s,;:*\-–—]+$/u, '').trim();
};

export const extractIngredients = (text: string): string => {
    if (!text.trim()) return '';

    const cleaned = text
        .replace(/\r\n?/g, '\n')
        .replace(/[ \t]+/g, ' ')
        .trim();

    const header =
        /\b(?:składniki|skład|ingredients?|ingriedients?|ingredierts?|ingredlents?|inaredients?|badients?|ingred\s*ients?|ingrédients?|ingredientes?)\b/iu;

    const match = header.exec(cleaned);
    if (!match) return '';

    let ingredients = cleaned.slice(match.index + match[0].length);

    // Usuń drugą część  nagłówka, np Skład/Ingredients
    ingredients = ingredients.replace(
        /^\s*[/|:：\-–—]?\s*(?:składniki|skład|ingredients?|ingriedients?|ingredierts?|ingredlents?|inaredients?|badients?|ingred\s*ients?|ingrédients?|ingredientes?)\b\s*/iu,
        '',
    );

    ingredients = ingredients.replace(/^\s*[:：\-–—]\s*/, '');

    ingredients = trimAfterInci(ingredients);

    return ingredients
        .replace(/\n+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
};
