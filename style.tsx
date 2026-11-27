import {StyleSheet} from 'react-native';

export const styles = StyleSheet.create({
    // EKRAN SKANOWANIA
    container: {
        flex: 1,
        backgroundColor: '#ffdab9',
    },

    preview: {
        flex: 1,
    },

    focusFrame: {
        position: 'absolute',
        left: '5%',
        top: '10%',
        width: '90%',
        height: '80%',
        borderWidth: 2,
        borderColor: '#f8ad9d',
        borderRadius: 12,
        justifyContent: 'center',
        alignItems: 'center',
    },

    focusText: {
        color: 'white',
        backgroundColor: 'rgba(0,0,0,0.6)',
        padding: 8,
        borderRadius: 6,
    },

    captureButton: {
        position: 'absolute',
        bottom: 40,
        alignSelf: 'center',
        backgroundColor: '#f8ad9d',
        paddingHorizontal: 30,
        paddingVertical: 15,
        borderRadius: 30,
    },

    captureButtonDisabled: {
        backgroundColor: '#f08080',
    },

    captureText: {
        fontSize: 20,
        fontWeight: 'bold',
    },

    resultBox: {
        position: 'absolute',
        top: 20,
        bottom: 115,
        left: 20,
        right: 20,
        backgroundColor: 'rgba(0,0,0,0.8)',
        padding: 15,
        borderRadius: 10,
    },

    resultText: {
        color: '#f08080',
        fontSize: 16,
    },

    closeResultButton: {
        alignSelf: 'flex-end',
        justifyContent: 'center',
        alignItems: 'center',
        width: 35,
        height: 35,
        marginBottom: 5,
    },

    closeResultText: {
        color: '#f08080',
        fontSize: 26,
        fontWeight: 'bold',
    },

    resultScroll: {
        flex: 1,
    },

    // EKRAN SKANOWANIA ,GRADIENT I WYDZIELONY PODGLĄD APARATU
    scanGradient: {
        flex: 1,
    },

    scanContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingVertical: 20,
    },

    scanContent: {
        width: '100%',
        alignItems: 'center',
        justifyContent: 'center',
    },

    scanTitle: {
        fontSize: 28,
        fontWeight: 'bold',
        color: '#c97975',
        marginBottom: 22,
    },

    scanCameraFrame: {
        width: '100%',
        maxWidth: 360,
        aspectRatio: 0.85,
        borderWidth: 3,
        borderColor: '#f8ad9d',
        borderRadius: 20,
        overflow: 'hidden',
        backgroundColor: '#202020',
        marginBottom: 26,
    },

    scanCameraSurface: {
        flex: 1,
    },

    scanActionButton: {
        //Nadpisujemy jedynie margines dolny współdzielonego buttonScan
        marginBottom: 0,
    },

    // EKRAN GŁÓWNY
    // Gradient renderowany przez komponent w HomeScreen.tsx
    homeGradient: {
        flex: 1,
    },

    homeContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 24,
    },

    homeContent: {
        width: '100%',
        alignItems: 'center',
    },

    languageSwitcher: {
        position: 'absolute',
        top: 15,
        right: 20,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        zIndex: 10,
    },

    languageButton: {
        minWidth: 52,
        height: 36,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: '#e7bbb3',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 10,
        backgroundColor: 'rgba(255,255,255,0.8)',
    },

    languageButtonActive: {
        backgroundColor: '#f8ad9d',
        borderColor: '#f8ad9d',
    },

    languageButtonText: {
        fontSize: 14,
        fontWeight: '600',
        color: '#a56461',
    },

    languageButtonTextActive: {
        color: '#713f3c',
    },

    title: {
        fontSize: 40,
        fontWeight: 'bold',
        color: '#c97975',
        marginBottom: 40,
    },

    buttonScan: {
        width: '100%',
        maxWidth: 300,
        height: 58,
        backgroundColor: '#f8ad9d',
        borderRadius: 14,
        marginBottom: 18,
        justifyContent: 'center',
        alignItems: 'center',
        elevation: 3,
    },

    buttonScanText: {
        color: '#713f3c',
        fontSize: 18,
        fontWeight: 'bold',
    },

    logo: {
        width: 180,
        height: 130,
        marginBottom: 10,
    },

    buttonSettings: {
        backgroundColor: '#f8ad9d',
    },

    // LISTA SKŁADNIKÓW
    listTitle: {
        color: '#ffffff',
        fontSize: 23,
        fontWeight: 'bold',
        marginBottom: 10,
    },

    listSubtitle: {
        color: '#f8ad9d',
        fontSize: 14,
        marginBottom: 6,
    },

    listHint: {
        color: '#ffffff',
        fontSize: 13,
        marginTop: 10,
        marginBottom: 8,
    },

    ingredientItem: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: 'rgba(255,255,255,0.12)',
        padding: 13,
        borderRadius: 10,
        marginTop: 10,
    },

    ingredientItemContent: {
        flex: 1,
        paddingRight: 10,
    },

    ingredientItemName: {
        color: '#ffffff',
        fontSize: 16,
        fontWeight: 'bold',
    },

    ingredientItemStatus: {
        color: '#f8ad9d',
        fontSize: 13,
        marginTop: 4,
    },

    ingredientArrow: {
        color: '#f8ad9d',
        fontSize: 28,
    },

    // SZCZEGÓŁY SKŁADNIKA
    backButton: {
        marginBottom: 20,
        paddingVertical: 8,
    },

    backButtonText: {
        color: '#f8ad9d',
        fontSize: 16,
        fontWeight: 'bold',
    },

    ingredientTitle: {
        color: '#ffffff',
        fontSize: 24,
        fontWeight: 'bold',
        marginBottom: 8,
    },

    ingredientCommonName: {
        color: '#f8ad9d',
        fontSize: 17,
        marginBottom: 18,
    },

    detailHeading: {
        color: '#f8ad9d',
        fontSize: 18,
        fontWeight: 'bold',
        marginTop: 18,
        marginBottom: 7,
    },

    detailText: {
        color: '#ffffff',
        fontSize: 15,
        lineHeight: 23,
        marginBottom: 7,
    },

    databaseDisclaimer: {
        color: '#cccccc',
        fontSize: 12,
        lineHeight: 18,
        marginTop: 25,
        marginBottom: 15,
        fontStyle: 'italic',
    },
});
