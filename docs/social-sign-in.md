# Turning on Apple and Google sign-in

The app code is ready. These steps happen in the Apple, Google and Supabase websites and need your accounts.
Your Supabase project is `wvsedwlezvvwtogugmtn`, so its callback address is:

```
https://wvsedwlezvvwtogugmtn.supabase.co/auth/v1/callback
```

## 1. Supabase: allow the return addresses

Supabase > Authentication > URL Configuration > Redirect URLs. Add each of these:

- `https://navasmarcor.github.io/React-app` (the web app)
- `reactapp://auth-callback` (the iPhone and Android app)
- `exp://**` (only while testing in Expo Go)
- `http://localhost:8081` (only while testing in a browser on your computer)

If an address is missing, Supabase sends people to the Site URL instead and they land signed out.

## 2. Google

1. Go to https://console.cloud.google.com, create a project (for example "React App"), and open **Google Auth Platform**.
2. **Branding**: app name "React App", your support email, and the logo. Under Authorized domains add `supabase.co` and `navasmarcor.github.io`.
3. **Audience**: choose External, then **Publish app** when you are ready for everyone (in Testing only listed test users can sign in).
4. **Data Access**: add the scope `openid` (email and profile are already there).
5. **Clients** > Create client > **Web application**.
   - Authorized JavaScript origins: `https://navasmarcor.github.io` and, for testing, `http://localhost:8081`.
   - Authorized redirect URIs: `https://wvsedwlezvvwtogugmtn.supabase.co/auth/v1/callback`
6. Copy the **Client ID** and **Client secret**.
7. Supabase > Authentication > Sign In / Providers > **Google**: turn it on, paste both, Save.

The iPhone and Android apps use this same web client, because sign-in happens in a secure browser sheet.

## 3. Apple

You need a paid Apple Developer account (https://developer.apple.com/account).

1. **Team ID**: Membership details, copy the 10-character Team ID.
2. **App ID**: Certificates, Identifiers & Profiles > Identifiers > App IDs. Open `com.navasmarcor.reactapp` (create it if it is not there) and tick **Sign in with Apple**. Save.
3. **Services ID** (for the web and Android): Identifiers > + > Services IDs. Identifier `com.navasmarcor.reactapp.web`, description "React App". Save, open it, tick **Sign in with Apple** > Configure:
   - Primary App ID: `com.navasmarcor.reactapp`
   - Domains: `wvsedwlezvvwtogugmtn.supabase.co`
   - Return URLs: `https://wvsedwlezvvwtogugmtn.supabase.co/auth/v1/callback`
4. **Key**: Keys > + > name "React App Sign in with Apple", tick **Sign in with Apple**, Configure with the primary App ID, Continue, Register, **Download** the `AuthKey_XXXXXXXXXX.p8` file (you can only download it once) and note the Key ID. Keep this file private; never put it in the repository.
5. **Secret**: open https://supabase.com/docs/guides/auth/social-login/auth-apple, scroll to the secret generator, and enter the Team ID, Key ID, Services ID and the `.p8` file. It gives you a long secret.
6. Supabase > Authentication > Sign In / Providers > **Apple**: turn it on.
   - Client IDs, in this order: `com.navasmarcor.reactapp.web,com.navasmarcor.reactapp,host.exp.Exponent`
     (the first is for the web and Android, the second for the iPhone app, the third only for testing in Expo Go).
   - Secret Key: paste the secret from step 5. Save.
7. **Put a reminder in your calendar for 5 months from today**: the Apple secret expires after 6 months. Make a new one with step 5 and paste it into Supabase, or Apple sign-in stops working on the web and Android. (The iPhone sign-in does not use it.)

## 4. Test

- **Web**: `npx expo start`, press `w`, tap Continue with Google, then Continue with Apple.
- **iPhone**: both work in Expo Go (that is why `host.exp.Exponent` is in the Apple Client IDs). For the real app, make a new build, since Sign in with Apple adds a native capability: `npx eas-cli@latest build --profile development --platform ios`.
- **Android**: both buttons open a browser sheet and come back to the app.

New people who sign in with Google or Apple start as athletes with an empty profile, the same as an email sign-up.
