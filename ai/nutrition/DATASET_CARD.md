# Nutrition dataset card

## Approved prediction targets
1. Next-week measured weight change in kg: mean weight over days 8–14 minus mean over days 1–7.
   Model features come only from days 1–7: mean weight, actual intake, steps, active and resistance
   minutes, age, height and calculation basis.
2. Maintenance intake in kcal/day: mean recorded intake over a consecutive 28-day window
   where the difference between first and last 7-day mean weights is at most 0.5% of the first mean.
   This is a stable-weight observational intake proxy, not directly measured TDEE.
   Features come from the initial seven days and exclude intake to avoid target leakage.
   Stability definition is a proposed data quality criterion, not a weight-loss recommendation.

## Actual availability and source
0 measured longitudinal daily records supplied on 2026-12-25. Existing USDA FoodData Central
records (CC0-1.0 https://fdc.nal.usda.gov/api-guide/) and calculator/meal plans do not supply
independent observed labels. No formula-derived outcome is accepted. Participants explicitly
consent to model development; no personal identifiers or diagnostic details are stored.

## Schema and eligibility
One JSON object per day in `data/raw/daily*.jsonl`.
Fields: participant_id (random 32 hex), day (relative integer starting 0), consent,
personalization_eligible, age (18+), sex (calculation basis male/female/unspecified),
height_cm, measured weight_kg, actual intake_kcal, intake_complete, optional pal_category (whole-day activity category), measured steps,
active_minutes, resistance_minutes (included in active minutes).
Adults only for personalized records. Pregnancy, eating-disorder history and relevant
medical conditions require professional review before personalized prescriptions.
The eligibility attestation is not a medical clearance; no sensitive reasons are entered.

## Collection checklist
- Use the collection tool and the same random ID across exports.
- Collect consistent daily weight measurements, actual logged intake (including oils/drinks),
  step and activity measurements, and note completeness. Do not invent missing entries.
- Capture normal observed behavior; do not deliberately modify intake to create labels.
- Plan at least 28 consecutive measured days per participant, ideally longer; a proposed
  pilot starts with 30 consenting adults with adequate diverse stable periods.
  Real sample size and group performance require analysis before training.
- Keep days relative, store exports with unique filenames and avoid overlapping exports.
- Run `python -m ai nutrition prepare`.

## Splits and limits
Split by participant before creating non-overlapping chronological 14- and 28-day windows.
Both tasks use the same participant assignment. Each split must have both kinds of usable
window. Missing days prevent window construction, incomplete/duplicate/invalid records fail
validation. Self-reported intake and activity can be biased; stable scale weight can mask
body composition change, water shifts and measurement error. These labels are proxies or
observed changes, not medical diagnoses. No real dataset has been prepared and no accuracy
claim is possible.

For Phase 3 comparison with the production DRI equation, record pal_category consistently. Older records without it remain valid, but maintenance validation requires this recorded input.
