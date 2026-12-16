import type { CapacitorConfig } from '@capacitor/cli';

/* «ЖК Панорама»: оболочка вокруг веб-витрины.
   - по умолчанию грузится встроенная сборка web (web/dist-native, её делает `npm run build:web` с VITE_NATIVE=1);
   - CAP_SERVER_URL=http://192.168.1.10:5173/app/ — режим разработки: оболочка открывает живой vite-сервер (нужен http, поэтому cleartext);
   - адрес API для встроенной сборки задаётся при сборке web: VITE_API_BASE=https://zhk.example.kz (тот же сервер отдаёт /api и /static). */
const devUrl = process.env.CAP_SERVER_URL;

const config: CapacitorConfig = {
  appId: 'kz.zhk.panorama',
  appName: 'ЖК Панорама',
  webDir: '../web/dist-native',
  backgroundColor: '#0a0f1e',
  ...(devUrl
    ? { server: { url: devUrl, cleartext: devUrl.startsWith('http://') } }
    : { server: { androidScheme: 'https' } }),
  plugins: {
    SplashScreen: { launchAutoHide: false, backgroundColor: '#0a0f1e', showSpinner: false, androidScaleType: 'CENTER_CROP' },
    StatusBar: { style: 'DARK', backgroundColor: '#0a0f1e', overlaysWebContent: false },
  },
  android: { allowMixedContent: false },
  ios: { contentInset: 'never', backgroundColor: '#0a0f1e' },
};

export default config;
