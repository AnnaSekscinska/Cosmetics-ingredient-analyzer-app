import React, {useState} from 'react';
import {
    ActivityIndicator,
    Image,
    NativeModules,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import {launchImageLibrary} from 'react-native-image-picker';
import {useTranslation} from 'react-i18next';
import LinearGradient from 'react-native-linear-gradient';

import {styles} from './style';
import {recognizeInciWithFallback} from './recognizeInciWithFallback';
import {matchIngredients, type MatchedIngredient} from './ingredientMatcher';


const {YoloModule, InciRatingModule} = NativeModules;

type RatingLevel = 'good' | 'medium' | 'bad' | 'unavailable';
type RatingScores = {
    overallScore: number;
    safetyScore: number;
    allergyScore: number;
    overallLevel: RatingLevel;
    safetyLevel: RatingLevel;
    allergyLevel: RatingLevel;
    totalCount: number;
    unrecognizedCount: number;
};

const levelColors: Record<RatingLevel, string> = {
    good: '#41D987',
    medium: '#FFB347',
    bad: '#FF7373',
    unavailable: '#D2D7DF',
};

const levelDescriptions = (english: boolean): Record<RatingLevel, string> => ({
    good: english ? 'FAVOURABLE RESULT' : 'KORZYSTNY WYNIK',
    medium: english ? 'MODERATE RESULT' : 'WYNIK UMIARKOWANY',
    bad: english ? 'UNFAVOURABLE RESULT' : 'NIEKORZYSTNY WYNIK',
    unavailable: english ? 'INSUFFICIENT DATA' : 'BRAK WYSTARCZAJĄCYCH DANYCH',
});

type AssessmentKind = 'safety' | 'allergy';
function formatIngredientAssessment(
    value: number | null | undefined,
    kind: AssessmentKind,
    english: boolean,
): string {
    if (value !== 1 && value !== 5 && value !== 10) {
        return english ? 'no data' : 'brak danych';
    }
    if (value === 5) {
        return english ? 'moderate' : 'umiarkowany';
    }
    const isHigh = kind === 'safety' ? value === 1 : value === 10;
    return english
        ? (isHigh ? 'high' : 'low')
        : (isHigh ? 'wysoki' : 'niski');
}

function ingredientAssessmentColor(value: number | null | undefined): string {
    if (value === 1) {return levelColors.good;}
    if (value === 5) {return levelColors.medium;}
    if (value === 10) {return levelColors.bad;}
    return levelColors.unavailable;
}

function formatRating(score: number, english: boolean): string {
    if (score === -1 || !Number.isFinite(score)) {
        return english ? 'Cannot assess' : 'Nie można ocenić';
    }
    const formatted = Number(score.toFixed(2)).toString();
    return `${english ? formatted : formatted.replace('.', ',')}/10`;
}

type RatingRowProps = {
    label: string;
    score: number;
    level: RatingLevel;
    english: boolean;
};

function RatingRow({label, score, level, english}: RatingRowProps) {
    const color = levelColors[level];
    return (
        <View style={[ratingStyles.row, {borderLeftColor: color}]}>
            <Text style={ratingStyles.label}>{label}</Text>
            <Text style={[ratingStyles.score, {color}]}>
                {formatRating(score, english)}
            </Text>
            <Text style={[ratingStyles.status, {color}]}>
                {levelDescriptions(english)[level]}
            </Text>
        </View>
    );
}

export function UploadImageScreen() {
    const {i18n} = useTranslation();
    const isEnglish = i18n.language.toLowerCase().startsWith('en');

    const [imageUri, setImageUri] = useState<string | null>(null);
    const [ocrText, setOcrText] = useState('');
    const [isScanning, setIsScanning] = useState(false);
    const [isPartialResult, setIsPartialResult] = useState(false);
    const [ratingScores, setRatingScores] = useState<RatingScores | null>(null);
    const [ratingFailed, setRatingFailed] = useState(false);
    const [matchedIngredients, setMatchedIngredients] = useState<MatchedIngredient[]>([]);
    const [selectedIngredient, setSelectedIngredient] = useState<MatchedIngredient | null>(null);
    const details = selectedIngredient?.ingredient ?? null;

    const closeResults = () => {
        setOcrText('');
        setMatchedIngredients([]);
        setSelectedIngredient(null);
        setIsPartialResult(false);
        setRatingScores(null);
        setRatingFailed(false);
    };

    const scanGalleryPhoto = async (uri: string) => {
        setIsScanning(true);
        closeResults();

        try {
            if (!YoloModule?.detectGalleryIngredients) {
                throw new Error('Brakuje detectGalleryIngredients. Podmień YoloModule.kt i przebuduj Androida.');
            }

            console.log('GALLERY IMAGE URI:', uri);
            const detection = await YoloModule.detectGalleryIngredients(uri);
            console.log('GALLERY YOLO DETECTION:', detection);
            console.log('GALLERY IMAGE ROTATION:', {
                exifOrientation: detection.exifOrientation,
                rotationApplied: detection.rotationApplied,
                rotationSource: detection.rotationSource,
            });

            const {
                rawText: result,
                ingredients,
                matched,
                source: ocrSource,
                partial: isPartial,
            } = await recognizeInciWithFallback(detection);

            console.log('GALLERY OCR SELECTED:', ocrSource);
            console.log('GALLERY RAW OCR:', result);
            console.log('GALLERY INCI ONLY:', ingredients);
            console.log('GALLERY MATCHED COUNT:', matched.length);

            setMatchedIngredients(matched);
            setIsPartialResult(isPartial);

            if (matched.length > 0) {
                try {
                    if (!InciRatingModule?.calculateScores) {
                        throw new Error('InciRatingModule nie jest zarejestrowany');
                    }

                    const forRating = isPartial
                        ? matchIngredients(ingredients)
                        : matched;

                    const ratingsForKotlin = forRating.map(item =>
                        item.ingredient
                            ? {
                                ocena: item.ingredient.ocena ?? 0,
                                alergennosc: item.ingredient.alergennosc ?? 0,
                            }
                            : null,
                    );
                    const scores: RatingScores = await InciRatingModule.calculateScores(
                        ratingsForKotlin,
                    );
                    if (
                        !Number.isFinite(scores.overallScore) ||
                        !Number.isFinite(scores.safetyScore) ||
                        !Number.isFinite(scores.allergyScore)
                    ) {
                        throw new Error('Moduł Kotlin zwrócił nieprawidłowe oceny');
                    }
                    setRatingScores(scores);
                    console.log('GALLERY INCI SCORES:', scores);
                } catch (ratingError) {
                    console.error('GALLERY RATING ERROR:', ratingError);
                    setRatingFailed(true);
                }
            }

            setOcrText(
                ingredients || (isEnglish
                    ? 'Could not recognise the ingredient list. Try another photo.'
                    : 'Nie udało się rozpoznać samego składu. Spróbuj wybrać inne zdjęcie.'),
            );
        } catch (error: any) {
            console.error('GALLERY SCAN ERROR:', error);
            const code = String(error?.code || '');
            const message = String(error?.message || error || '');
            const missingYolo = message.includes('detectGalleryIngredients');
            const noDetection = code === 'NO_DETECTION' || message.includes('Nie wykryto składu');
            setOcrText(
                missingYolo
                    ? (isEnglish
                        ? 'Gallery detection is not installed. Rebuild the Android application.'
                        : 'Moduł galerii nie jest jeszcze zainstalowany. Przebuduj aplikację Android.')
                    : noDetection
                        ? (isEnglish
                            ? 'No INCI list detected in the selected image.'
                            : 'Nie wykryto składu INCI na wybranym zdjęciu.')
                        : (isEnglish
                            ? 'Could not analyse the selected image. Try another photo.'
                            : 'Nie udało się przeanalizować zdjęcia. Spróbuj wybrać inne.'),
            );
        } finally {
            setIsScanning(false);
        }
    };

    const pickImage = async () => {
        if (isScanning) return;
        try {

            const response = await launchImageLibrary({
                mediaType: 'photo',
                selectionLimit: 1,
                quality: 1,
            });
            if (response.didCancel) return;
            if (response.errorCode) {
                throw new Error(response.errorMessage || response.errorCode);
            }
            const asset = response.assets?.[0];
            if (!asset?.uri) {
                throw new Error('Nie wybrano pliku zdjęcia');
            }
            setImageUri(asset.uri);
            await scanGalleryPhoto(asset.uri);
        } catch (error: any) {
            console.error('GALLERY PICK ERROR:', error);
            setOcrText(isEnglish
                ? 'Could not open the gallery. Please try again.'
                : 'Nie udało się otworzyć galerii. Spróbuj ponownie.');
        }
    };

    return (
        <LinearGradient
            colors={['#ffffff', '#fff5f0', '#f8ad9d']}
            locations={[0, 0.5, 1]}
            start={{x: 0, y: 0}}
            end={{x: 0, y: 1}}
            style={styles.scanGradient}>
            <View style={styles.scanContainer}>
                <View style={styles.scanContent}>
                    <Text style={styles.scanTitle}>
                        {isEnglish ? 'Gallery INCI scan' : 'Skanowanie z galerii'}
                    </Text>

                    <View style={styles.scanCameraFrame}>
                        {imageUri ? (
                            <Image
                                source={{uri: imageUri}}
                                style={galleryStyles.photo}
                                resizeMode="contain"
                            />
                        ) : (
                            <View style={galleryStyles.placeholder}>
                                <Text style={galleryStyles.placeholderText}>
                                    {isEnglish
                                        ? 'Select a photo containing an ingredient list'
                                        : 'Wybierz zdjęcie zawierające skład INCI'}
                                </Text>
                            </View>
                        )}
                    </View>

                    <TouchableOpacity
                        style={[
                            styles.buttonScan,
                            styles.scanActionButton,
                            isScanning && styles.captureButtonDisabled,
                        ]}
                        onPress={pickImage}
                        disabled={isScanning}>
                        {isScanning ? (
                            <ActivityIndicator color="#713f3c" />
                        ) : (
                            <Text style={styles.buttonScanText}>
                                {isEnglish ? 'Choose photo' : 'Wybierz zdjęcie'}
                            </Text>
                        )}
                    </TouchableOpacity>
                    {isScanning ? (
                        <Text style={galleryStyles.progress}>
                            {isEnglish ? 'Analysing INCI...' : 'Analizowanie składu INCI...'}
                        </Text>
                    ) : null}
                </View>

                {ocrText ? (
                    <View style={styles.resultBox}>

                        <TouchableOpacity
                            style={styles.closeResultButton}
                            onPress={closeResults}>

                            <Text style={styles.closeResultText}>
                                ✕
                            </Text>
                        </TouchableOpacity>

                        {matchedIngredients.length > 0 ? (

                            selectedIngredient ? (

                                <ScrollView
                                    style={styles.resultScroll}
                                    nestedScrollEnabled={true}>

                                    <TouchableOpacity
                                        style={styles.backButton}
                                        onPress={() =>
                                            setSelectedIngredient(null)
                                        }>

                                        <Text style={styles.backButtonText}>
                                            {isEnglish ? '← Back to list' : '← Wróć do listy'}
                                        </Text>
                                    </TouchableOpacity>

                                    <Text style={styles.ingredientTitle}>
                                        {selectedIngredient.scannedName}
                                    </Text>

                                    {selectedIngredient.ingredient ? (
                                        <>
                                            <Text style={styles.ingredientCommonName}>
                                                {details?.nazwa}
                                            </Text>

                                            {!isEnglish ? (
                                                <>
                                                    <Text style={styles.detailHeading}>
                                                        Opis
                                                    </Text>
                                                    <Text style={styles.detailText}>
                                                        {details?.opis || 'Brak opisu w bazie danych.'}
                                                    </Text>

                                                    <Text style={styles.detailHeading}>
                                                        Występowanie
                                                    </Text>
                                                    <Text style={styles.detailText}>
                                                        {details?.wystepowanie || 'Brak informacji w bazie danych.'}
                                                    </Text>
                                                </>
                                            ) : null}

                                            <Text style={styles.detailHeading}>
                                                {isEnglish ? 'Safety profile' : 'Poziom bezpieczeństwa'}
                                            </Text>
                                            <Text style={[styles.detailText, {color: ingredientAssessmentColor(details?.ocena)}]}>
                                                {formatIngredientAssessment(details?.ocena, 'safety', isEnglish)}
                                            </Text>

                                            <Text style={styles.detailHeading}>
                                                {isEnglish ? 'Allergenic potential' : 'Potencjał alergizujący'}
                                            </Text>
                                            <Text style={[styles.detailText, {color: ingredientAssessmentColor(details?.alergennosc)}]}>
                                                {formatIngredientAssessment(details?.alergennosc, 'allergy', isEnglish)}
                                            </Text>
                                        </>
                                    ) : (

                                        <Text style={styles.detailText}>
                                            {isEnglish
                                                ? 'No detailed information about this ingredient in the database.'
                                                : 'Brak szczegółowych informacji o tym składniku w bazie danych.'}
                                        </Text>

                                    )}

                                </ScrollView>

                            ) : (

                                <ScrollView
                                    style={styles.resultScroll}
                                    nestedScrollEnabled={true}>

                                    {ratingScores ? (
                                        <View style={ratingStyles.panel}>
                                            <RatingRow
                                                label={isEnglish ? 'OVERALL RATING' : 'OCENA'}
                                                score={ratingScores.overallScore}
                                                level={ratingScores.overallLevel}
                                                english={isEnglish}
                                            />
                                            <RatingRow
                                                label={isEnglish ? 'SAFETY RATING' : 'OCENA BEZPIECZEŃSTWA'}
                                                score={ratingScores.safetyScore}
                                                level={ratingScores.safetyLevel}
                                                english={isEnglish}
                                            />
                                            <RatingRow
                                                label={isEnglish ? 'POTENTIAL ALLERGENICITY' : 'OCENA POTENCJALNEJ ALERGENNOŚCI'}
                                                score={ratingScores.allergyScore}
                                                level={ratingScores.allergyLevel}
                                                english={isEnglish}
                                            />
                                            {isPartialResult ? (
                                                <Text style={ratingStyles.note}>
                                                    {isEnglish
                                                        ? 'Indicative scores: only the readable part of the INCI list was assessed.'
                                                        : 'Wyniki orientacyjne: oceniono wyłącznie odczytany fragment składu INCI.'}
                                                </Text>
                                            ) : null}
                                        </View>
                                    ) : ratingFailed ? (
                                        <Text style={ratingStyles.error}>
                                            {isEnglish
                                                ? 'Scores unavailable. Check the Kotlin rating module.'
                                                : 'Nie można obliczyć ocen. Sprawdź moduł Kotlin.'}
                                        </Text>
                                    ) : null}

                                    <Text style={styles.listTitle}>
                                        {isPartialResult
                                            ? (isEnglish ? 'Partially recognised ingredients' : 'Częściowo rozpoznany skład')
                                            : (isEnglish ? 'Cosmetic ingredients' : 'Skład kosmetyku')}
                                    </Text>
                                    {isPartialResult ? (
                                        <Text style={styles.listHint}>
                                            {isEnglish
                                                ? 'This scan is incomplete. Only ingredients matched to the database are shown. Do not treat this as a complete INCI list.'
                                                : 'Odczyt jest niekompletny. Pokazano tylko składniki dopasowane do bazy. Nie traktuj tej listy jako pełnego składu INCI.'}
                                        </Text>
                                    ) : null}

                                    {matchedIngredients.map((item, index) => (

                                        <TouchableOpacity
                                            key={`${index}-${item.scannedName}`}
                                            style={styles.ingredientItem}
                                            onPress={() =>
                                                setSelectedIngredient(item)
                                            }>

                                            <View style={styles.ingredientItemContent}>

                                                <Text style={styles.ingredientItemName}>
                                                    {index + 1}. {item.ingredient?.nazwa ?? item.scannedName}
                                                </Text>

                                                {item.ingredient ? (
                                                    <>
                                                        <Text style={styles.ingredientItemStatus}>
                                                            {isEnglish ? 'Safety level: ' : 'Poziom bezpieczeństwa: '}
                                                            <Text style={{color: ingredientAssessmentColor(item.ingredient.ocena)}}>
                                                                {formatIngredientAssessment(item.ingredient.ocena, 'safety', isEnglish)}
                                                            </Text>
                                                        </Text>
                                                        <Text style={styles.ingredientItemStatus}>
                                                            {isEnglish ? 'Allergenic potential: ' : 'Potencjał alergizujący: '}
                                                            <Text style={{color: ingredientAssessmentColor(item.ingredient.alergennosc)}}>
                                                                {formatIngredientAssessment(item.ingredient.alergennosc, 'allergy', isEnglish)}
                                                            </Text>
                                                        </Text>
                                                    </>
                                                ) : (
                                                    <Text style={styles.ingredientItemStatus}>
                                                        {isEnglish ? 'Not identified in the database - no assessment data' : 'Składnik nierozpoznany w bazie - brak danych do oceny'}
                                                    </Text>
                                                )}

                                            </View>

                                            <Text style={styles.ingredientArrow}>
                                                ›
                                            </Text>

                                        </TouchableOpacity>

                                    ))}

                                </ScrollView>

                            )

                        ) : (

                            <ScrollView
                                style={styles.resultScroll}
                                nestedScrollEnabled={true}>

                                <Text style={styles.resultText}>
                                    {ocrText}
                                </Text>

                            </ScrollView>

                        )}

                    </View>
                ) : null}

            </View>
        </LinearGradient>
    );
}

const galleryStyles = StyleSheet.create({
    photo: {
        width: '100%',
        height: '100%',
    },
    placeholder: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 24,
    },
    placeholderText: {
        textAlign: 'center',
        color: '#FFFFFF',
        fontSize: 17,
    },
    progress: {
        marginTop: 16,
        color: '#713f3c',
        fontWeight: '600',
    },
});


