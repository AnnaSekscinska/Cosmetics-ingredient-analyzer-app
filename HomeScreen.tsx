
import React from 'react';
import {
    View,
    Text,
    TouchableOpacity,
    Image,
} from 'react-native';

import LinearGradient from 'react-native-linear-gradient';
import {SafeAreaView} from 'react-native-safe-area-context';

import {useNavigation} from '@react-navigation/native';
import {NativeStackNavigationProp} from '@react-navigation/native-stack';
import {useTranslation} from 'react-i18next';

import {styles} from './style';

type RootStackParamList = {
    Home: undefined;
    Scan: undefined;
    UploadImage: undefined;
};

type NavigationProp =
    NativeStackNavigationProp<RootStackParamList, 'Home'>;

export function HomeScreen() {
    const navigation = useNavigation<NavigationProp>();
    const {t, i18n} = useTranslation();

    const isPolish = i18n.language.startsWith('pl');

    return (
        <LinearGradient
            colors={['#ffffff', '#fff5f0', '#f8ad9d']}
            locations={[0, 0.5, 1]}
            start={{x: 0, y: 0}}
            end={{x: 0, y: 1}}
            style={styles.homeGradient}>

            <SafeAreaView style={styles.homeContainer}>

                <View style={styles.languageSwitcher}>

                    <TouchableOpacity
                        style={[
                            styles.languageButton,
                            isPolish && styles.languageButtonActive,
                        ]}
                        onPress={() => i18n.changeLanguage('pl')}>

                        <Text style={[
                            styles.languageButtonText,
                            isPolish && styles.languageButtonTextActive,
                        ]}>
                            PL
                        </Text>

                    </TouchableOpacity>

                    <TouchableOpacity
                        style={[
                            styles.languageButton,
                            !isPolish && styles.languageButtonActive,
                        ]}
                        onPress={() => i18n.changeLanguage('en')}>

                        <Text style={[
                            styles.languageButtonText,
                            !isPolish && styles.languageButtonTextActive,
                        ]}>
                            ENG
                        </Text>

                    </TouchableOpacity>

                </View>

                <View style={styles.homeContent}>

                    <Image
                        style={styles.logo}
                        source={require('./logoINCI.png')}
                        resizeMode="contain"
                    />

                    <Text style={styles.title}>
                        INCiLens
                    </Text>

                    <TouchableOpacity
                        style={styles.buttonScan}
                        onPress={() => navigation.navigate('Scan')}>

                        <Text style={styles.buttonScanText}>
                            {t('scanImage')}
                        </Text>

                    </TouchableOpacity>

                    <TouchableOpacity
                        style={styles.buttonScan}
                        onPress={() => navigation.navigate('UploadImage')}>

                        <Text style={styles.buttonScanText}>
                            {t('uploadImage')}
                        </Text>

                    </TouchableOpacity>

                </View>

            </SafeAreaView>
        </LinearGradient>
    );
}
