#!/usr/bin/env python3
"""Puts the website together. It needs Python 3.8 or newer, and nothing else.

    python3 build.py          opens the site in your browser, until you press Ctrl+C.
                              Change a file, load the page again, and you see the change.
                              After a change in this file, start it again.
    python3 build.py build    writes the finished site into the folder _site.
                              GitHub does this after every push to main.
"""

import html
import http.server
import json
import re
import shutil
import socket
import sys
import unicodedata
import webbrowser
from hashlib import md5
from pathlib import Path

HERE = Path(__file__).resolve().parent


# ------------------------------------------------------------------ settings

NAME = "Tianmu (Tim) Yuan"
JOB = "Postdoctoral Research Associate"
DEPARTMENT = "Department of Materials"
UNIVERSITY = "University of Manchester"
POSTCODE = "M13 9PL, UK"
SITE = "https://tianmuyuan.github.io"

# The email address, in two halves. The pages show only the word "Email", and the link
# behind it holds the address in a coded form, never as plain text.
EMAIL = ("tianmu.yuan", "manchester.ac.uk")

PROFILES = [
    ("Google Scholar", "https://scholar.google.com/citations?user=jTAXE4QAAAAJ"),
    ("ORCID", "https://orcid.org/0000-0002-3737-3885"),
    ("GitHub", "https://github.com/TianmuYuan"),
    ("LinkedIn", "https://www.linkedin.com/in/tianmu-yuan"),
]

MENU = [
    ("Research", "/research/"),
    ("Publications", "/publications/"),
    ("Teaching", "/teaching/"),
    ("Code", "/code/"),
    ("CV", "/cv/"),
]

# The research topics: the word that a paper has as its topic in papers.bib, the name, the page and its question
TOPICS = [
    ("membranes", "Membranes", "/research/membranes/", "Why do flakes speed up a membrane?"),
    ("batteries", "Batteries", "/research/batteries/", "What grows between lithium and a solid electrolyte?"),
    ("ice", "Ice", "/research/ice/", "How does ice start on a surface?"),
]


class Mistake(Exception):
    """Something in a file that has to be put right. The message says where."""


# ------------------------------------------------------------------ papers.bib

def read_papers():
    """Every paper, newest first. Within a year, the order is the order of the file."""
    text = (HERE / "papers.bib").read_text(encoding="utf-8")
    papers, at = [], 0
    while True:
        start = re.compile(r"@\s*(\w+)\s*\{").search(text, at)
        if not start:
            return sorted(papers, key=lambda paper: -int(paper["year"] or 9999))
        end = closing(text, start.end() - 1, text[start.start():].split("\n")[0])
        at = end + 1
        if start[1].lower() not in ("comment", "string", "preamble"):
            name, _, rest = text[start.end():end].partition(",")
            name = name.strip()
            if not name or "=" in name:
                raise Mistake(f"papers.bib: an entry has no name. It should start like @{start[1]}{{Yuan:2027:word,")
            papers.append(paper(name, dict(fields(name, rest))))


def fields(name, text):
    """The fields of one entry, as pairs of a word and its value."""
    at = 0
    while text[at:].strip():
        field = re.compile(r"\s*([\w-]+)\s*=\s*").match(text, at)
        if not field:
            raise Mistake(f"papers.bib: in {name}, something is wrong near “{text[at:].strip()[:40]}”")
        at = field.end()
        if text[at:at + 1] in ("{", '"'):
            end = closing(text, at, f"the {field[1]} of {name}")
            value, at = text[at + 1:end], end + 1
        else:
            value = re.compile(r"[^,\s]*").match(text, at)[0]
            at += len(value)
        yield field[1].lower(), " ".join(value.split())
        after = re.compile(r"\s*(,|$)").match(text, at)
        if not after:
            raise Mistake(f"papers.bib: a comma is missing after the {field[1]} of {name}")
        at = after.end()


def closing(text, start, where):
    """The place where something that starts with a curly bracket or a quotation mark ends."""
    depth = 0
    for at in range(start, len(text)):
        if text[at] in '{}"' and text[max(0, at - 1)] != "\\":
            depth += {"{": 1, "}": -1, '"': 0}[text[at]]
            if depth == 0 and text[at] == ("}" if text[start] == "{" else '"') and at > start:
                return at
    raise Mistake(f"papers.bib: a closing bracket or quotation mark is missing in {where}")