const ratingStyles = StyleSheet.create({
    panel: {
        marginBottom: 18,
        gap: 8,
    },
    scaleGuide: {
        backgroundColor: 'rgba(255,255,255,0.08)',
        borderRadius: 9,
        paddingVertical: 12,
        paddingHorizontal: 13,
        marginBottom: 3,
        gap: 5,
    },
    scaleGuideTitle: {
        color: '#FFFFFF',
        fontSize: 12,
        fontWeight: '700',
        letterSpacing: 0.35,
    },
    scaleGuideText: {
        color: '#FFFFFF',
        fontSize: 13,
        lineHeight: 19,
    },
    scaleGuideHint: {
        color: '#D2D7DF',
        fontSize: 11,
        lineHeight: 16,
    },
    row: {
        backgroundColor: 'rgba(255,255,255,0.10)',
        borderLeftWidth: 5,
        borderRadius: 9,
        paddingVertical: 11,
        paddingHorizontal: 13,
    },
    label: {
        color: '#FFFFFF',
        fontSize: 12,
        fontWeight: '700',
        letterSpacing: 0.35,
    },
    score: {
        fontSize: 24,
        fontWeight: '800',
        marginTop: 4,
    },
    status: {
        fontSize: 11,
        fontWeight: '700',
        marginTop: 3,
    },
    note: {
        color: '#E4E4E4',
        fontSize: 12,
        lineHeight: 17,
        marginTop: 3,
    },
    error: {
        color: '#FFB347',
        marginBottom: 14,
        fontSize: 13,
    },
});
