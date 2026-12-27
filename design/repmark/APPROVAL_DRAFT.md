# Repmark — design approval draft

![Repmark word-art and standalone R logo preview](approval-preview.png)

## 1. Workout Design Concept

Bone-white handles meet orange plate stacks.

| Letter | Dumbbell element |
| --- | --- |
| **R** | A vertical dumbbell forms the upright. |
| **e** | A small horizontal dumbbell forms the crossbar. |
| **p** | Plates cap the upright and descender. |
| **m** | Each of its three uprights ends in a low plate stack. |
| **a** | The right upright is plate-capped at both ends. |
| **r** | A plate anchors the stem, with another rotated at the shoulder tip. |
| **k** | Plates cap the vertical shaft, with a smaller angled plate on the upper arm. |

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 750 214" width="750" height="214" role="img" aria-labelledby="title desc">
  <title id="title">Repmark dumbbell word art</title>
  <desc id="desc">Custom lettering with bright orange dumbbell plates fitted to the strokes of every letter.</desc>
  <defs>
    <g id="plate" fill="#FF883D">
      <rect x="-15" y="-5" width="30" height="10" rx="3"/>
      <rect x="-10" y="7" width="20" height="5" rx="2"/>
    </g>
  </defs>
  <rect width="750" height="214" rx="28" fill="#15171B"/>
  <g transform="translate(55 38)">
    <g fill="none" stroke="#F5F2EB" stroke-width="12" stroke-linecap="round" stroke-linejoin="round">
      <path d="M9 108V18h29c30 0 31 44 0 44H9m27 0 32 46"/>
      <path d="M100 77h54c0-19-10-30-25-30-18 0-30 14-30 32 0 18 12 30 29 30 10 0 18-3 25-8"/>
      <path d="M187 132V49m0 29c0-17 11-30 27-30s27 12 27 30-11 30-27 30-27-13-27-30Z"/>
      <path d="M275 108V49m0 17c5-12 13-18 24-18 13 0 22 10 22 24v36m0-38c2-14 12-22 23-22 14 0 23 10 23 24v36"/>
      <path d="M458 108V49m0 30c0-18-11-31-27-31s-27 13-27 31 11 30 27 30 27-12 27-30Z"/>
      <path d="M495 108V49m0 23c5-17 16-24 32-24h8"/>
      <path d="M573 108V18m0 65 48-35m-32 23 34 37"/>
    </g>
    <g>
      <use href="#plate" transform="translate(9 18) rotate(180)"/>
      <use href="#plate" transform="translate(9 108)"/>
      <use href="#plate" transform="translate(103 77) rotate(90) scale(.62)"/>
      <use href="#plate" transform="translate(151 77) rotate(-90) scale(.62)"/>
      <use href="#plate" transform="translate(187 49) rotate(180) scale(.84)"/>
      <use href="#plate" transform="translate(187 132) scale(.84)"/>
      <use href="#plate" transform="translate(275 108) scale(.78)"/>
      <use href="#plate" transform="translate(321 108) scale(.78)"/>
      <use href="#plate" transform="translate(367 108) scale(.78)"/>
      <use href="#plate" transform="translate(458 49) rotate(180) scale(.84)"/>
      <use href="#plate" transform="translate(458 108) scale(.84)"/>
      <use href="#plate" transform="translate(495 108) scale(.82)"/>
      <use href="#plate" transform="translate(535 48) rotate(-90) scale(.78)"/>
      <use href="#plate" transform="translate(573 18) rotate(180)"/>
      <use href="#plate" transform="translate(573 108)"/>
      <use href="#plate" transform="translate(621 48) rotate(-126) scale(.65)"/>
    </g>
  </g>
</svg>
```

- **Dimensions [DIMENSIONS]** · Suggested display prototype is **750 × 214 × 20 mm** overall.
- **Materials [MATERIAL]** · Consider matte-painted plywood for the base, satin-finish lettering, and soft-touch orange accents.
- **Ergonomics** · Round edges and keep details flush. Display prototype only.

## 2. Logo Design

A drawn **R** crossed by a dumbbell creates a compact mark for [TARGET_AUDIENCE]. Proposed [STYLE] is energetic and geometric.

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128" role="img" aria-labelledby="title desc">
  <title id="title">Repmark barbell R logo</title>
  <desc id="desc">A bone-white R with a horizontal orange dumbbell through its bowl, on a charcoal field.</desc>
  <rect width="128" height="128" rx="26" fill="#15171B"/>
  <path d="M39 98V30h25c13 0 21 8 21 19s-8 18-21 18H39m23 0 24 31"
        fill="none" stroke="#F5F2EB" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M27 67h69" stroke="#FF883D" stroke-width="5" stroke-linecap="round"/>
  <g fill="#FF883D">
    <rect x="27" y="58" width="7" height="18" rx="2"/>
    <rect x="35" y="53" width="8" height="28" rx="2"/>
    <rect x="79" y="53" width="8" height="28" rx="2"/>
    <rect x="88" y="58" width="7" height="18" rx="2"/>
  </g>
</svg>
```

- **Palette [COLOR_SCHEME]** · Proposed charcoal **#15171B**, bone white **#F5F2EB**, and signal orange **#FF883D**. Preserve an optional one-ink version for print.
- **Typography** · The logo and word-art are custom vector paths. Pair them with a system sans-serif for supporting text.
- **Clear space and size [DIMENSIONS]** · Reserve at least **one-eighth of logo width** on all sides. Start at **32 px** digital or **12 mm** print for the standalone mark. Use the full word-art at **240 px** digital or **65 mm** print and check plate visibility on the final surface.
