# tianmuyuan.github.io

My academic website. A push to `main` puts it online after a minute or two.

## Look at it before you push

```
python3 build.py
```

This opens the site in your browser, at the address that it prints. Change a file, load the page again, and the change is there. Ctrl+C stops it. It needs Python and nothing else. After a change in `build.py` itself, stop it and start it again.

## Where things are

| To change | Go to |
| --- | --- |
| Papers, preprints and manuscripts | `papers.bib` |
| The words on a page | the file of that page in `pages` |
| The CV to download | `assets/pdf/TYuan_CV.pdf` (keep the name), and `pages/cv.html` for the CV page |
| Name, job, email, profile links and menu | the settings at the top of `build.py` |
| Colours and layout | `assets/style.css` |
| Pictures | `assets/images` |
| The logo | `assets/images/logo.svg`, and `logo-on-dark.svg` beside it for the ice page, which is dark blue itself |
| The icon | `assets/images/icon.svg` for browsers, and `icon.png` beside it for phones |
| Demonstrations | `assets/scripts`, one file for each subject, and `pages.js` for the buttons and sliders |

`template.html` is what every page has around it. Where a page says `{{ menu }}`, `{{ papers ice }}` and so on, `build.py` puts in what it has worked out.

## Add a paper

Copy the BibTeX entry from the journal into `papers.bib`, and add what the site needs:

| Field | What it does |
| --- | --- |
| `topic` | `membranes`, `batteries` or `ice`, for the buttons on the Publications page |
| `summary` | One line in plain words, shown under the authors |
| `selected = {true}` | Shows it on the page of its topic too |
| `code`, `code_name` | A second link, and the words for it if "Code" does not fit |
| `status` | `preprint`, `under review` or `in preparation`. Puts it in the list of preprints and manuscripts |

The lists, the topic pages and the numbers in the text ("Eight peer-reviewed papers") follow by themselves. When a manuscript is published, delete its `status` and add the journal, volume, pages and DOI.

## Good to know

`assets/data/layer.json` is the simulation on the battery pages: the starting structure and one picosecond after the reaction, for the same 2,524 atoms. The font is Barlow, under the licence in `assets/fonts/OFL.txt`.
