# Google Sheet data check (Srinagar / Kolkata / Guwahati)

Ye checklist har baar use karein jab data check karna ho. Timing (kab) aap batayenge, wo neeche "Schedule" mein likh di jayegi.

## 1. Schedule (kab check karna hai)

> Abhi default: aap jo timing bataoge, wahi yahan bhara jayega.

| Kab | Kya check |
|---|---|
| Pehle din (pehle 100 forms ke baad) | Poori checklist ek baar |
| Har roz survey khatam hone par | Sections 2, 3 aur 4 |
| Har 1000 forms ke baad | Section 5 (cell limit) |
| Report ya analysis se pehle | Poori checklist |

## 2. Kaise check karein

1. **Dashboard kholein:** `dashboard/index.html`. Live panel mein Apps Script URL aur token bharein, city chunein, aur "Live load" dabayein.
2. **Sheet kholein** aur har mode ke tab ki row count note karein (header row chhod kar).
3. **Dono numbers milayein:** Sheet ke sab tabs ki rows ka total = dashboard ka "Total forms".
   - Dono same hain: theek hai.
   - Dashboard kam hai: load adhoora hai, dobara "Live load" karein.
   - Sheet kam hai: records sync nahi hue, app ka "to sync" count dekhein.

## 3. Kya check karna hai (har row ke liye)

| # | Check | Theek kaisa dikhta hai | Galat ho to |
|---|---|---|---|
| 1 | `_uid` (column A) | Har row ka alag ID hai | Duplicate: ek ko delete karein (sirf duplicate row) |
| 2 | `surveyor_id` | Khaali nahi, aur Surveyors tab ka ID hai | Blank: us surveyor ka login check karein |
| 3 | `resp_id` | `KOL-` / `SRI-` / `GWM-` se shuru hota hai | Galat prefix: city galat sheet mein gaya |
| 4 | `sheet` column | Tab ke naam se match karta hai (jaise "OD SP Bus Commuter") | Galat tab: mode galat chuna gaya |
| 5 | Group size | `tr_question16_ad` + `tr_question16_ch` = Today's plan ke persons | Persons kam: table count dekhein |
| 6 | Modes used | Format: `5 Auto, 13 Metro` | Sirf number ya khaali: bubbles dobara chunein |
| 7 | Places | Format: `Park Street; Belur Math` | Khaali: Q7 bhara nahi gaya |
| 8 | Date / time | `start_time`, `end_time` valid | Khaali ya ajeeb date: device ka time check karein |
| 9 | Formula injection | Cell `=`, `+`, `-` ya `@` se shuru na ho (agar ho to usse pehle `'` ho) | Formula chal sakta hai: cell ko text karein |

## 4. Har roz ka quick check (5 minute)

- [ ] Sheet mein aaj ki rows = app ke "saved" count (sab surveyors ka total)
- [ ] Dashboard "Duplicates (skip)" = 0 (ya bahut kam)
- [ ] Dashboard "Bina surveyor" = 0
- [ ] Surveyor-wise progress bar mein koi surveyor 0 par nahi (agar kaam kiya hai)
- [ ] Koi column mein sab blank nahi (column explorer se dekhein)

## 5. Cell limit (Sheet ki size)

- Sheet ki cells = rows × columns (sab tabs milakar).
- Third-party sources ke hisaab se limit **10 million cells** per spreadsheet hai (sab tabs milakar). Ek source 20 million ka claim karta hai, jo maine Google ke official page par confirm nahi kiya. Ise check karein: Google ka Sheets limits help page dekhein.
- Har 1000 forms ke baad: tabs ki rows × columns jodein. 8 million ke paas pahunche to aage naya sheet banane ka plan karein (rollover). Ye feature abhi bana nahi hai.

## 6. Agar kuch galat mile

1. Galat row ko delete na karein jab tak samajh na aaye ki kya hua. Pehle note karein: `_uid`, tab, surveyor.
2. Surveyor ke device par "to sync" count dekhein.
3. Lagatar problem ho to ruk kar supervisor ko batayein, aur record bhejein.

## Notes

- Ye checklist abhi English + Hinglish mein hai. Kisi aur language mein chahiye to bataiye.
- Sheet limit ka figure third-party sources se hai, official Google page se confirm nahi hua.
