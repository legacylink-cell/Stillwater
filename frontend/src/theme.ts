// Design tokens for this app. Light theme only. Values from /app/design_guidelines.json.
// A plain key is a background; its `on` partner is the text/icon color on top of it.

import { useMemo } from "react";
import { Appearance, Platform, StyleSheet, useColorScheme } from "react-native";

export type ColorScheme = "light" | "dark";

const light = {
  surface: "#F9F6F0",
  onSurface: "#2C2A28",
  surfaceSecondary: "#F2EFEB",
  onSurfaceSecondary: "#3E3B39",
  surfaceTertiary: "#EAE5DE",
  onSurfaceTertiary: "#4F4B49",
  surfaceInverse: "#2C2A28",
  onSurfaceInverse: "#F9F6F0",
  muted: "#8A847F",

  brand: "#7D8F7A",
  onBrand: "#FFFFFF",
  brandPrimary: "#7D8F7A",
  onBrandPrimary: "#FFFFFF",
  brandSecondary: "#D0A994",
  onBrandSecondary: "#2C2A28",
  brandTertiary: "#C3C9BC",
  onBrandTertiary: "#2C2A28",

  success: "#8C9D81",
  onSuccess: "#FFFFFF",
  warning: "#D6B885",
  onWarning: "#2C2A28",
  error: "#C9847A",
  onError: "#FFFFFF",
  errorText: "#9E4F44", // error message text on light surfaces (readable contrast)
  info: "#95A3AD",
  onInfo: "#FFFFFF",

  // Kids corner: soft, warm play accents that still sit in the earthy palette
  kidsSun: "#E9C27A",
  onKidsSun: "#2C2A28",
  kidsSky: "#A9C3CF",
  onKidsSky: "#2C2A28",
  kidsBerry: "#E3A59B",
  onKidsBerry: "#2C2A28",
  kidsMint: "#BFE3CF",
  onKidsMint: "#2C2A28",
  kidsLilac: "#D8CDEF",
  onKidsLilac: "#2C2A28",
  kidsNight: "#3D4A6D",
  onKidsNight: "#FFF7E6",
  kidsCream: "#FFF4DE",

  border: "#E2DCD1",
  borderStrong: "#C8BEB2",
  divider: "#E2DCD1",
};

export type ThemeColors = typeof light;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, "2xl": 32, "3xl": 48 };
export const radius = { sm: 6, md: 12, lg: 20, pill: 999 };
export const fonts = {
  display: Platform.select({ ios: "Georgia", android: "serif", default: "Georgia, serif" }) as string,
  kids: "Fredoka", // chunky, friendly; loaded in app/_layout.tsx
};

export const defaultScheme = "light" satisfies ColorScheme;

export const themes: { light: ThemeColors; dark?: ThemeColors } = { light };

export function setColorScheme(scheme: ColorScheme | null) {
  Appearance.setColorScheme?.(scheme ?? "unspecified");
}

setColorScheme?.(themes.dark ? null : defaultScheme);

export function useTheme(): { scheme: ColorScheme; colors: ThemeColors } {
  const system = useColorScheme();
  const scheme: ColorScheme = (system === "light" || system === "dark") && themes[system] ? system : defaultScheme;
  return { scheme, colors: themes[scheme] ?? themes.light };
}

type NamedStyles = Parameters<typeof StyleSheet.create>[0];

export function makeStyles<T extends NamedStyles>(factory: (colors: ThemeColors) => T): () => Readonly<T> {
  return function useStyles(): Readonly<T> {
    const { colors } = useTheme();
    return useMemo(() => StyleSheet.create(factory(colors)), [colors]);
  };
}