def paper(name, given):
    """What the pages show of one entry."""
    show = {field: readable(value) for field, value in given.items()}
    get = lambda field: show.get(field, "")
    status, journal, year, topic = get("status"), get("journal") or get("booktitle"), get("year"), get("topic")
    for need in ("title", "author"):
        if not get(need):
            raise Mistake(f"papers.bib: {name} has no {need}")
    if not journal and not status:
        raise Mistake(f"papers.bib: {name} needs a journal, or a status such as in preparation")
    if year and not year.isdigit():
        raise Mistake(f"papers.bib: the year of {name} should be a number")
    if topic and topic not in [word for word, *_ in TOPICS]:
        raise Mistake(f"papers.bib: the topic of {name} should be one of {', '.join(word for word, *_ in TOPICS)}")
    if not status:
        first_page = re.split("[-–]", get("pages"))[0]
        place = ", ".join(filter(None, [f"<em>{journal}</em> {get('volume')}".strip(), first_page]))
    else:
        place = f"<em>{journal}</em>" + (f" ({year})" if year else "") if journal else ""
        if not journal or status.lower() != "preprint":
            place = ". ".join(filter(None, [place, status[0].upper() + status[1:]]))
    doi = re.sub(r"^https?://(dx\.)?doi\.org/", "", given.get("doi", "").replace("\\_", "_"))
    people = [person(one) for one in re.split(r"\s+and\s+", given["author"])]
    return {
        "title": get("title"), "authors": authors(people), "place": place, "year": year, "topic": topic,
        "summary": get("summary"), "link": html.escape(f"https://doi.org/{doi}" if doi else given.get("url", "")),
        "code": html.escape(given.get("code", "")), "code name": get("code_name") or "Code",
        "reviewed": not status, "selected": get("selected") == "true", "first": is_me(people[0]),
    }


def person(name):
    """The last name and the first names, from “Yuan, Tianmu” or “Tianmu Yuan”."""
    name = readable(name)
    if "," in name:
        last, *_, first = [part.strip() for part in name.split(",")]
        return last, first
    words = name.split() or [""]
    small = [at for at, word in enumerate(words) if word[:1].islower()]  # as in Johannes van der Waals
    cut = small[0] if small else len(words) - 1
    return " ".join(words[cut:]), " ".join(words[:cut])


def is_me(who):
    return who[0] == "Yuan" and who[1].startswith("T")


def authors(people):
    """T. Yuan, R. S. DeFever and so on. A list of more than eight is cut short, always with me in it."""
    named = [who for who in people if who != ("others", "")]
    shown = []
    for last, first in named:
        words = re.sub(r"\.(?=\w)", ". ", first).split()
        initials = ["-".join(part[:1] + "." for part in word.split("-")) for word in words]
        shown.append(" ".join(initials + [last]))
    me = next((at for at, who in enumerate(named) if is_me(who)), None)
    if me is not None:
        shown[me] = f"<strong>{shown[me]}</strong>"
    if len(shown) > 8:
        some = shown[:2] + [shown[me]] if me and me > 3 else shown[:max(3, (me or 0) + 1)]
        return f"{', '.join(some)} and {len(shown) - len(some)} others"
    return ", ".join(shown) + (" and others" if len(named) < len(people) else "")


ACCENTS = dict(zip("`'^~\"=.uvHckr", "\u0300\u0301\u0302\u0303\u0308\u0304\u0307\u0306\u030c\u030b\u0327\u0328\u030a"))
LETTERS = {"ss": "ß", "ae": "æ", "AE": "Æ", "oe": "œ", "OE": "Œ", "aa": "å", "AA": "Å",
           "o": "ø", "O": "Ø", "l": "ł", "L": "Ł", "i": "i", "j": "j"}


