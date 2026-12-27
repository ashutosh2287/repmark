# Held-out Nutrition evaluation

Run python -m ai nutrition evaluate. The user-approved minimum is 100 consenting adults
with 8 consecutive weeks and at least 15 distinct participants and 30 valid windows for each
target in both validation and test. Support is checked before any model scoring. If absent,
report insufficient data. Test users must be disjoint from training and validation. Compare
MAE/RMSE against zero-change (weekly target) and exact current DRI (maintenance target), with
group errors and counts. The validation-selected regressor is loaded only from checksum-verified
locally produced artifacts. Both targets require the approved 10% relative improvement.
