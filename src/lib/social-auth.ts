import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

import { SITE_URL } from './config';
import { supabase } from './supabase';

export type SocialProvider = 'apple' | 'google';

/** What happened: signed in, the person closed the window, or something failed (with a message). */
export type SocialResult = { ok: true } | { ok: false; canceled: true } | { ok: false; canceled?: false; message?: string };

// Lets the sign-in window close itself when it comes back to the web app.
WebBrowser.maybeCompleteAuthSession();

/** Where Google or Apple send the person back after they approve. Each one must be listed in Supabase > Authentication > URL Configuration. */
export function redirectUrl() {
  if (Platform.OS === 'web') {
    const origin = typeof window === 'undefined' ? SITE_URL : window.location.origin;
    // On GitHub Pages the app lives under /React-app, so come back to the same place.
    return SITE_URL.startsWith(origin) ? SITE_URL : origin;
  }
  // reactapp://auth-callback in the real app, exp://…/--/auth-callback in Expo Go.
  return Linking.createURL('auth-callback');
}

export function signInWith(provider: SocialProvider): Promise<SocialResult> {
  if (provider === 'apple' && Platform.OS === 'ios') return appleNative();
  return Platform.OS === 'web' ? oauthWeb(provider) : oauthInBrowser(provider);
}

/** iPhone: Apple's own sign-in sheet, then hand Apple's token to Supabase. */
async function appleNative(): Promise<SocialResult> {
  if (!(await AppleAuthentication.isAvailableAsync())) return oauthInBrowser('apple');
  // Apple gets the hashed nonce, Supabase gets the raw one and checks they match.
  const rawNonce = Crypto.randomUUID();
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce: hashedNonce,
    });
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') return { ok: false, canceled: true };
    return { ok: false, message: (e as Error).message };
  }
  if (!credential.identityToken) return { ok: false };
  const { error } = await supabase.auth.signInWithIdToken({ provider: 'apple', token: credential.identityToken, nonce: rawNonce });
  if (error) return { ok: false, message: error.message };
  // Apple shares the name only the first time, and it is not inside the token, so save it now.
  const name = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(' ');
  if (name) await supabase.auth.updateUser({ data: { name, full_name: name } }).catch(() => {});
  return { ok: true };
}

/** Web: go to Google or Apple in this tab; Supabase reads the session from the address when the person comes back. */
async function oauthWeb(provider: SocialProvider): Promise<SocialResult> {
  const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: redirectUrl() } });
  return error ? { ok: false, message: error.message } : { ok: true };
}

/** Phones (Google everywhere, Apple on Android): open a secure browser sheet and read the session from the link it returns. */
async function oauthInBrowser(provider: SocialProvider): Promise<SocialResult> {
  const redirectTo = redirectUrl();
  const { data, error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo, skipBrowserRedirect: true } });
  if (error || !data.url) return { ok: false, message: error?.message };
  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return { ok: false, canceled: true };
  return sessionFromUrl(result.url);
}

/** Supabase puts the tokens after # (or a one-time code after ?) in the link it sends back. */
export async function sessionFromUrl(url: string): Promise<SocialResult> {
  const params = new URLSearchParams();
  const [beforeHash, hash = ''] = url.split('#');
  const query = beforeHash.split('?')[1] ?? '';
  for (const part of [query, hash]) new URLSearchParams(part).forEach((v, k) => params.set(k, v));

  const failed = params.get('error_description') ?? params.get('error');
  if (failed) return { ok: false, message: failed.replace(/\+/g, ' ') };

  const access_token = params.get('access_token');
  const refresh_token = params.get('refresh_token');
  if (access_token && refresh_token) {
    const { error } = await supabase.auth.setSession({ access_token, refresh_token });
    return error ? { ok: false, message: error.message } : { ok: true };
  }
  const code = params.get('code');
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    return error ? { ok: false, message: error.message } : { ok: true };
  }
  return { ok: false };
}