def readable(text):
    """LaTeX to HTML, for what titles and names use, such as Li$_2$S, \\textsubscript{2}, {\\"o}, \\& and $\\beta$."""
    small = lambda tag, inside: f"\1{tag}\2{inside}\1/{tag}\2"  # \1 and \2 stand for < and > until the end
    script = lambda found: small("sub" if found[1] in ("_", "sub") else "sup", found[2] or found[3])
    accent = lambda found: unicodedata.normalize("NFC", found[2] + ACCENTS[found[1]])

    text = html.unescape(text)
    text = re.sub(r"\\(?:text|math)(?:rm|it|bf|sf|normal)?\s*\{([^{}]*)\}", r"\1", text)
    text = re.sub(r"\\text(sub|super)script\{([^{}]*)\}()", script, text)
    text = re.sub(r"\^\{?\\circ\}?", "°", text)
    text = re.sub(r"\$[^$]*\$", lambda maths: re.sub(r"([_^])(?:\{([^{}]*)\}|(\\[A-Za-z]+|.))", script, maths[0]), text)
    text = re.sub("[₀-₉]+", lambda found: small("sub", unicodedata.normalize("NFKC", found[0])), text)

    text = re.sub(r"\\([`'^~\"=.])\s*\{?\\?([A-Za-z])\}?", accent, text)
    text = re.sub(r"\\([uvHckr])(?:\s*\{|\s+)\\?([A-Za-z])\}?", accent, text)
    text = re.sub(r"\\(ss|ae|AE|oe|OE|aa|AA|o|O|l|L|i|j)(?![A-Za-z])\s*", lambda found: LETTERS[found[1]], text)
    text = re.sub(r"\\([A-Za-z]+)\s*", greek, text)

    text = re.sub(r"(?<!\\)[{}$]", "", text).replace("---", "—").replace("--", "–").replace("~", "\u00a0")
    text = re.sub(r"\\(.)", r"\1", text).replace("``", "“").replace("''", "”").replace("'", "’")
    text = html.escape(text, quote=False).replace("\1", "<").replace("\2", ">")
    return re.sub(r"&lt;(/?(?:sub|sup|em|i))&gt;", r"<\1>", text)


def greek(found):
    size = "CAPITAL" if found[1][0].isupper() else "SMALL"
    try:
        return unicodedata.lookup(f"GREEK {size} LETTER {found[1].upper().replace('LAMBDA', 'LAMDA')}")
    except KeyError:
        return ""  # a command such as \emph, which leaves its words as they are


# ------------------------------------------------------------------ the pieces that pages share

def menu(page):
    """The logo and the menu at the top of a page."""
    logo = "logo-on-dark" if page.get("topic") == "ice" else "logo"  # the ice page is as dark as the logo itself
    place = f"<span>{DEPARTMENT}, {UNIVERSITY}</span>" if page["address"] == "/" else ""
    items = []
    for name, address in MENU:
        here = "page" if address == page["address"] else "true" if page["address"].startswith(address) else ""
        items.append(f'<a href="{address}"' + (f' aria-current="{here}"' if here else "") + f">{name}</a>")
    return (f'<div class="bar">\n<p class="logo"><a href="/"><img src="{stamped(f"/assets/images/{logo}.svg")}" '
            f'alt="Yuan" width="165" height="64"></a>{place}</p>\n'
            '<nav class="menu" aria-label="Main">\n' + "\n".join(items) + "\n</nav>\n</div>")


def links():
    """Email and the profiles."""
    coded = "@".join("".join(letter if letter == "." else f"%{ord(letter):02X}" for letter in half) for half in EMAIL)
    return "\n".join(f'<a href="{address}">{name}</a>' for name, address in [("Email", "mailto:" + coded)] + PROFILES)


def footer():
    address = f"{DEPARTMENT}, {UNIVERSITY}, {POSTCODE.replace(' ', '&nbsp;', 1)}"
    return f'<footer class="foot">\n<p>{address}</p>\n<p class="links">{links()}</p>\n</footer>'


def others(topic):
    """Links to the other topics, at the end of a topic page."""
    items = [f'<a class="{word}" href="{address}"><span>{name}</span><strong>{question}</strong></a>'
             for word, name, address, question in TOPICS if word != topic]
    return '<nav class="others" aria-label="Other topics">\n' + "\n".join(items) + "\n</nav>"


def buttons():
    """The buttons on the Publications page."""
    return "\n".join(f'<button type="button" data-topic="{word}" aria-pressed="false">{name}</button>'
                     for word, name, *_ in TOPICS)


def titled(paper, look=""):
    """The title, as a link where there is one."""
    if paper["link"]:
        return f'<a{look} href="{paper["link"]}">{paper["title"]}</a>'
    return f'<span{look}>{paper["title"]}</span>'


def full_list(papers):
    """A list on the Publications page."""
    items = []
    for one in papers:
        links = [(one["link"], "Paper" if one["reviewed"] else "Preprint"), (one["code"], one["code name"])]
        items += [f'<li data-topic="{one["topic"]}">\n<span class="year">{one["year"]}</span>',
                  "<div>\n" + titled(one, ' class="paper"'), f'<p>{one["authors"]}. {one["place"]}</p>']
        items += [f'<p class="quiet">{one["summary"]}</p>'] if one["summary"] else []
        items += ['</div>\n<p class="links">'
                  + "".join(f'<a href="{address}">{name}</a>' for address, name in links if address) + "</p>\n</li>"]
    return '<ul class="listing">\n' + "\n".join(items) + "\n</ul>"


