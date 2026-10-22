# Stillwater – iPhone Test Checklist & App Store Privacy Answers

## A. iPhone test checklist (use the NEW build after Publish)

### 1. Sign in
- [ ] Create an account with email + password, sign out, sign back in
- [ ] Sign in with Apple works (first time and second time)
- [ ] No "Emergent" or "Google" wording appears anywhere

### 2. Face ID
- [ ] Profile → turn on Face ID lock
- [ ] Close the app fully, reopen → Face ID prompt appears and unlocks

### 3. Meditations & audio
- [ ] Create an AI meditation → voice starts, ambient sound plays quietly underneath
- [ ] Script scrolls along with the voice until the end
- [ ] LOCK THE PHONE mid-meditation → voice and ambient keep playing
- [ ] While locked, controls show on the lock screen (if shown, pause/play works)
- [ ] Switch to another app → audio keeps playing
- [ ] Sleep timer 5 min → sound fades out and stops
- [ ] Change the voice in a session → restarts from the beginning in the new voice
- [ ] All 5 voice samples play (Profile → Guide voice)
- [ ] Phone on silent switch → audio still plays

### 4. Kids
- [ ] Kids story plays, can be favorited
- [ ] Balloon breathing works
- [ ] "Meltdown? Calm now" → pick Little ones / Big kids → steps auto-advance and speak, works in Airplane Mode

### 5. App icon shortcut
- [ ] Press and hold the Stillwater icon → "Calm now" → opens straight into Calm Now

### 6. Reminders
- [ ] Turn on daily reminder → permission prompt shows a friendly reason
- [ ] Set it 2 minutes ahead, lock the phone → notification arrives
- [ ] Evening check-in reminder arrives and opens the check-in
- [ ] Deny permission once → app still works, and offers "Open Settings"

### 7. Premium (use a Sandbox Apple ID, set in Settings → App Store → Sandbox Account)
- [ ] Free account: 3 AI meditations work, 4th shows the paywall
- [ ] Paywall shows $9.99/month, $79.99/year, 7-day free trial, Privacy + Terms links
- [ ] Start trial → Premium unlocks, Profile meter shows "X of 30 this month"
- [ ] Delete and reinstall the app → Restore purchases brings Premium back
- [ ] Breathing and timers work without Premium

### 8. Account & legal
- [ ] Profile → Privacy Policy, Terms, Contact Support all open correctly
- [ ] Profile → Privacy → turn off AI → AI features lock, breathing still works
- [ ] Profile → Delete account → account is gone, cannot sign back in with it

---

## B. App Store Connect → App Privacy answers

Checked against the data the app actually stores.

**Do you or your partners collect data from this app?** → **Yes**

**Is data used for tracking?** → **No** for every type (no ads, no tracking SDKs, no data sharing with data brokers)

| Data type (Apple category) | Collect? | Linked to user? | Purpose to select |
|---|---|---|---|
| Contact Info → **Name** | Yes | Yes | App Functionality |
| Contact Info → **Email Address** | Yes | Yes | App Functionality |
| User Content → **Other User Content** (mood notes, check-ins, About Me answers incl. children's first names/ages, created meditations & stories, content reports) | Yes | Yes | App Functionality, Product Personalization |
| Health & Fitness | **No** (moods are wellness journaling, not health records; leave unchecked) | – | – |
| Identifiers → **User ID** (account ID) | Yes | Yes | App Functionality |
| Purchases → **Purchase History** (subscription status via RevenueCat) | Yes | Yes | App Functionality |
| Usage Data → **Product Interaction** (sessions, streaks, monthly usage count) | Yes | Yes | App Functionality |
| Location, Contacts, Photos, Browsing, Search History, Financial Info, Sensitive Info, Diagnostics, Advertising Data | **No** | – | – |
| Face ID | **Not collected** (stays on the device) | – | – |

**Third parties to mention in Review Notes (not tracking):** Anthropic (writes scripts), OpenAI (creates the voice). Only mood, length, optional note, About Me answers and recent check-in moods are sent, and only after the user taps Allow. Name and email are never sent.

**Privacy Policy URL:** your Netlify `.../privacy.html` link (after it loads correctly)

**Age rating tips:** No user-to-user messaging, no web browsing. Answer "None" for violence/mature themes. "Made for Kids" category → **No** (the Kids area is used by parents with their child).
