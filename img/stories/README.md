# Lifestyle story drawings (BL-005)

Five slots, one per story. **All five are interim drawings and need replacing** with commissioned pen-and-ink artwork that matches `bengaluru.webp` and `drawings/`. The interim drawings show each scene's setting and objects but no people, because hand-coded line art could not draw people at the quality the brief asks for.

| Slot | File | Story | What the final drawing should show (from the brief) |
|---|---|---|---|
| 01 | `time.svg` | Home before bedtime. | A father arriving home in the early evening. His young daughter running towards him. Warm domestic details, a schoolbag and an open doorway. |
| 02 | `space.svg` | A room of her own. | A young girl arranging books beside a bedroom window, with a study desk, a small bookshelf and natural light. |
| 03 | `family.svg` | Closer to the people who matter. | Three generations sharing an evening on a shaded verandah, with subtle Bengaluru residential architecture. |
| 04 | `quiet.svg` | A little less noise. | A woman enjoying morning coffee on a quiet balcony surrounded by mature trees and distant architecture. |
| 05 | `freedom.svg` | A home without putting life on hold. | A young couple planning a road trip at a dining table, with a folded map, coffee cups and travel bags. |

## Replacing a drawing
1. Export the final artwork at 1440 × 1200 (6:5) as WebP, warm ivory paper (#efece4), under about 150 KB. Fine pen-and-ink linework, cross-hatching, natural proportions, no text inside the image, at most one restrained brand red (#d9381e) accent.
2. Save it here, for example `time.webp`.
3. In `stories-core.js`, change that story's `art` to the new file, set `final: true`, and update `alt` to describe the new picture.
4. Bump the `?v=` tag on `stories-core.js` and `stories.js` in `index.html`.

The drawings are made by `tools/stories-art/scenes.py` (run `python3 tools/stories-art/scenes.py img/stories`).
