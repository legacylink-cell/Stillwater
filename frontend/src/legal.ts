import * as WebBrowser from "expo-web-browser";
import { Linking } from "react-native";

import { API_URL } from "@/src/api";

export const SUPPORT_EMAIL = "moh_abouzeid@hotmail.com";
export const PRIVACY_URL = `${API_URL}/legal/privacy`;
export const TERMS_URL = `${API_URL}/legal/terms`;
export const APPLE_EULA_URL = "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/";

export const openLink = (url: string) => WebBrowser.openBrowserAsync(url).catch(() => Linking.openURL(url));
export const contactSupport = () => Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=Stillwater%20support`);
