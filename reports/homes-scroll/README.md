# Homes page: room for the list while scrolling

Measured with tests/browser/homes-scroll.mjs on a local copy (sample homes), scrolled into the middle of the list.
"Homes" is the share of the screen not covered by the pinned site bar, the pinned Homes bar or the phone call bar.

| Screen | Before | After |
|---|---|---|
| Phone upright, 390 x 844 | 85.5% | 85.5% (unchanged, nothing new pinned) |
| Phone upright, 430 x 932 | 86.9% | 86.9% (unchanged) |
| Phone sideways, 844 x 390 | 5.3% | 83.3% |
| iPad upright, 768 x 1024 | 58.2% | 87.0% |
| Laptop, 1280 x 720 | 48.7% | 81.5% |
| Desktop, 1440 x 900 | 59.0% | 85.2% |

Before: the whole filter block (search, type row, four menus, view switch, count) stayed pinned, 305 px tall.
After: only the search row stays pinned (69 px). When the filter rows have scrolled away, a Filters button in that
row (with the number of filters on) brings them back under the search row. Phones held upright and short screens pin
nothing beyond the site bar, as before.
