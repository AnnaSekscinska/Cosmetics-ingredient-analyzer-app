
import React, {useEffect, useRef, useState} from 'react';
import {
    Text,
    View,
    TouchableOpacity,
    ScrollView,
    NativeModules,
    LayoutChangeEvent,
    StyleSheet,
    Modal,
    Pressable,
} from 'react-native';

import './i18n';
import {useTranslation} from 'react-i18next';
import {NavigationContainer} from '@react-navigation/native';
import {createNativeStackNavigator} from '@react-navigation/native-stack';

import {Camera, useCameraDevice} from 'react-native-vision-camera';
import LinearGradient from 'react-native-linear-gradient';
import {recognizeInciWithFallback} from './recognizeInciWithFallback';

import {HomeScreen} from './HomeScreen';
import {styles} from './style';


import {matchIngredients, type MatchedIngredient} from './ingredientMatcher';
import {UploadImageScreen} from './UploadScreen';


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
    const status = levelDescriptions(english)[level];
    return (
        <View style={[ratingStyles.row, {borderLeftColor: color}]}>
            <Text style={ratingStyles.label}>{label}</Text>
            <Text style={[ratingStyles.score, {color}]}>
                {formatRating(score, english)}
            </Text>
            <Text style={[ratingStyles.status, {color}]}>{status}</Text>
        </View>
    );
}


type RootStackParamList = {
    Home: undefined;
    Scan: undefined;
    Settings: undefined;
    UploadImage: undefined;
};



