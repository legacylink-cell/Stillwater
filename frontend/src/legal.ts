import * as WebBrowser from "expo-web-browser";
import { Linking } from "react-native";

export const SUPPORT_EMAIL = "design@mozeid.com";
export const WEBSITE_URL = "https://stillwatercalmandsleep.com";
export const PRIVACY_URL = `${WEBSITE_URL}/privacy`;
// The website uses Apple's standard terms (EULA) as Stillwater's Terms of Use.
export const TERMS_URL = "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/";
export const SUPPORT_URL = `${WEBSITE_URL}/support`;
export const APPLE_EULA_URL = TERMS_URL;

export const openLink = (url: string) => WebBrowser.openBrowserAsync(url).catch(() => Linking.openURL(url));
export const contactSupport = () => Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=Stillwater%20support`);