def short_list(papers, code=True):
    """The lines for the papers on a topic page. They go inside a <ul class="papers">."""
    items = []
    for one in papers:
        year = f', {one["year"]}' if one["reviewed"] and one["year"] else ""
        link = f' <a class="plain" href="{one["code"]}">{one["code name"]}</a>' if one["code"] and code else ""
        items.append(f'<li>{titled(one)}<br>\n{one["place"]}{year}.{link}</li>')
    return "\n".join(items)


def two_lists(papers, topic):
    """The papers on a topic page under two headings, and how many more there are."""
    chosen = [one for one in papers if one["selected"]]
    reviewed, preprints = [[one for one in chosen if one["reviewed"] == kind] for kind in (True, False)]
    lists = [("Peer-reviewed papers", short_list(reviewed)),
             ("Preprint" if len(preprints) == 1 else "Preprints", short_list(preprints))]
    lists = [[heading, lines] for heading, lines in lists if lines]
    more = len(papers) - len(chosen)
    if more and lists:
        words = "more paper on {} is" if more == 1 else "more papers on {} are"
        lists[-1][1] += (f"\n<li>{in_words(more).capitalize()} {words.format(topic)} on the "
                         '<a class="plain" href="/publications/">Publications</a> page.</li>')
    return "\n".join(f'<section>\n<h2>{heading}</h2>\n<ul class="papers">\n{lines}\n</ul>\n</section>'
                     for heading, lines in lists)


def in_words(number):
    words = "no one two three four five six seven eight nine ten eleven twelve".split()
    return words[number] if number < len(words) else str(number)


# ------------------------------------------------------------------ the pages

def make():
    """The whole site apart from the assets: each address and what is there."""
    papers = read_papers()
    reviewed = [one for one in papers if one["reviewed"]]
    unreviewed = [one for one in papers if not one["reviewed"]]
    on = lambda topic: [one for one in papers if one["topic"] == topic]
    selected = lambda topic: [one for one in on(topic) if one["selected"]]
    template = HERE / "template.html"
    site = {}
    for file in sorted((HERE / "pages").glob("*.html")):
        page = read_page(file)
        address, topic, fills = page["address"], page.get("topic"), page.get("fills") == "yes"
        pieces = {
            # for the pages
            "menu": lambda: menu(page),
            "links": links,
            "papers": lambda topic, *without: short_list(selected(topic), code=not without),
            "paper-or-preprint": lambda topic: "Paper" if any(p["reviewed"] for p in selected(topic)) else "Preprint",
            "two-lists": lambda topic: two_lists(on(topic), topic),
            "peer-reviewed": lambda: full_list(reviewed),
            "not-peer-reviewed": lambda: full_list(unreviewed),
            "how-many": lambda: in_words(len(reviewed)).capitalize(),
            "how-many-first": lambda: in_words(sum(one["first"] for one in reviewed)),
            "buttons": buttons,
            # for template.html
            "title": lambda: NAME if address == "/" else f"{page['title']}, {NAME}",
            "about": lambda: page["about"],
            "address": lambda: SITE + address,
            "site": lambda: SITE,
            "file": stamped,
            "hidden": lambda: '<meta name="robots" content="noindex">' if address == "/404.html" else "",
            "person": lambda: about_me() if address == "/" else "",
            "body": lambda: f'data-page="{file.stem}"' + (' class="fill"' if fills else ""),
            "content": lambda: fill(page["content"], pieces, file),
            "others": lambda: others(topic) if topic else "",
            "footer": lambda: "" if fills else footer(),
            "scripts": lambda: "\n".join(f'<script src="{stamped(f"/assets/scripts/{name}.js")}" defer></script>'
                                         for name in page.get("scripts", "").split()),
        }
        text = fill(template.read_text(encoding="utf-8"), pieces, template)
        site[address] = re.sub(r"\n{2,}", "\n", text)
    for address, text in site.items():
        for link in re.findall(r'(?:href|src)="(/[^"#?]*)', text):
            if link not in site and not (HERE / link[1:]).is_file():
                raise Mistake(f"the page {address}: it has a link to {link}, which is not there")
    found = "".join(f"<url><loc>{SITE}{address}</loc></url>\n" for address in site if address != "/404.html")
    site["/sitemap.xml"] = ('<?xml version="1.0" encoding="UTF-8"?>\n'
                            f'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{found}</urlset>\n')
    site["/robots.txt"] = f"Sitemap: {SITE}/sitemap.xml\n"
    site["/.nojekyll"] = ""  # tells GitHub that the site is finished
    return site


