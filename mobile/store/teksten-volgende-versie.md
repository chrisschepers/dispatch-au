# Winkelteksten voor de versie met gratis helikopters (12-12-2026)

Keuze Chris 12-12: helikopters en blusvliegtuigen met hun route zijn gratis
op de kaart; volgen blijft Premium (tankermelding, vluchten van 7 dagen, alle
toestellen bij een brand, boten). Plaatsen pas met die build en na akkoord.
Wijzigingen ten opzichte van de huidige winkeltekst:

- FREE, nieuwe regel bovenaan: `• Rescue helicopters and water bombers live on the map, with the route they are flying`
- PREMIUM, de vliegtuigregel wordt: `• Follow the aircraft: an alert when a large air tanker takes off, every flight of the past week with the fires it worked on, and all aircraft at a fire`
- PREMIUM, nieuwe regel: `• Rescue boats live on the water`
- PREMIUM, nieuwe regel (13-12, incident volgen): `• Follow one incident: an alert at every change of a fire you care about, wherever it is`
- PREMIUM, volgorde: eerst "An alert for every incident near you", dan "Follow one incident", dan de toestellen, dan "No ads".
- What's New, extra zin (13-12): `New in Premium: follow one incident and get an alert at every change, and see on the map which aircraft is water bombing right now.`
- Promotional text (170): `Rescue helicopters and water bombers are now free on the map, with the route they fly. Premium adds an alert for every incident and when a large air tanker takes off.`
- Abonnementsomschrijving (55): `Every incident, tanker alerts, no ads, 5 extra places`
- What's New: `Rescue helicopters and water bombers are now free for everyone: see them live on the map with the route they are flying. Premium adds an alert when a large air tanker takes off and every flight of the past week.`

---

# Winkelteksten voor de versie met gebieden, plekken en Premium

Concept van 19-11-2026, **nog nergens geplaatst**. Hoort bij de eerste build
waarin de app gratis is en Premium de extra's ontgrendelt. Plaatsen pas met
die build en na akkoord van Chris.

Uitgangspunten (audit 19-11):
- Het gezicht van de app: blusvliegtuigen en reddingsboten, dat heeft geen
  officiële app.
- Rust: zelf kiezen hoe ver je per dienst kijkt, in plaats van een stroom
  meldingen.
- Aansluiten op AusAlert: dat bericht zegt dat er iets is, de app laat zien
  wat en waar. Nooit de indruk wekken dat de app bij AusAlert of een overheid
  hoort; de regel "Not a government app" blijft bovenaan staan.
- Geen namen van andere apps in tekst of trefwoorden.

## App Store (en-AU)

**Subtitle** (30): `Warnings, fires, floods, live`

**Promotional text** (170):
`Now free. See the warning area on the map and whether your place is inside it. Premium adds alerts for every incident, 5 extra places and the aircraft at a fire.`

**Keywords** (100):
`bushfire,flood,warning,alert,emergency,fire,storm,cyclone,cfa,rfs,ses,vic,nsw,qld,map,tanker,rescue`

**Description:**

Is my place inside the warning area? Emergencies Near Me shows every official warning as an area on the map, in the yellow, orange and red of the Australian Warning System, and tells you when your place is inside one.

Got an emergency alert on your phone? Open the app to see what is happening, where it is and how far from you.

FREE
• Warning areas on the map: Advice, Watch and Act and Emergency Warning
• "You are inside this warning area" for where you are or a place you pick
• Alerts for official warnings at your place
• Every incident the agencies publish, in a list and on the map: bushfires, floods, storms, road crashes and hazmat
• Victoria, New South Wales, Queensland, South Australia and the ACT in one app

PREMIUM
• No ads
• An alert for every incident near you, often before there is an official warning
• Watch 5 extra places in any state: home, the beach house, your parents
• Aircraft and rescue boats live on the map: water bombers, rescue helicopters, the Flying Doctor and marine rescue. See which aircraft work a fire, their flights of the past week, and get an alert when a large air tanker takes off
• Your own distance per service: bushfires from 100 km, road crashes only within 10. Fewer alerts, and none you did not want
• Emergency Warnings anywhere in Australia