function CameraView() {
    const camera = useRef<Camera>(null);
    const device = useCameraDevice('back');
    const {i18n} = useTranslation();
    const isEnglish = i18n.language.toLowerCase().startsWith('en');

    const [hasPermission, setHasPermission] = useState(false);
    const [ocrText, setOcrText] = useState('');
    const [isScanning, setIsScanning] = useState(false);
    const [isPartialResult, setIsPartialResult] = useState(false);
    const [ratingScores, setRatingScores] = useState<RatingScores | null>(null);
    const [ratingFailed, setRatingFailed] = useState(false);

    const [matchedIngredients, setMatchedIngredients] =
        useState<MatchedIngredient[]>([]);

    const [selectedIngredient, setSelectedIngredient] =
        useState<MatchedIngredient | null>(null);


    const details = selectedIngredient?.ingredient ?? null;

    const [previewSize, setPreviewSize] = useState({
        width: 0,
        height: 0,
    });

    useEffect(() => {
        (async () => {
            const status = await Camera.requestCameraPermission();
            setHasPermission(status === 'granted');
        })();
    }, []);

    const onPreviewLayout = (event: LayoutChangeEvent) => {
        const {width, height} = event.nativeEvent.layout;

        setPreviewSize(previous => {
            if (
                previous.width === width &&
                previous.height === height
            ) {
                return previous;
            }

            return {width, height};
        });
    };

    const closeResults = () => {
        setOcrText('');
        setMatchedIngredients([]);
        setSelectedIngredient(null);
        setIsPartialResult(false);
        setRatingScores(null);
        setRatingFailed(false);
    };

    const captureAndScan = async () => {
        if (!camera.current || isScanning) {
            return;
        }

        if (
            previewSize.width <= 0 ||
            previewSize.height <= 0
        ) {
            setOcrText(
                'Podgląd aparatu nie jest jeszcze gotowy.',
            );
            return;
        }

        setIsScanning(true);
        setIsPartialResult(false);
        setRatingScores(null);
        setRatingFailed(false);
        setOcrText('');
        setMatchedIngredients([]);
        setSelectedIngredient(null);

        try {
            const photo = await camera.current.takePhoto({
                flash: 'off',
            });

            console.log('PHOTO SIZE:', {
                width: photo.width,
                height: photo.height,
                orientation: photo.orientation,
            });

            console.log('PREVIEW SIZE:', previewSize);

            const detection = await YoloModule.detectIngredients(
                photo.path,
                previewSize.width,
                previewSize.height,
                photo.orientation,
            );

            console.log('YOLO DETECTION:', detection);
            console.log('IMAGE ROTATION:', {
                exifOrientation: detection.exifOrientation,
                rotationApplied: detection.rotationApplied,
                rotationSource: detection.rotationSource,
            });
            console.log('OCR używa cropa:', detection.cropPath);

            const {
                rawText: result,
                ingredients,
                matched,
                source: ocrSource,
                partial: isPartial,
            } = await recognizeInciWithFallback(detection);
            setIsPartialResult(isPartial);
            console.log('OCR SELECTED:', ocrSource);

            console.log('MATCHED INGREDIENTS:', matched);

            console.log(
                'FOUND IN DATABASE:',
                matched.filter(
                    item => item.ingredient !== null,
                ).length,
            );

            console.log('RAW OCR:', result);
            console.log('INCI ONLY:', ingredients);

            setMatchedIngredients(matched);


            if (matched.length > 0) {
                try {
                    if (!InciRatingModule?.calculateScores) {
                        throw new Error('InciRatingModule nie jest zarejestrowany w Androidzie');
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
                    console.log('INCI SCORES:', scores);
                } catch (ratingError) {

                    console.error('RATING ERROR:', ratingError);
                    setRatingFailed(true);
                }
            }

            setOcrText(
                ingredients ||
                'Nie udało się rozpoznać samego składu. Spróbuj zeskanować ponownie.',
            );
        } catch (e: any) {
            console.error('SCAN ERROR:', e);

            const code = String(e?.code || '');
            const message = String(e?.message || e || '');

            if (
                code === 'OUTSIDE_FRAME' ||
                message.includes('OUTSIDE_FRAME') ||
                message.includes('poza ramką')
            ) {
                setOcrText(
                    'Skład INCI znajduje się poza ramką. Umieść cały skład wewnątrz ramki i spróbuj ponownie.',
                );
            } else if (
                code === 'NO_DETECTION' ||
                message.includes('NO_DETECTION') ||
                message.includes('Nie wykryto składu')
            ) {
                setOcrText(
                    'Nie wykryto składu INCI. Spróbuj ponownie.',
                );
            } else {
                setOcrText(
                    'Nie udało się zeskanować składu. Spróbuj ponownie.',
                );
            }
        } finally {
            setIsScanning(false);
        }
    };

    if (!hasPermission) {
        return <Text>No camera permission</Text>;
    }

    if (!device) {
        return <Text>Loading camera...</Text>;
    }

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
                        Scan INCI
                    </Text>

                    <View style={styles.scanCameraFrame}>
                        <View
                            style={styles.scanCameraSurface}
                            onLayout={onPreviewLayout}>
                            <Camera
                                ref={camera}
                                style={styles.preview}
                                device={device}
                                isActive={true}
                                photo={true}
                                resizeMode="cover"
                            />


                            <View style={styles.focusFrame}>
                                <Text style={styles.focusText}>
                                    Position text here
                                </Text>
                            </View>
                        </View>
                    </View>

                    <TouchableOpacity
                        style={[
                            styles.buttonScan,
                            styles.scanActionButton,
                            isScanning && styles.captureButtonDisabled,
                        ]}
                        onPress={captureAndScan}
                        disabled={isScanning}>
                        <Text style={styles.buttonScanText}>
                            {isScanning ? 'Scanning...' : 'Scan INCI'}
                        </Text>
                    </TouchableOpacity>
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
                                                        {isEnglish ? 'Not identified in the database – no assessment data' : 'Składnik nierozpoznany w bazie – brak danych do oceny'}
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


const legendColors = {
    good: '#218A56',
    medium: '#B36A11',
    bad: '#D34343',
};

function LegendHelpButton() {
    const {i18n} = useTranslation();
    const isEnglish = i18n.language.toLowerCase().startsWith('en');
    const [isOpen, setIsOpen] = useState(false);

    const close = () => setIsOpen(false);

    return (
        <>
            <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={isEnglish ? 'Show rating legend' : 'Pokaż legendę ocen'}
                accessibilityHint={isEnglish ? 'Explains the rating scale' : 'Wyjaśnia skalę ocen'}
                style={[styles.languageButton, styles.languageButtonActive, localStyles.helpButton]}
                onPress={() => setIsOpen(true)}>
                <Text style={[styles.languageButtonTextActive, localStyles.helpText]}>?</Text>
            </TouchableOpacity>

            <Modal
                transparent
                visible={isOpen}
                animationType="fade"
                onRequestClose={close}>
                <View style={localStyles.modalRoot}>
                    <Pressable
                        style={StyleSheet.absoluteFillObject}
                        onPress={close}
                        accessibilityLabel={isEnglish ? 'Close legend' : 'Zamknij legendę'}
                    />
                    <View style={localStyles.dialog}>
                        <View style={localStyles.dialogHeader}>
                            <Text style={localStyles.dialogTitle}>
                                {isEnglish ? 'How to read the ratings' : 'Jak interpretować oceny?'}
                            </Text>
                            <TouchableOpacity
                                accessibilityRole="button"
                                accessibilityLabel={isEnglish ? 'Close legend' : 'Zamknij legendę'}
                                onPress={close}
                                style={localStyles.closeButton}>
                                <Text style={localStyles.closeText}>✕</Text>
                            </TouchableOpacity>
                        </View>
                        <ScrollView
                            style={localStyles.scroll}
                            contentContainerStyle={localStyles.legendContent}
                            nestedScrollEnabled>
                            <Text style={localStyles.description}>
                                {isEnglish
                                    ? 'The lower the numerical score, the more favourable the assessment.'
                                    : 'Im niższy wynik liczbowy, tym korzystniejsza ocena.'}
                            </Text>
                            <View style={localStyles.legendRow}>
                                <View style={[localStyles.indicator, {backgroundColor: legendColors.good}]} />
                                <Text style={localStyles.rowText}>
                                    {isEnglish ? 'Below 5 — favourable result' : 'Poniżej 5 - wynik korzystny'}
                                </Text>
                            </View>
                            <View style={localStyles.legendRow}>
                                <View style={[localStyles.indicator, {backgroundColor: legendColors.medium}]} />
                                <Text style={localStyles.rowText}>
                                    {isEnglish ? 'From 5 to 6 — moderate result' : 'Od 5 do 6 - wynik umiarkowany'}
                                </Text>
                            </View>
                            <View style={localStyles.legendRow}>
                                <View style={[localStyles.indicator, {backgroundColor: legendColors.bad}]} />
                                <Text style={localStyles.rowText}>
                                    {isEnglish ? 'Above 6 — unfavourable result' : 'Powyżej 6 - wynik niekorzystny'}
                                </Text>
                            </View>
                            <Text style={localStyles.hint}>
                                {isEnglish
                                    ? 'For individual ingredients, 1 means a high safety level and low allergenic potential; 5 means moderate; 10 means a low safety level and high allergenic potential.'
                                    : 'Dla pojedynczych składników: 1 oznacza wysoki poziom bezpieczeństwa i niski potencjał alergizujący; 5 - poziom umiarkowany; 10 - niski poziom bezpieczeństwa i wysoki potencjał alergizujący.'}
                            </Text>
                            <Text style={localStyles.hint}>
                                {isEnglish
                                    ? 'A value of 0 for an ingredient means missing data, not zero risk. “Cannot assess” indicates insufficient data. Ratings are indicative.'
                                    : 'Wartość 0 przy składniku oznacza brak danych, a nie brak ryzyka. „Nie można ocenić” oznacza niewystarczające dane. Oceny mają charakter orientacyjny.'}
                            </Text>
                        </ScrollView>
                    </View>
                </View>
            </Modal>
        </>
    );
}

const localStyles = StyleSheet.create({
    helpButton: {
        position: 'absolute',
        top: 15,
        right: 140,
        zIndex: 20,
        minWidth: 36,
        width: 36,
        height: 36,
        paddingHorizontal: 0,
        borderRadius: 20,
    },
    helpText: {
        fontSize: 20,
        fontWeight: '800',
        textAlign: 'center',
        color: '#713f3c',
    },
    modalRoot: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.55)',
        justifyContent: 'center',
        paddingHorizontal: 24,
    },
    dialog: {
        backgroundColor: '#FFFFFF',
        borderRadius: 18,
        paddingHorizontal: 20,
        paddingTop: 18,
        paddingBottom: 20,
        maxHeight: '80%',
    },
    dialogHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 12,
    },
    dialogTitle: {
        flex: 1,
        color: '#713f3c',
        fontSize: 19,
        fontWeight: '700',
        paddingRight: 6,
    },
    closeButton: {
        width: 36,
        height: 36,
        alignItems: 'center',
        justifyContent: 'center',
    },
    closeText: {
        fontSize: 23,
        color: '#A56461',
    },
    scroll: {flexGrow: 0},
    legendContent: {gap: 12, paddingBottom: 2},
    description: {
        fontSize: 15,
        fontWeight: '600',
        lineHeight: 21,
        color: '#333333',
        marginBottom: 3,
    },
    legendRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 11,
    },
    indicator: {
        width: 13,
        height: 13,
        borderRadius: 7,
    },
    rowText: {
        flex: 1,
        fontSize: 14,
        color: '#333333',
        lineHeight: 20,
    },
    hint: {
        color: '#5F5F5F',
        fontSize: 12,
        lineHeight: 18,
        marginTop: 6,
    },
});



function HomeScreenWithLegend(props: any) {

    const HomeWithNavigation = HomeScreen as React.ComponentType<any>;
    return (
        <View style={{flex: 1}}>
            <HomeWithNavigation {...props} />
            <LegendHelpButton />
        </View>
    );
}

const Stack =
    createNativeStackNavigator<RootStackParamList>();

export default function App() {
    return (
        <NavigationContainer>
            <Stack.Navigator>

                <Stack.Screen
                    name="Home"
                    component={HomeScreenWithLegend}
                />

                <Stack.Screen
                    name="Scan"
                    component={CameraView}
                />

                <Stack.Screen
                    name="UploadImage"
                    component={UploadImageScreen}
                />

            </Stack.Navigator>
        </NavigationContainer>
    );
}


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
