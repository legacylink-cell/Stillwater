import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { createContext, useContext, useEffect, useState } from "react";
import { Platform } from "react-native";
import Purchases, { LOG_LEVEL, type CustomerInfo, type PurchasesPackage } from "react-native-purchases";

import { useAuth } from "@/src/auth";
import { storage } from "@/src/utils/storage";

// PREVIEW-ONLY testing switch. `__DEV__` is false in published / App Store builds,
// so this can never unlock Premium for real users.
export const previewUnlockAvailable = __DEV__;
// Launch period: every feature is free for everyone. Set to false to turn Premium back on.
export const FREE_FOR_ALL = false;
const PREVIEW_UNLOCK_KEY = "preview_unlock_all";

const REVENUECAT_TEST_API_KEY = process.env.EXPO_PUBLIC_REVENUECAT_TEST_API_KEY;
const REVENUECAT_IOS_API_KEY = process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY;
const REVENUECAT_ANDROID_API_KEY = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY;

export const REVENUECAT_ENTITLEMENT_IDENTIFIER = "pro";
export const rcEnabled = Platform.OS !== "web" || __DEV__; // web preview uses the Test Store
export const isTestStore = Platform.OS === "web" || __DEV__;

// Only the key for the running platform is required.
function getRevenueCatApiKey() {
  const key = isTestStore ? REVENUECAT_TEST_API_KEY : Platform.OS === "ios" ? REVENUECAT_IOS_API_KEY : REVENUECAT_ANDROID_API_KEY;
  if (!key) throw new Error(`RevenueCat public API key missing for ${isTestStore ? "test store" : Platform.OS}`);
  return key;
}

export function initializeRevenueCat() {
  if (!rcEnabled) return;
  try {
    Purchases.setLogLevel(__DEV__ ? LOG_LEVEL.DEBUG : LOG_LEVEL.WARN);
    Purchases.configure({ apiKey: getRevenueCatApiKey() });
  } catch (e) {
    console.warn("[RevenueCat] configure failed:", e);
  }
}

const LOGIN_TIMEOUT_MS = 5000;
const withTimeout = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error(`timed out after ${ms}ms`)), ms))]);