Premium is a yearly subscription with a free trial. Payment goes through your Apple Account, and the subscription renews every year unless you cancel at least 24 hours before the end of the period. Manage or cancel it in your Apple Account settings.

Not a government app: Emergencies Near Me is an independent app. It does not represent any government, government agency or emergency service, and is not affiliated with or endorsed by them. Incident information can be delayed or incomplete. In an emergency, call 000. Always follow the advice of official emergency services.

Coverage depends on what each state publishes. Ambulance calls are only published in the ACT, and police incidents are not published.

Terms of Use: https://www.apple.com/legal/internet-services/itunes/dev/stdeula/
Privacy Policy: https://emergenciesnearme.online/privacy

**Abonnement in App Store Connect** (`premium_year`)
- Display name: `Emergencies Near Me Premium`
- Description (55): `No ads, every incident, 5 extra places, aircraft`

**Notitie voor App Review** (aanvullen bij indienen):
`The app is now free to use. The free version shows Google AdMob banners between incidents and at the bottom of an incident, never next to a Watch and Act or Emergency Warning. Ads are personalised only after the user allows tracking in the App Tracking Transparency prompt, which is shown once before the first ad (after Google's consent message in Europe); otherwise they are non-personalised. The subscription removes the ads and unlocks optional features (Settings > Emergencies Near Me Premium). The Premium screen opens once after the introduction and can be closed with "Not now".`

**App Privacy in App Store Connect** (bij indienen bijwerken; gepersonaliseerd
met tracking sinds 20-11, keuze Chris):
- Gebruikt om je te volgen (tracking): Identificatoren > Apparaat-ID
  (advertentie-ID), Gebruiksgegevens > Advertentiegegevens; doel
  "Advertenties van derden".
- Niet gekoppeld aan de gebruiker, niet voor tracking, doel "Advertenties
  van derden" en "Analyse": Locatie > Globale locatie (IP), Gebruiksgegevens
  > Productinteractie, Diagnostiek > Prestatiegegevens.
- De app vraagt ATT; de tekst staat in app.config.ts.

**Google Play** (vóór de eerste upload met reclame): App-inhoud >
Advertenties = "Ja, mijn app bevat advertenties"; Advertentie-ID = ja,
voor "Advertenties of marketing" (AD_ID staat sinds 20-11 in de manifest);
Gegevensveiligheid erbij: Apparaat- of andere ID's, Locatie (geschatte),
App-activiteit (app-interacties) en App-info en -prestaties, verzameld en
gedeeld (met Google) voor Advertenties of marketing, Analyse en
Fraudepreventie; tijdelijk verwerkt: nee; verplicht (de gratis versie laadt
de reclame).

## Google Play (en-AU)

**Short description** (80): `See the warning area on the map, and whether your place is inside it.`

**Full description:** dezelfde tekst als de App Store hierboven, met deze verschillen:
- het blok PREMIUM blijft staan (Android verkoopt Premium sinds 20-11); in de alinea over betalen "Apple Account" vervangen door: `Premium is a yearly subscription with a free trial. Payment goes through your Google Play account, and the subscription renews every year unless you cancel. Manage or cancel it in Google Play > Payments & subscriptions.`;
- de regel over meldingen alleen opnemen als de build push heeft (vanaf build 12);
- het blok "Sources" met de vijf .gov.au-links uit `play/beschrijving-en-AU-productie.txt` onderaan laten staan: dat eiste Google op 26-10.

## Screenshots (volgorde)
1. Warning area op de kaart, met "You are inside this Watch and Act area"
2. Aircraft at the fire
3. Rescue boats on the water
4. Places you watch (Premium)
5. Your own distance per service
