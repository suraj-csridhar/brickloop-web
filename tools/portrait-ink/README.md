# Founder portrait, pen and ink

`img/team/sandeep-ink-480.webp` and `-960.webp` are drawn from Sandeep's photo by `engrave.py`
(OpenCV, NumPy): the figure is cut out from the street behind him, a pencil-style line layer keeps
the face and folds, and four layers of fine hatching at different angles carry the shading. The
street is kept as faint lines that fade into the paper. The generator's star mark in the photo's
corner is painted out first.

    python3 -m pip install opencv-python-headless numpy
    python3 -I tools/portrait-ink/engrave.py PHOTO.jpg /tmp/sandeep 1600

Then scale `/tmp/sandeep.png` to 960 and 480 px squares and save as webp (quality 82).
The photo itself is not kept in the repository.