function useSubscriptionContext(userId: string | null, promoUntil: string | null) {
  const queryClient = useQueryClient();
  const [boundUser, setBoundUser] = useState<string | null>(null);
  const [identityError, setIdentityError] = useState<string | null>(null);
  const [relink, setRelink] = useState(0); // bump to force another logIn attempt
  // Newest CustomerInfo from purchase / restore / RevenueCat's update listener, whoever the RC user is.
  const [latest, setLatest] = useState<CustomerInfo | null>(null);
  const infoKey = ["revenuecat", "customer-info", boundUser ?? "anonymous"];
  useEffect(() => {
    setLatest(null);
    // Never show the previous person's subscription to the next one on this device.
    queryClient.removeQueries({ queryKey: ["revenuecat", "customer-info"] });
  }, [userId, queryClient]);

  // Bind RevenueCat identity to our backend user id on every auth path; retries with backoff on failure.
  useEffect(() => {
    if (!rcEnabled) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const link = async (attempt: number) => {
      try {
        if (userId && boundUser !== userId) {
          const { customerInfo } = await Purchases.logIn(userId);
          if (cancelled) return;
          queryClient.setQueryData(["revenuecat", "customer-info", userId], customerInfo);
          setBoundUser(userId);
          setIdentityError(null);
          console.log("[RevenueCat] identity bound:", await Purchases.getAppUserID());
        } else if (!userId && boundUser) {
          await Purchases.logOut();
          if (!cancelled) setBoundUser(null);
        }
      } catch (e) {
        console.warn(`[RevenueCat] ${userId ? "logIn" : "logOut"} failed (attempt ${attempt + 1}):`, e);
        if (cancelled) return;
        if (!userId) {
          setBoundUser(null);
          return;
        }
        setIdentityError(e instanceof Error ? e.message : String(e));
        if (attempt < 6) timer = setTimeout(() => link(attempt + 1), Math.min(30000, 2000 * 2 ** attempt));
      }
    };
    link(0);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [userId, boundUser, queryClient, relink]);

  const customerInfoQuery = useQuery({
    queryKey: infoKey,
    queryFn: () =>
      Purchases.getCustomerInfo().catch((e) => {
        console.warn("[RevenueCat] getCustomerInfo failed:", e);
        throw e;
      }),
    enabled: rcEnabled,
    staleTime: 60 * 1000,
  });

  const offeringsQuery = useQuery({
    queryKey: ["revenuecat", "offerings"],
    queryFn: () =>
      Purchases.getOfferings().catch((e) => {
        console.warn("[RevenueCat] getOfferings failed:", e);
        throw e;
      }),
    enabled: rcEnabled,
    staleTime: 300 * 1000,
  });

  // Listen always (also before logIn finishes) so a purchase shows up instantly.
  useEffect(() => {
    if (!rcEnabled) return;
    const listener = (info: CustomerInfo) => setLatest(info);
    Purchases.addCustomerInfoUpdateListener(listener);
    return () => {
      Purchases.removeCustomerInfoUpdateListener(listener);
    };
  }, []);

  const purchaseMutation = useMutation({
    // Try to link the signed-in user first (max LOGIN_TIMEOUT_MS). If that fails, still buy under the current
    // RevenueCat user; the next successful logIn transfers the purchase to the account.
    mutationFn: async (pkg: PurchasesPackage) => {
      let linked = false;
      if (userId) {
        try {
          linked = (await Purchases.getAppUserID()) === userId;
          if (!linked) {
            const { customerInfo } = await withTimeout(Purchases.logIn(userId), LOGIN_TIMEOUT_MS);
            queryClient.setQueryData(["revenuecat", "customer-info", userId], customerInfo);
            setBoundUser(userId);
            setIdentityError(null);
            linked = true;
          }
        } catch (e) {
          console.warn("[RevenueCat] logIn before purchase failed; purchasing under current RevenueCat user:", e);
        }
      }
      try {
        const { customerInfo } = await Purchases.purchasePackage(pkg);
        setLatest(customerInfo);
        console.log("[RevenueCat] purchase done; active entitlements:", Object.keys(customerInfo.entitlements.active));
        if (userId && !linked) setRelink((n) => n + 1);
        return customerInfo;
      } catch (e: any) {
        if (!e?.userCancelled) console.warn("[RevenueCat] purchasePackage failed:", e);
        throw e;
      }
    },
  });

  const restoreMutation = useMutation({
    mutationFn: () =>
      Purchases.restorePurchases()
        .then((info) => {
          setLatest(info);
          return info;
        })
        .catch((e) => {
          console.warn("[RevenueCat] restorePurchases failed:", e);
          throw e;
        }),
  });

  const [previewUnlock, setPreviewUnlockState] = useState(false);
  useEffect(() => {
    if (!previewUnlockAvailable) return;
    storage.getItem<boolean>(PREVIEW_UNLOCK_KEY, false).then((v) => setPreviewUnlockState(!!v));
  }, []);
  const setPreviewUnlock = (on: boolean) => {
    if (!previewUnlockAvailable) return;
    setPreviewUnlockState(on);
    storage.setItem(PREVIEW_UNLOCK_KEY, on);
  };

  const info = latest ?? customerInfoQuery.data;
  const hasEntitlement = info?.entitlements.active?.[REVENUECAT_ENTITLEMENT_IDENTIFIER] !== undefined;
  const previewUnlocked = previewUnlockAvailable && previewUnlock;
  // Free Premium from a promo code (granted by our server, independent of the App Store).
  const promoActive = !!promoUntil && new Date(promoUntil).getTime() > Date.now();
  const isSubscribed = FREE_FOR_ALL || hasEntitlement || promoActive || previewUnlocked;
  // True once Purchases.logIn(userId) has succeeded. (originalAppUserId stays the first anonymous id forever, so it can't be used.)
  const identityReady = !!userId && boundUser === userId;

  return {
    customerInfo: info,
    offerings: offeringsQuery.data,
    offeringsError: offeringsQuery.error,
    isSubscribed,
    hasEntitlement,
    promoActive,
    promoUntil,
    previewUnlocked,
    setPreviewUnlock,
    identityReady,
    identityError,
    // Still resolving whether the user is premium.
    isLoading: !previewUnlocked && !promoActive && rcEnabled && !latest && customerInfoQuery.isLoading,
    offeringsLoading: offeringsQuery.isLoading,
    purchase: purchaseMutation.mutateAsync,
    restore: restoreMutation.mutateAsync,
    isPurchasing: purchaseMutation.isPending,
    isRestoring: restoreMutation.isPending,
  };
}

type SubscriptionContextValue = ReturnType<typeof useSubscriptionContext>;
const Context = createContext<SubscriptionContextValue | null>(null);

export function SubscriptionProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const value = useSubscriptionContext(user?.user_id ?? null, user?.promo_premium_until ?? null);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useSubscription() {
  const ctx = useContext(Context);
  if (!ctx) throw new Error("useSubscription must be used within a SubscriptionProvider");
  return ctx;
}