def read_page(file):
    """A page starts with a comment that holds its title, address and so on. The rest is its HTML."""
    text = file.read_text(encoding="utf-8")
    top = re.match(r"\s*<!--(.*?)-->\s*", text, re.S)
    page = dict(re.findall(r"^\s*(\w+):\s*(.*?)\s*$", top[1], re.M)) if top else {}
    for need in ("title", "address", "about"):
        if need not in page:
            raise Mistake(f"pages/{file.name}: the comment at the top should have a line for {need}")
    if not re.fullmatch(r"/|/.*(/|\.html)", page["address"]):
        raise Mistake(f"pages/{file.name}: the address should start and end with a slash, such as /talks/")
    page["content"] = text[top.end():]
    return page


def fill(text, pieces, file):
    """Puts the pieces where a file has {{ menu }}, {{ papers ice }} and so on."""
    def piece(found):
        name, *words = found[1].split()
        if name not in pieces:
            raise Mistake(f"{file.relative_to(HERE)}: build.py has no piece called {name}")
        return pieces[name](*words)
    return re.sub(r"\{\{\s*(.+?)\s*\}\}", piece, text)


def stamped(address):
    """The address of a file with a stamp that changes when the file does, so that browsers fetch it again."""
    if not (HERE / address[1:]).is_file():
        raise Mistake(f"a page: it needs the file {address[1:]}, which is not there")
    return f"{address}?{md5((HERE / address[1:]).read_bytes()).hexdigest()[:8]}"


def about_me():
    """Tells search engines whose site this is."""
    me = {"@context": "https://schema.org", "@type": "Person", "name": "Tianmu Yuan", "alternateName": "Tim Yuan",
          "jobTitle": JOB, "affiliation": {"@type": "CollegeOrUniversity", "name": UNIVERSITY}, "url": SITE + "/",
          "image": SITE + "/assets/images/portrait.jpg", "sameAs": [address for _, address in PROFILES]}
    return f'<script type="application/ld+json">{json.dumps(me)}</script>'


# ------------------------------------------------------------------ write the site, or look at it

def write():
    site, folder = make(), HERE / "_site"
    shutil.rmtree(folder, ignore_errors=True)
    shutil.copytree(HERE / "assets", folder / "assets", ignore=shutil.ignore_patterns(".*"))
    for address, text in site.items():
        file = folder / (address[1:] + ("index.html" if address.endswith("/") else ""))
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(text, encoding="utf-8")
    print(f"The finished site is in {folder}")


class Look(http.server.SimpleHTTPRequestHandler):
    """Shows the site as it will be online. Each page is made afresh when it is asked for."""

    def __init__(self, *given, **more):
        super().__init__(*given, directory=str(HERE), **more)

    def do_GET(self):
        address, code, kind = self.path.split("?")[0], 200, "text/html"
        if address.startswith("/assets/"):
            return super().do_GET()
        try:
            site = make()
            if address + "/" in site:
                address += "/"
            if address not in site:
                address, code = "/404.html", 404
            if address.endswith((".xml", ".txt")):
                kind = "text/plain"
            text = site[address]
        except Mistake as mistake:
            code = 500
            text = f"<p style='font: 20px sans-serif; margin: 3em'>A mistake in {html.escape(str(mistake))}</p>"
        self.send_response(code)
        self.send_header("Content-Type", kind + "; charset=utf-8")
        self.end_headers()
        self.wfile.write(text.encode())

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *given):
        pass


class Server(http.server.ThreadingHTTPServer):
    def handle_error(self, *given):
        if not isinstance(sys.exc_info()[1], ConnectionError):  # a browser that stopped loading halfway is no error
            super().handle_error(*given)


def taken(port):
    """Whether another program answers at this port already. On a Mac two can open the same one, so it has to be asked."""
    for address in ("127.0.0.1", "::1"):  # localhost can mean either
        try:
            socket.create_connection((address, port), timeout=1).close()
            return True
        except OSError:
            pass
    return False


def look():
    for port in range(4100, 4110):  # the first one that nothing else is using
        try:
            if not taken(port):
                server = Server(("127.0.0.1", port), Look)
                break
        except OSError:
            pass
    else:
        sys.exit("Ports 4100 to 4109 are all in use. Close another window that shows the site, and try again.")
    print(f"Showing {HERE} at http://localhost:{port}. Press Ctrl+C to stop.")
    webbrowser.open(f"http://localhost:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print()


if __name__ == "__main__":
    try:
        if sys.argv[1:] == ["build"]:
            write()
        elif sys.argv[1:]:
            print(__doc__)
        else:
            look()
    except Mistake as mistake:
        sys.exit(f"A mistake in {mistake}")
