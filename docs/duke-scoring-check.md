# Duke scoring check, 2026-12-26

**Result: the scoring in `data/cards.ts` matches the printed card for all 25
dukes. Four of the app's pictures showed a wrong rule and six had a misspelled
name; all are repaired, and every picture was compared again afterward.**

How it was checked:

1. Every picture in `assets/cards` was transcribed twice by readers who could
   not see `data/cards.ts` or each other's notes. The two agree throughout.
2. Every duke was then read again from scans of the printed cards in the
   public project `lukesau/vckonline` (commit `181e04e`, `images/dukes`), and
   compared with `data/cards.ts`. No image was copied into this repo.

This used scans, not the maker's own box. A glance at the box for the rows
below would finish the check.

## Pictures repaired

The scoring was always right; the pictures misled a player who read them.

| Duke | Printed card and app scoring | The old picture said |
| --- | --- | --- |
| Aguilar the Gilded Knight | 1 per 4 gold, mana, fight | 1 per 3 |
| Hrothgar the Conqueror | 1 per Titan (`lieutenantCount`) | 1 per minion |
| Isabella the Righteous | 2 per holy | 2 per shadow (key) |
| Elisium the Allsmith | 1 each for worker, soldier, shadow, holy | garbled, no soldier |

Names corrected in the pictures: Mico, Lekzand'r, Gurira, Drakkenstrike,
Elisium and El'syn. Blurred symbols were redrawn from the app's own
icons in 18 pictures (worker, soldier, shadow, holy, minion, boss). A second
reader then compared all 25 pictures, the scans and `data/cards.ts`: no
differences in rule or name.

The app's own spelling changed to match the cards: "Gurira the Guardian" and
"Elisium the Allsmith". Their slugs keep the old spelling because saved scores
use them.

## Dukes added after the check

- **Tsoukalos the Conspirator**: 1 per gold, 2 per domain, 1 per 2 mana and
  fight combined. He is the only duke with two resource divisors: gold scores
  on its own, and mana and fight are added together before dividing by 2.
- Six alternate dukes score exactly like one already in the app, so searching
  their name finds that duke: Ho-Kai the Collector (Aguilar), Jarl Lants
  Matgar (Drakkenstrike), Maria the Fortunate (Gurira), Lady Anima (Pas'cal),
  Zak'ri the Protector (Sir Roberts) and Rhado the Game Master (Waybright).
- Searching the old spellings "Gurika" and "Elysium" still works.

## Labels

The app's "lieutenant" is the printed Titan icon. Wardens are a separate
monster type that no duke scores.
