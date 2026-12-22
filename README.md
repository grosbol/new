# Nøgleskab

En KeePass-kompatibel adgangskodeboks til web, Android og iOS, bygget af én kodebase.
Alt ligger i en almindelig `.kdbx`-fil. Der er ingen server og ingen konto.

## Hvad den kan

- Opretter KDBX 4.1 og åbner KDBX 3.1/4.x fra KeePass, KeePassXC, KeePassDX, Strongbox m.fl.
- Poster, mapper, tags, ekstra felter, vedhæftninger, udløb, historik og papirkurv
- Engangskoder (TOTP og Steam), også fra KeePass 2 og ældre plugins. QR-koder læses fra et billede
- Generator til adgangskoder og ordsætninger
- Sikkerhedstjek: svage, genbrugte og udløbne koder, samt valgfrit opslag efter læk
- Nøglefil (KeePass 2.0-format) og biometrisk oplåsning
- Fletter kopier fra flere enheder. På Chrome og Edge kan den gemme direkte i en fil på disken
- Dansk og engelsk, lyst og mørkt tema, virker offline

## Standarder

| Område | Valg |
| --- | --- |
| Filformat | KDBX 4.1, AES-256 eller ChaCha20, HMAC-SHA-256 |
| Nøgleafledning | Argon2id, 64 MiB, 3 gennemløb, 4 baner (RFC 9106) |
| Hovedadgangskode | Mindst 15 tegn, ingen krav til tegntyper, ingen tvungne skift (NIST SP 800-63B-4) |
| Engangskoder | RFC 6238 |
| Biometri på web | WebAuthn PRF, HKDF-SHA-256 og AES-256-GCM |
| Biometri på mobil | Android Keystore og iOS Keychain. Bortfalder hvis der tilmeldes ny biometri |
| Læktjek | Have I Been Pwned med k-anonymitet og padding, kun når du selv trykker |
| Tilgængelighed | WCAG 2.2 AA, tjekket automatisk med axe |
| Web | PWA med streng Content Security Policy |

## Kom i gang

Kræver Node 24.

```bash
npm install
npm run dev          # udvikling
npm test             # kerne og kompatibilitet (kræver pykeepass, ellers springes den over)
npm run build
npm run test:e2e     # browsertest mod den færdige udgave
```

`dist/` kan lægges på en hvilken som helst statisk webserver med HTTPS. `public/_headers` virker
direkte på Netlify og Cloudflare Pages. Andre steder skal de samme headere sættes op i serveren.

### Android og iOS

```bash
npm run sync
npx cap open android   # Android Studio
npx cap open ios       # Xcode, kun på Mac
```

App-id'et er `app.noegleskab`. Skift det i `capacitor.config.ts`, `android/app/build.gradle` og Xcode,
før appen udgives. Autofyld-udvidelsens id skal begynde med appens (`<app-id>.autofill`), og gruppen
`group.app.noegleskab` skal skiftes i `App.entitlements` og `AutofillStore.swift`. Ikoner laves ud fra `public/icon.svg` med `npm run icons`.

## Autofyld

Slås til under Indstillinger i en åben hvælving.

- **Android:** En `AutofillService` finder login-felterne og tilbyder at åbne Nøgleskab. Tjenesten kender
  ingen koder. De læses først, når du har låst op og valgt en post. Domænet tages kun for gode varer fra
  kendte browsere, og de kendes på pakkenavnet, ikke på deres signatur.
- **iOS:** Udvidelsen kan ikke køre appens kode, så den får sin egen liste over navne, koder og
  websteder, krypteret med AES-256-GCM. Nøglen ligger i Keychain og kræver Face ID eller Touch ID.
  Listen kan derfor åbnes med biometri, selv om hvælvingen er låst. iOS får brugernavne og websteder
  for at kunne vise forslag over tastaturet. Slår du autofyld fra, slettes det hele.

En post foreslås på sit eget domæne og dets underdomæner, og aldrig på en ukrypteret side, medmindre
postens adresse selv er `http://`. En app foreslås ud fra `androidapp://pakkenavn` i feltet Webadresse
eller i et ekstra felt med navnet `KP2A_URL`.

## Opbygning

- `src/core/` er alt uden brugerflade: format, krypto, lager, session
- `src/ui/` er React-brugerfladen, `src/i18n.ts` teksterne
- `android/` og `ios/` er de native projekter med plugins til udklipsholder og autofyld

## Begrænsninger

- Autofyld findes på Android og iOS, ikke som browserudvidelse på computeren. Nye logins gemmes ikke
  automatisk, og på iOS udfyldes engangskoder ikke
- Adgangsnøgler (passkeys) i filen bevares og vises, men kan ikke bruges til login herfra
- Ingen skysynkronisering. På mobil flyttes hvælvingen med "Gem en kopi" og "Flet en kopi ind"
- YubiKey challenge-response understøttes ikke
- JavaScript kan ikke garantere at hemmeligheder slettes fra hukommelsen. Låsning fjerner
  referencerne, men tidspunktet bestemmer browseren
- Koden er ikke gennemgået af en uafhængig sikkerhedsekspert

Ordlisten er EFF's Large Wordlist (CC BY 3.0 US).
