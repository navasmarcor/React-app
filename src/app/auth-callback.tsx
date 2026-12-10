import { Redirect } from 'expo-router';

/**
 * Google and Apple send the person back to reactapp://auth-callback. The sign-in window
 * usually catches that link itself; if the app opens it instead, go back to the start,
 * which leads to Home once the session is saved.
 */
export default function AuthCallback() {
  return <Redirect href="/" />;
}
