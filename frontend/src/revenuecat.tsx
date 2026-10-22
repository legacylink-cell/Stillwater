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

function getRevenueCatApiKey() {
  if (!REVENUECAT_TEST_API_KEY || !REVENUECAT_IOS_API_KEY || !REVENUECAT_ANDROID_API_KEY) {
    throw new Error("RevenueCat public API keys not found");
  }
  if (isTestStore) return REVENUECAT_TEST_API_KEY;
  if (Platform.OS === "ios") return REVENUECAT_IOS_API_KEY;
  if (Platform.OS === "android") return REVENUECAT_ANDROID_API_KEY;
  return REVENUECAT_TEST_API_KEY;
}

export function initializeRevenueCat() {
  if (!rcEnabled) return;
  Purchases.setLogLevel(__DEV__ ? LOG_LEVEL.DEBUG : LOG_LEVEL.WARN);
  Purchases.configure({ apiKey: getRevenueCatApiKey() });
}

function useSubscriptionContext(userId: string | null) {
  const queryClient = useQueryClient();
  const [boundUser, setBoundUser] = useState<string | null>(null);
  const [identityError, setIdentityError] = useState<string | null>(null);
  const infoKey = ["revenuecat", "customer-info", boundUser];

  // Bind RevenueCat identity to our backend user id on every auth path.
  useEffect(() => {
    if (!rcEnabled) return;
    let cancelled = false;
    (async () => {
      try {
        if (userId && boundUser !== userId) {
          const { customerInfo } = await Purchases.logIn(userId);
          if (cancelled) return;
          queryClient.setQueryData(["revenuecat", "customer-info", userId], customerInfo);
          setBoundUser(userId);
          setIdentityError(null);
          console.log("[RevenueCat] identity bound:", customerInfo.originalAppUserId);
        } else if (!userId && boundUser) {
          await Purchases.logOut();
          if (!cancelled) setBoundUser(null);
        }
      } catch (e) {
        if (!cancelled) setIdentityError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, boundUser, queryClient]);

  const customerInfoQuery = useQuery({
    queryKey: infoKey,
    queryFn: () => Purchases.getCustomerInfo(),
    enabled: rcEnabled && !!boundUser,
    staleTime: 60 * 1000,
  });

  const offeringsQuery = useQuery({
    queryKey: ["revenuecat", "offerings"],
    queryFn: () => Purchases.getOfferings(),
    enabled: rcEnabled,
    staleTime: 300 * 1000,
  });

  useEffect(() => {
    if (!rcEnabled || !boundUser) return;
    const listener = (info: CustomerInfo) => queryClient.setQueryData(["revenuecat", "customer-info", boundUser], info);
    Purchases.addCustomerInfoUpdateListener(listener);
    return () => {
      Purchases.removeCustomerInfoUpdateListener(listener);
    };
  }, [queryClient, boundUser]);

  const purchaseMutation = useMutation({
    mutationFn: async (pkg: PurchasesPackage) => {
      const id = (await Purchases.getCustomerInfo()).originalAppUserId;
      if (id.startsWith("$RCAnonymousID:")) throw new Error("identity_not_ready");
      const { customerInfo } = await Purchases.purchasePackage(pkg);
      return customerInfo;
    },
  });

  const restoreMutation = useMutation({ mutationFn: () => Purchases.restorePurchases() });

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

  const info = customerInfoQuery.data;
  const hasEntitlement = info?.entitlements.active?.[REVENUECAT_ENTITLEMENT_IDENTIFIER] !== undefined;
  const previewUnlocked = previewUnlockAvailable && previewUnlock;
  const isSubscribed = FREE_FOR_ALL || hasEntitlement || previewUnlocked;
  const identityReady = !!info?.originalAppUserId && !info.originalAppUserId.startsWith("$RCAnonymousID:");

  return {
    customerInfo: info,
    offerings: offeringsQuery.data,
    offeringsError: offeringsQuery.error,
    isSubscribed,
    hasEntitlement,
    previewUnlocked,
    setPreviewUnlock,
    identityReady,
    identityError,
    // Still resolving whether the user is premium.
    isLoading: !previewUnlocked && rcEnabled && !identityError && (!boundUser || customerInfoQuery.isLoading),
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
  const value = useSubscriptionContext(user?.user_id ?? null);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useSubscription() {
  const ctx = useContext(Context);
  if (!ctx) throw new Error("useSubscription must be used within a SubscriptionProvider");
  return ctx;
}
