import * as WebBrowser from "expo-web-browser";
import { Linking } from "react-native";

export const SUPPORT_EMAIL = "design@mozeid.com";
export const PRIVACY_URL = "https://venerable-starlight-b788fa.netlify.app";
export const TERMS_URL = "https://superb-kashata-d4b6b1.netlify.app";
export const SUPPORT_URL = "https://hilarious-starburst-1f0104.netlify.app";
export const APPLE_EULA_URL = "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/";

export const openLink = (url: string) => WebBrowser.openBrowserAsync(url).catch(() => Linking.openURL(url));
export const contactSupport = () => Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=Stillwater%20support`);
