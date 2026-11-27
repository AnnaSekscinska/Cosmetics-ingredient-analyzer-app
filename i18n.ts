
import i18n from 'i18next';
import {initReactI18next} from 'react-i18next';

const resources = {
    pl: {
        translation: {
            scanImage: 'Skanuj skład',
            uploadImage: 'Wybierz zdjęcie',
            ingredients: 'Skład kosmetyku',
            rating: 'Ocena',
            allergenicity: 'Alergenność',
            noDescription: 'Brak opisu w bazie',
            scanning: 'Trwa skanowanie...',
            language: 'Język',
        },
    },
    en: {
        translation: {
            scanImage: 'Scan ingredients',
            uploadImage: 'Upload image',
            ingredients: 'Ingredient List',
            rating: 'Rating',
            allergenicity: 'Allergenicity',
            noDescription: 'No description available',
            scanning: 'Scanning...',
            language: 'Language',
        },
    },
};

i18n
    .use(initReactI18next)
    .init({
        resources,
        lng: 'pl',
        fallbackLng: 'pl',
        interpolation: {
            escapeValue: false,
        },
        react: {
            useSuspense: false,
        },
    });

export default i18n;
