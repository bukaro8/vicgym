#!/usr/bin/env python3
"""Collect the public Fitify exercise catalogue for a reviewed VicGym import.

Inventory mode is the default. Use --download-videos for reviewed videos or
--download-thumbnails for the approved reconciliation records. Rich provides the terminal dashboard.
"""
from __future__ import annotations

import argparse
import hashlib
import html
import json
import re
import shutil
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.robotparser
import urllib.request
from difflib import SequenceMatcher
from html.parser import HTMLParser
from pathlib import Path

try:
    from rich.console import Console
    from rich.live import Live
    from rich.panel import Panel
    from rich.progress import BarColumn, MofNCompleteColumn, Progress, TaskProgressColumn
    from rich.table import Table
    from rich.text import Text
except ImportError as exc:
    raise SystemExit(
        "Rich is required for the collector dashboard. Install it with: "
        "python3 -m pip install -r fitify-catalogue/requirements.txt"
    ) from exc

BASE = "https://gofitify.com"
ROOT = Path(__file__).resolve().parents[1]
UA = "VicGymFitifyCatalogueCollector/1.0 (polite research; contact: project maintainer)"
RATE_SECONDS = 0.8
RETRIES = 4
ALLOWED_CATEGORIES = {"bodyweight", "dumbbell", "barbell"}
VIC_MUSCLE = {
    "abs": "abdominals", "abdominals": "abdominals", "obliques": "obliques",
    "chest": "chest", "biceps": "biceps", "triceps": "triceps",
    "quads": "quadriceps", "quadriceps": "quadriceps", "glutes": "glutes",
    "lats": "lats", "shoulders": "anterior-deltoids", "shoulders (front)": "anterior-deltoids", "front delts": "anterior-deltoids",
    "side delts": "lateral-deltoids", "side deltoids": "lateral-deltoids", "lateral deltoids": "lateral-deltoids",
    "rear delts": "posterior-deltoids", "posterior deltoids": "posterior-deltoids",
    "hamstrings": "hamstrings", "calves": "calves", "lower back": "lower-back",
    "back": "upper-back", "upper back": "upper-back", "forearms": "forearms",
    "forearms (front)": "forearms", "forearms (back)": "forearms",
    "abductors": None, "adductors": "adductors", "hip flexors": "hip-flexors",
    "traps": None, "neck": None,
}
FITIFY_MUSCLE_NAMES = {
    "abs": "Abs", "obliques": "Obliques", "chest": "Chest", "biceps": "Biceps",
    "triceps": "Triceps", "quads": "Quads", "glutes": "Glutes", "lats": "Lats",
    "shoulders_front": "Shoulders (front)", "shoulders_side": "Side delts",
    "shoulders_back": "Rear delts", "hams": "Hamstrings", "calves": "Calves",
    "lower_back": "Lower Back", "forearm_anterior": "Forearms (front)",
    "forearm_posterior": "Forearms (back)", "abductors": "Abductors",
    "adductors": "Adductors", "traps": "Traps", "neck": "Neck",
}
PROHIBITED_WORDS = re.compile(
    r"\b(trx|suspension trainer|medicine ball|med ball|foam roller|bosu|chair|"
    r"resistance band|exercise band|swiss ball|stability ball|pull[- ]?up bar|"
    r"kettlebell|yoga)\b", re.I
)


def human_bytes(value: int) -> str:
    units = ("B", "KB", "MB", "GB", "TB")
    amount = float(max(0, value))
    for unit in units:
        if amount < 1000 or unit == units[-1]:
            return f"{amount:.1f} {unit}" if unit != "B" else f"{int(amount)} B"
        amount /= 1000
    return f"{amount:.1f} TB"


def human_duration(seconds: float | None) -> str:
    if seconds is None or seconds < 0 or seconds != seconds:
        return "—"
    seconds = int(seconds)
    hours, remainder = divmod(seconds, 3600)
    minutes, secs = divmod(remainder, 60)
    if hours:
        return f"{hours}h {minutes:02d}m"
    if minutes:
        return f"{minutes}m {secs:02d}s"
    return f"{secs}s"


class CollectionDashboard:
    """Live terminal metrics for inventory collection and MP4 downloads."""

    CATEGORY_NAMES = {
        "dumbbell": "Dumbbell",
        "barbell": "Barbell",
        "bodyweight": "Bodyweight",
    }

    def __init__(self) -> None:
        self.console = Console()
        self.started_at = time.monotonic()
        self.media_label = "Videos"
        self.phase = "Starting collection"
        self.current_exercise = "Preparing Fitify catalogue"
        self.total_bytes = 0
        self.speed_bytes_per_second = 0.0
        self._last_speed_at = self.started_at
        self._last_speed_bytes = 0
        self.video_total = 0
        self.video_downloaded = 0
        self.video_skipped = 0
        self.video_failed = 0
        self.consecutive_failures = 0
        self.recent_errors: list[dict[str, str]] = []
        self.pause_reason: str | None = None
        self.work_total = 1
        self.work_completed = 0
        self.category_totals = {name: 0 for name in self.CATEGORY_NAMES.values()}
        self.category_completed = {name: 0 for name in self.CATEGORY_NAMES.values()}
        self.overall = self._new_progress()
        self.categories = self._new_progress()
        self.overall_task = self.overall.add_task("Overall", total=1)
        self.category_tasks = {
            key: self.categories.add_task(name, total=0)
            for key, name in self.CATEGORY_NAMES.items()
        }
        self.live: Live | None = None

    def _new_progress(self) -> Progress:
        return Progress(
            "[progress.description]{task.description}",
            BarColumn(bar_width=None, complete_style="green", finished_style="green", pulse_style="green"),
            TaskProgressColumn(),
            MofNCompleteColumn(),
            expand=True,
            auto_refresh=False,
            console=self.console,
        )

    def __enter__(self) -> "CollectionDashboard":
        self.live = Live(get_renderable=self.render, console=self.console, refresh_per_second=4, transient=False)
        self.live.start()
        return self

    def __exit__(self, exc_type: object, exc: object, traceback: object) -> None:
        if self.live is not None:
            self.live.stop()
            self.live = None

    @property
    def video_remaining(self) -> int:
        return max(0, self.video_total - self.video_downloaded - self.video_skipped - self.video_failed)

    def render(self) -> Panel:
        elapsed = time.monotonic() - self.started_at
        speed = self.work_completed / elapsed if elapsed > 0 and self.work_completed else 0.0
        eta = (self.work_total - self.work_completed) / speed if speed > 0 else None

        status = Table.grid(expand=True, padding=(0, 1))
        status.add_column(ratio=1)
        status.add_column(ratio=1)
        status.add_column(ratio=1)
        status.add_column(ratio=1)
        status.add_row(
            Text(f"Downloaded  {self.video_downloaded}", style="green"),
            Text(f"Remaining  {self.video_remaining}", style="yellow"),
            Text(f"Skipped  {self.video_skipped}", style="dim"),
            Text(f"Failed  {self.video_failed}", style="red" if self.video_failed else "dim"),
        )

        metrics = Table.grid(expand=True, padding=(0, 1))
        metrics.add_column(ratio=1)
        metrics.add_column(ratio=1)
        metrics.add_column(ratio=1)
        metrics.add_column(ratio=1)
        speed_label = f"{human_bytes(round(self.speed_bytes_per_second))}/s" if self.speed_bytes_per_second > 0 else "—"
        metrics.add_row(
            Text(f"Data  {human_bytes(self.total_bytes)}"),
            Text(f"Speed  {speed_label}"),
            Text(f"Elapsed  {human_duration(elapsed)}"),
            Text(f"Est. remaining  {human_duration(eta)}"),
        )

        content = Table.grid(expand=True, padding=(0, 0))
        content.add_row(Panel(Text(self.phase, style="bold green"), border_style="green", padding=(0, 1)))
        content.add_row(Panel(self.overall, title="Overall progress", border_style="green", padding=(0, 1)))
        content.add_row(Panel(self.categories, title="Exercises by equipment", border_style="green", padding=(0, 1)))
        content.add_row(Panel(status, title=self.media_label, border_style="green", padding=(0, 1)))
        content.add_row(Panel(metrics, title="Transfer", border_style="green", padding=(0, 1)))
        content.add_row(Panel(Text(self.current_exercise, overflow="ellipsis"), title="Current exercise", border_style="green", padding=(0, 1)))
        if self.recent_errors:
            errors = Table.grid(expand=True, padding=(0, 1))
            errors.add_column(style="bold red", no_wrap=True)
            errors.add_column(ratio=1)
            for failure in self.recent_errors:
                errors.add_row(
                    Text(f"{failure['status']} · {failure['exercise']}"),
                    Text(f"{failure['url']}\n{failure['message']}"),
                )
            content.add_row(Panel(errors, title="Recent errors", border_style="red", padding=(0, 1)))
        return Panel(content, title=Text("VicGym — Media Collector", style="bold green"), border_style="green", padding=(1, 1))

    def refresh(self) -> None:
        if self.live is not None:
            self.live.update(self.render(), refresh=True)

    def set_phase(self, phase: str, total: int | None = None, *, reset: bool = True) -> None:
        self.phase = phase
        if total is not None:
            self.work_total = max(1, total)
            if reset:
                self.work_completed = 0
            self.overall.update(self.overall_task, total=self.work_total, completed=0)
            if not reset:
                self.overall.update(self.overall_task, completed=self.work_completed)
        self.refresh()

    def set_current(self, name: str) -> None:
        self.current_exercise = name or "Unknown exercise"
        self.refresh()

    def set_categories(self, totals: dict[str, int], *, reset: bool = True) -> None:
        for slug, display in self.CATEGORY_NAMES.items():
            total = int(totals.get(slug, 0))
            self.category_totals[display] = total
            if reset:
                self.category_completed[display] = 0
            self.categories.update(
                self.category_tasks[slug],
                total=total,
                completed=self.category_completed[display],
            )
        self.refresh()

    def complete_work(self, amount: int = 1) -> None:
        self.work_completed = min(self.work_total, self.work_completed + amount)
        self.overall.update(self.overall_task, completed=self.work_completed)
        self.refresh()

    def complete_category(self, category: str | None) -> None:
        key = (category or "").lower()
        if key in self.category_tasks:
            display = self.CATEGORY_NAMES[key]
            self.category_completed[display] = min(
                self.category_totals[display], self.category_completed[display] + 1
            )
            self.categories.update(self.category_tasks[key], completed=self.category_completed[display])
        self.refresh()

    def set_video_candidates(self, exercises: list[dict], *, reset: bool = True) -> None:
        eligible = [x for x in exercises if x.get("collectionStatus") == "eligible"]
        self.video_total = len(eligible)
        self.video_downloaded = self.video_skipped = self.video_failed = 0
        totals = {key: 0 for key in self.CATEGORY_NAMES}
        for item in eligible:
            key = item.get("fitifyCategory", "").lower()
            if key in totals:
                totals[key] += 1
        self.set_categories(totals, reset=reset)
        if reset:
            self.work_total = max(1, self.video_total)
            self.work_completed = 1 if self.video_total == 0 else 0
            self.overall.update(self.overall_task, total=self.work_total, completed=self.work_completed)
        self.refresh()

    def set_media_candidates(self, exercises: list[dict], label: str) -> None:
        self.media_label = label
        self.set_video_candidates([{**item, "collectionStatus": "eligible"} for item in exercises])

    def set_inventory_video_counts(self, exercises: list[dict]) -> None:
        eligible = [x for x in exercises if x.get("collectionStatus") == "eligible"]
        self.video_total = len(eligible)
        self.video_downloaded = self.video_failed = 0
        self.video_skipped = sum(not x.get("demonstrationVideoUrl") for x in eligible)
        self.video_skipped += sum(
            bool(x.get("videoFilename") and (ROOT / "videos" / x["videoFilename"]).is_file())
            for x in eligible
        )
        self.refresh()

    def finish_video(self, category: str | None, result: str) -> None:
        if result == "downloaded":
            self.video_downloaded += 1
            self.consecutive_failures = 0
        elif result == "failed":
            self.video_failed += 1
            self.consecutive_failures += 1
        else:
            self.video_skipped += 1
            self.consecutive_failures = 0
        self.work_completed = min(self.work_total, self.work_completed + 1)
        self.overall.update(self.overall_task, completed=self.work_completed)
        key = (category or "").lower()
        if key in self.category_tasks:
            display = self.CATEGORY_NAMES[key]
            self.category_completed[display] = min(self.category_totals[display], self.category_completed[display] + 1)
            self.categories.update(self.category_tasks[key], completed=self.category_completed[display])
        self.refresh()

    def record_error(self, exercise: str, url: str, error: Exception, response_status: int | None = None) -> None:
        status = str(error.code) if isinstance(error, urllib.error.HTTPError) else str(response_status or "—")
        message = str(error)
        if isinstance(error, urllib.error.HTTPError):
            url = error.geturl()
        self.recent_errors.append({"status": status, "exercise": exercise, "url": url, "message": message})
        self.recent_errors = self.recent_errors[-5:]
        self.refresh()

    def record_download_bytes(self, amount: int) -> None:
        now = time.monotonic()
        self.total_bytes += amount
        elapsed = now - self._last_speed_at
        if elapsed >= 0.25:
            instant = (self.total_bytes - self._last_speed_bytes) / elapsed
            self.speed_bytes_per_second = instant if not self.speed_bytes_per_second else (0.7 * self.speed_bytes_per_second + 0.3 * instant)
            self._last_speed_at = now
            self._last_speed_bytes = self.total_bytes

    def finish(self, summary: dict[str, object]) -> None:
        if self.live is not None:
            self.live.stop()
            self.live = None
        table = Table.grid(padding=(0, 2))
        table.add_column(style="bold")
        table.add_column()
        for label, value in summary.items():
            table.add_row(label, str(value))
        self.console.print(Panel(table, title=Text("Collection summary", style="bold green"), border_style="green"))


class PageParser(HTMLParser):
    """Extract semantic text and links without a third-party HTML dependency."""
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.links: list[dict[str, str]] = []
        self.sources: list[str] = []
        self.videos: list[str] = []
        self.meta: dict[str, str] = {}
        self.title = ""
        self.in_title = False
        self.heading: list[str] = []
        self.sections: dict[str, list[str]] = {}
        self.current_section: str | None = None
        self.section_depth = 0
        self.text_parts: list[str] = []
        self._link: dict[str, str] | None = None
        self._li_depth = 0
        self._li: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        a = dict(attrs)
        if tag == "title": self.in_title = True
        if tag == "meta":
            key = a.get("name") or a.get("property")
            if key and a.get("content"): self.meta[key.lower()] = a["content"] or ""
        if tag == "a" and a.get("href"):
            self._link = {"href": a["href"] or "", "text": ""}
        if tag == "source" and a.get("src") and (a.get("type", "").startswith("video/") or ".mp4" in (a.get("src") or "")):
            self.sources.append(a["src"] or "")
        if tag == "video":
            poster = a.get("poster")
            if poster: self.videos.append(poster)
        if tag in ("h1", "h2", "h3"):
            self.heading.append(tag)
        if tag == "li":
            self._li_depth += 1
            self._li = []
        if tag == "h2":
            self.current_section = ""
            self.section_depth = 1
        elif self.section_depth:
            self.section_depth += 1
        if tag == "br" or tag in ("p", "li", "div", "h1", "h2", "h3"):
            self.text_parts.append(" ")

    def handle_endtag(self, tag: str) -> None:
        if tag == "title": self.in_title = False
        if tag in ("h1", "h2", "h3") and self.heading:
            self.heading.pop()
        if tag == "a" and self._link is not None:
            self.links.append(self._link)
            self._link = None
        if tag == "li" and self._li_depth:
            value = clean_text("".join(self._li))
            if value: self.sections.setdefault(self.current_section or "", []).append(value)
            self._li_depth -= 1
            self._li = []
        if self.section_depth:
            self.section_depth -= 1
            if tag == "h2":
                self.current_section = ""

    def handle_data(self, data: str) -> None:
        if self.in_title: self.title += data
        value = data.strip()
        if value:
            self.text_parts.append(value)
            if self._link is not None: self._link["text"] += " " + value
            if self._li_depth: self._li.append(data)
            # Capture the visible section headers. The source markup nests many
            # React wrappers, so body text is also kept and normalized below.


def clean_text(value: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(value)).strip()


def get(url: str, *, robots: urllib.robotparser.RobotFileParser, timeout: int = 35,
        headers: dict[str, str] | None = None) -> bytes:
    if not robots.can_fetch(UA, url):
        raise RuntimeError(f"robots.txt disallows {url}")
    req = urllib.request.Request(url, headers={"User-Agent": UA, **(headers or {})})
    error: Exception | None = None
    for attempt in range(RETRIES):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as response:
                if response.status != 200: raise RuntimeError(f"HTTP {response.status}: {url}")
                return response.read()
        except (urllib.error.URLError, TimeoutError, OSError, RuntimeError) as exc:
            error = exc
            if attempt + 1 < RETRIES: time.sleep((attempt + 1) * 2)
    raise RuntimeError(f"request failed after {RETRIES} tries: {url}: {error}")


def parser_for(url: str, body: bytes) -> PageParser:
    p = PageParser()
    p.feed(body.decode("utf-8", "replace"))
    for link in p.links:
        link["href"] = urllib.parse.urljoin(url, link["href"])
    p.sources = [urllib.parse.urljoin(url, x) for x in p.sources]
    p.videos = [urllib.parse.urljoin(url, x) for x in p.videos]
    return p


def load_robots(base: str) -> urllib.robotparser.RobotFileParser:
    # Some hosts treat urllib.robotparser's bare urllib request differently
    # from ordinary requests. Fetch robots.txt with the collector's declared
    # user agent, then parse the exact response without relaxing its rules.
    url = base.rstrip("/") + "/robots.txt"
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=20) as response:
            if response.status != 200: raise RuntimeError(f"could not read {url}: HTTP {response.status}")
            content = response.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as exc:
        # RFC 9309 treats a missing robots resource (404) as unavailable,
        # meaning there are no published crawl rules for this host.
        # Keep all other HTTP errors visible and fail closed.
        if exc.code != 404:
            raise
        content = ""
    parser = urllib.robotparser.RobotFileParser(url)
    parser.parse(content.splitlines())
    return parser


def fetch_inventory(robots: urllib.robotparser.RobotFileParser, dashboard: CollectionDashboard) -> list[dict[str, str]]:
    dashboard.set_phase("Reading the Fitify exercise index", total=1)
    url = BASE + "/exercises/"
    body = get(url, robots=robots)
    source = body.decode("utf-8", "replace")
    # Fitify server-renders the complete 1,500+ catalogue as JSON in its
    # exercise-library page; the visible cards paginate client-side. Decode
    # the embedded objects rather than making 85 redundant page requests.
    decoder = json.JSONDecoder()
    found: dict[str, dict] = {}
    for match in re.finditer(r'"code"\s*:', source):
        start = source.rfind("{", 0, match.start() + 1)
        if start < 0: continue
        try: item, _ = decoder.raw_decode(source[start:])
        except json.JSONDecodeError: continue
        if not isinstance(item, dict) or not isinstance(item.get("slug"), str) or not isinstance(item.get("code"), str): continue
        tool = item.get("tool")
        category = tool or ("bodyweight" if item["code"].startswith("bo") else "unknown")
        slug = item["slug"]
        path = f"/exercises/{category}/{slug}"
        found[item["code"]] = {
            "sourcePageUrl": BASE + path,
            "fitifyCategory": category,
            "fitifySlug": slug,
            "fitifyId": item["code"],
            "originalName": item.get("title") or slug.replace("-", " ").title(),
            "fitifyMuscleIntensity": item.get("muscle_intensity") or {},
            "thumbnailUrl": item.get("thumbnail"),
        }
    if len(found) < 1000:
        raise RuntimeError(f"only {len(found)} embedded exercises parsed; refusing partial inventory")
    dashboard.set_current("Fitify exercise index")
    dashboard.complete_work()
    return list(found.values())


def find_vicgym_catalogue(repo: Path, json_export: Path | None = None) -> list[dict]:
    # The V1/V2 seed is checked as data only: this never connects to a DB.
    paths = [repo / "src/data/phase-2-catalogue.ts", repo / "src/data/poster-catalogue.ts"]
    records: dict[str, dict] = {}
    for path in paths:
        if not path.exists(): continue
        text = path.read_text(encoding="utf-8")
        for match in re.finditer(r'\{\s*slug:\s*"([a-z0-9-]+)"\s*,\s*name:\s*"([^"]+)"([^}]*)\}', text):
            slug, name, fields = match.groups()
            enum_map = {"kilogram": "KILOGRAM", "bodyweight": "BODYWEIGHT", "machinelevel": "MACHINE_LEVEL", "repsonly": "REPS_ONLY"}
            record = {"id": None, "slug": slug, "name": name, "source": str(path.relative_to(repo)), "loadMultiplier": 1.0}
            for key in ("equipmentSlug", "repMode", "loadEntryMode", "loadTrackingType", "loadMultiplier"):
                value = re.search(rf'\b{key}:\s*(?:"([^"]+)"|([a-zA-Z][a-zA-Z0-9]*))', fields)
                if value:
                    raw = value.group(1) or value.group(2)
                    record[key] = enum_map.get(raw.lower(), raw.upper() if raw.islower() and raw.lower() in enum_map else raw)
            records[slug] = record
        # JSON catalogue entries embedded in poster-catalogue.ts.
        for match in re.finditer(r'"slug"\s*:\s*"([a-z0-9-]+)"\s*,\s*"name"\s*:\s*"([^"]+)"([^}]*)\}', text):
            slug, name, fields = match.groups()
            record = {"id": None, "slug": slug, "name": name, "source": str(path.relative_to(repo)), "loadMultiplier": 1.0}
            for key in ("equipmentSlug", "repMode", "loadEntryMode", "loadTrackingType", "loadMultiplier"):
                value = re.search(rf'"{key}"\s*:\s*(?:"([^"]+)"|([0-9.]+))', fields)
                if value:
                    raw = value.group(1) or value.group(2)
                    record[key] = enum_map.get(raw.lower(), raw.upper() if raw.islower() and raw.lower() in enum_map else float(raw) if key == "loadMultiplier" else raw)
            records[slug] = record
    if json_export:
        exported = json.loads(json_export.read_text(encoding="utf-8"))
        if isinstance(exported, dict): exported = exported.get("exercises", [])
        if not isinstance(exported, list): raise ValueError("VicGym JSON catalogue export must be an array or an object with an exercises array")
        for row in exported:
            if not isinstance(row, dict) or not row.get("slug") or not row.get("name"): continue
            records[row["slug"]] = {"id": row.get("id"), "slug": row["slug"], "name": row["name"], "source": str(json_export), **{k: row[k] for k in ("repMode", "loadEntryMode", "loadTrackingType", "loadMultiplier") if k in row}}
    return sorted(records.values(), key=lambda x: x["slug"])


def parse_detail(record: dict[str, str], body: bytes) -> dict:
    url = record["sourcePageUrl"]
    p = parser_for(url, body)
    page_text = clean_text(" ".join(p.text_parts))
    title = clean_text(p.title).split(" – How to Do It")[0]
    description = p.meta.get("description", "")
    # Use the visible name in the page when available and preserve the index name.
    name = title or record.get("originalName") or record["fitifySlug"].replace("-", " ").title()
    equipment = record["fitifyCategory"].replace("_", " ").title()
    difficulty = next((x for x in ("Beginner", "Intermediate", "Advanced", "Expert") if re.search(rf"\b{x}\b", page_text, re.I)), None)
    intensities = record.get("fitifyMuscleIntensity") or {}
    ranked_muscles = sorted(intensities.items(), key=lambda x: (-int(x[1]), x[0]))
    primary_level = max((int(x[1]) for x in ranked_muscles), default=None)
    primary_fitify = [FITIFY_MUSCLE_NAMES.get(k, k) for k, value in ranked_muscles if int(value) == primary_level] if primary_level is not None else []
    secondary_fitify = [FITIFY_MUSCLE_NAMES.get(k, k) for k, value in ranked_muscles if int(value) < primary_level] if primary_level is not None else []
    fitify_muscles = primary_fitify + secondary_fitify
    instructions_block = re.search(r"Instructions(.*?)(?:Get your personal plan|Related Exercises)", page_text, re.I)
    instructions_text = instructions_block.group(1).strip() if instructions_block else ""
    tips = []
    breathing = []
    if instructions_text:
        tip_match = re.search(r"Tips(.*?)(?:Breathing|$)", instructions_text, re.I)
        breathing_match = re.search(r"Breathing(.*)$", instructions_text, re.I)
        if tip_match:
            tips = [x.strip(" .") for x in re.split(r"(?<=\.)\s+", tip_match.group(1)) if x.strip(" .")]
        if breathing_match:
            breathing = [x.strip(" .") for x in re.split(r"(?<=\.)\s+", breathing_match.group(1)) if x.strip(" .")]
    video_url = p.sources[0] if p.sources else None
    # Use exercise-local fields only. Related-exercise cards are not equipment
    # requirements for this movement and must not trigger exclusions.
    all_visible = re.split(r"Related Exercises|Get your personal plan", page_text, maxsplit=1, flags=re.I)[0]
    excluded = sorted({m.group(0).lower() for m in PROHIBITED_WORDS.finditer(name + " " + description + " " + instructions_text)})
    category = record["fitifyCategory"]
    if excluded:
        status, reason = "excluded", "prohibited equipment or activity mentioned on exercise page"
    elif category in ALLOWED_CATEGORIES:
        status, reason = "eligible", "allowed primary Fitify equipment category"
    elif category == "gym_and_other" and re.search(r"\b(flat|incline|adjustable|weight) bench\b|\bweight plates?\b", name + " " + description + " " + all_visible, re.I):
        status, reason = "requires_review", "Fitify Gym category mentions a permitted bench/plates, but its indexed equipment tool is ambiguous"
    elif category == "gym_and_other":
        status, reason = "requires_review", "Fitify Gym & Other category does not identify an allowed tool"
    else:
        status, reason = "excluded", f"excluded Fitify equipment/activity category: {category}"
    source_muscle_keys = list(intensities)
    mapped_primary = [VIC_MUSCLE.get(FITIFY_MUSCLE_NAMES.get(k, k).lower()) for k, value in ranked_muscles if int(value) == primary_level] if primary_level is not None else []
    mapped_secondary = [VIC_MUSCLE.get(FITIFY_MUSCLE_NAMES.get(k, k).lower()) for k, value in ranked_muscles if primary_level is not None and int(value) < primary_level]
    known_primary = list(dict.fromkeys(x for x in mapped_primary if x))
    known_secondary = list(dict.fromkeys(x for x in mapped_secondary if x and x not in known_primary))
    role_status = "requires_review" if len(known_primary) != len(set(mapped_primary)) or len(known_secondary) != len(set(mapped_secondary)) else ("verified_from_fitify_activation" if fitify_muscles else "missing")
    equipment_requirements = [equipment] if category not in {"gym_and_other", "bodyweight"} else []
    equipment_context = name + " " + description + " " + all_visible
    if re.search(r"\bflat bench\b", equipment_context, re.I): equipment_requirements.append("flat bench")
    if re.search(r"\b(incline|adjustable) bench\b", equipment_context, re.I): equipment_requirements.append("adjustable bench")
    if re.search(r"\bweight plates?\b", equipment_context, re.I): equipment_requirements.append("weight plates")
    if category == "dumbbell":
        vic = {"loadTrackingType": "KILOGRAM", "loadEntryMode": "PER_DUMBBELL", "repMode": "PER_SIDE" if re.search(r"\b(one[- ]arm|single[- ]arm|alternating|per side|unilateral)\b", name, re.I) else "TOTAL", "defaultTargetReps": 12, "defaultRestSeconds": 60 if re.search(r"\b(raise|fly|curl|kickback|extension)\b", name, re.I) else 90, "loadMultiplier": 1.0}
    elif category == "barbell" or "weight plates" in equipment_requirements:
        vic = {"loadTrackingType": "KILOGRAM", "loadEntryMode": "TOTAL_LOAD", "repMode": "PER_SIDE" if re.search(r"\b(one[- ]arm|single[- ]arm|alternating|per side|unilateral)\b", name, re.I) else "TOTAL", "defaultTargetReps": 8 if re.search(r"\b(deadlift|squat|press|clean|snatch)\b", name, re.I) else 10, "defaultRestSeconds": 120 if re.search(r"\b(deadlift|squat|press|clean|snatch)\b", name, re.I) else 90, "loadMultiplier": 1.0}
    elif category == "bodyweight":
        vic = {"loadTrackingType": "BODYWEIGHT", "loadEntryMode": "BODYWEIGHT", "repMode": "PER_SIDE" if re.search(r"\b(one[- ]arm|single[- ]arm|alternating|per side|unilateral|single[- ]leg)\b", name, re.I) else "TOTAL", "defaultTargetReps": 12, "defaultRestSeconds": 60 if re.search(r"\b(raise|crunch|curl|kickback)\b", name, re.I) else 90, "loadMultiplier": 1.0}
    else:
        vic = {"loadTrackingType": None, "loadEntryMode": None, "repMode": None, "defaultTargetReps": 12, "defaultRestSeconds": 90, "loadMultiplier": 1.0}
    vic_equipment_types = {"dumbbell": ["DUMBBELL"], "barbell": ["BARBELL"], "bodyweight": ["BODYWEIGHT"]}.get(category, [])
    additional_equipment = [x for x in equipment_requirements if x.lower() not in {"dumbbell", "barbell", "bodyweight"}]
    missing = []
    for field, value in (("description", description), ("instructions", tips), ("technique guidance", tips), ("muscles", fitify_muscles), ("equipment", equipment_requirements), ("difficulty", difficulty), ("demonstration video", video_url)):
        if not value: missing.append(field)
    return {
        **record,
        "originalName": name,
        "description": description or None,
        "instructions": tips or None,
        "techniqueGuidance": tips or None,
        "breathingGuidance": breathing or None,
        "fitifyMuscles": [{"name": FITIFY_MUSCLE_NAMES.get(k, k), "key": k, "activation": int(v), "role": "primary" if int(v) == primary_level else "secondary"} for k, v in ranked_muscles],
        "muscleRoleMapping": {"primary": primary_fitify, "secondary": secondary_fitify, "status": role_status, "note": "Primary/secondary derived from Fitify's embedded muscle_intensity values: highest activation value(s) are primary; lower values are secondary."},
        "vicgymMuscles": {"primary": known_primary, "secondary": known_secondary, "status": role_status, "unmappedFitifyMuscles": [k for k in source_muscle_keys if VIC_MUSCLE.get(FITIFY_MUSCLE_NAMES.get(k, k).lower()) is None]},
        "requiredEquipment": list(dict.fromkeys(equipment_requirements)),
        "vicgymEquipmentTypes": vic_equipment_types,
        "additionalEquipmentItems": additional_equipment,
        "equipmentMappingStatus": "requires_review" if additional_equipment or not vic_equipment_types else "mapped_to_existing_enum",
        "category": equipment,
        "difficulty": difficulty,
        "demonstrationVideoUrl": video_url,
        "sourcePageDescription": description or None,
        "vicgymDefaults": vic,
        "collectionStatus": status,
        "collectionStatusReason": reason,
        "missingInformation": missing,
        "video": {"downloaded": False, "path": None, "fileSizeBytes": None, "durationSeconds": None, "width": None, "height": None, "sha256": None, "duplicateOf": None},
        "_detailText": page_text,
    }


def norm_name(value: str) -> str:
    value = value.lower().replace("&", " and ")
    value = re.sub(r"\b(dumbbell|barbell|bodyweight|exercise|with|the)\b", " ", value)
    return re.sub(r"[^a-z0-9]+", " ", value).strip()


def map_catalogue(exercises: list[dict], vicgym: list[dict]) -> list[dict]:
    by_slug = {x["slug"]: x for x in vicgym}
    by_fitify_name: dict[str, list[dict]] = {}
    for row in exercises:
        by_fitify_name.setdefault(norm_name(row.get("originalName", "")), []).append(row)
    result = []
    for exercise in exercises:
        if exercise["collectionStatus"] not in {"eligible", "requires_review"}: continue
        slug = exercise["fitifySlug"]
        name = exercise["originalName"]
        exact = by_slug.get(slug)
        close = []
        for existing in vicgym:
            score = SequenceMatcher(None, norm_name(name), norm_name(existing["name"])).ratio()
            if score >= 0.68:
                close.append({"slug": existing["slug"], "name": existing["name"], "similarity": round(score, 3)})
        close.sort(key=lambda x: x["similarity"], reverse=True)
        if exact:
            classification = "existing exercise match"
            confidence = "exact slug"
        elif len(by_fitify_name.get(norm_name(name), [])) > 1:
            peers = [x for x in by_fitify_name[norm_name(name)] if x["fitifyId"] != exercise["fitifyId"]]
            classification = "possible duplicate"
            confidence = "same normalized Fitify name appears under another identifier/category"
            close = [{"fitifyId": x["fitifyId"], "slug": x["fitifySlug"], "name": x["originalName"], "sourceUrl": x["sourcePageUrl"], "similarity": 1.0} for x in peers] + close
        elif close and close[0]["similarity"] >= 0.82:
            classification = "possible duplicate"
            confidence = "name similarity requires human check"
        elif exercise["muscleRoleMapping"]["status"] == "requires_review" or exercise["vicgymMuscles"]["unmappedFitifyMuscles"]:
            classification = "requires review"
            confidence = "muscle classification mapping incomplete"
        else:
            classification = "new exercise"
            confidence = "no strong slug/name match"
        result.append({"fitifySlug": slug, "fitifyName": name, "fitifyUrl": exercise["sourcePageUrl"], "classification": classification, "confidence": confidence, "existingExercise": exact, "possibleMatches": close[:5], "vicgymDefaults": exercise["vicgymDefaults"], "muscleMappingStatus": exercise["muscleRoleMapping"]["status"]})
    return result


def ffprobe(path: Path) -> dict:
    if not shutil.which("ffprobe"): return {"error": "ffprobe not installed"}
    try:
        raw = subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,duration:format=duration", "-of", "json", str(path)], text=True, timeout=30)
        data = json.loads(raw)
        stream = (data.get("streams") or [{}])[0]
        return {"durationSeconds": float(stream.get("duration") or data.get("format", {}).get("duration") or 0) or None, "width": stream.get("width"), "height": stream.get("height")}
    except Exception as exc: return {"error": str(exc)}


def estimate_remote_size(url: str, robots_by_host: dict[str, urllib.robotparser.RobotFileParser]) -> int | None:
    parsed = urllib.parse.urlparse(url)
    base = f"{parsed.scheme}://{parsed.netloc}"
    robots = robots_by_host.get(base)
    if robots is None:
        try: robots = load_robots(base)
        except Exception:
            # Fail closed for size checks/downloads when a media host policy
            # cannot be read.
            return None
        robots_by_host[base] = robots
    if not robots.can_fetch(UA, url): return None
    req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=25) as response:
            value = response.headers.get("Content-Length")
            return int(value) if value and value.isdigit() else None
    except Exception:
        return None


def download_videos(
    exercises: list[dict],
    robots_by_host: dict[str, urllib.robotparser.RobotFileParser],
    rate: float,
    dashboard: CollectionDashboard,
) -> bool:
    folder = ROOT / "videos"
    folder.mkdir(parents=True, exist_ok=True)
    eligible = [x for x in exercises if x.get("collectionStatus") == "eligible"]
    dashboard.set_video_candidates(eligible)
    dashboard.phase = "Downloading original Fitify MP4 videos"
    dashboard.refresh()
    seen: dict[str, dict] = {}
    for item in eligible:
        slug = item["fitifySlug"]
        dashboard.set_current(item.get("originalName") or slug)
        url = item.get("demonstrationVideoUrl")
        category = item.get("fitifyCategory")
        if not url:
            dashboard.finish_video(category, "skipped")
            continue
        target = folder / item.get("videoFilename", f"{slug}.mp4")
        part = folder / f"{slug}.mp4.part"
        if url in seen:
            canonical = seen[url]
            item["video"].update({"downloaded": True, "path": canonical.get("video", {}).get("path"), "duplicateOf": canonical["fitifySlug"]})
            dashboard.finish_video(category, "skipped")
            continue
        if target.exists():
            hasher = hashlib.sha256()
            with target.open("rb") as existing_file:
                for chunk in iter(lambda: existing_file.read(1024 * 1024), b""): hasher.update(chunk)
            digest = hasher.hexdigest()
            probe = ffprobe(target)
            stored_size = target.stat().st_size
            item["video"].update({"downloaded": True, "path": str(target.relative_to(ROOT)), "fileSizeBytes": stored_size, "sha256": digest, **{k: v for k, v in probe.items() if k != "error"}})
            if probe.get("error"): item["video"]["metadataError"] = probe["error"]
            if digest in seen:
                canonical = seen[digest]
                item["video"].update({"duplicateOf": canonical["fitifySlug"], "path": canonical.get("video", {}).get("path")})
                target.unlink(missing_ok=True)
            else:
                seen[digest] = item
            seen[url] = item
            dashboard.finish_video(category, "skipped")
            continue
        offset = part.stat().st_size if part.exists() else 0
        headers = {"Range": f"bytes={offset}-"} if offset else {}
        req = urllib.request.Request(url, headers={"User-Agent": UA, **headers})
        error = None
        response_status: int | None = None
        for attempt in range(RETRIES):
            try:
                parsed = urllib.parse.urlparse(url)
                host = f"{parsed.scheme}://{parsed.netloc}"
                media_robots = robots_by_host.get(host)
                if media_robots is None:
                    media_robots = load_robots(host)
                    robots_by_host[host] = media_robots
                if not media_robots.can_fetch(UA, url): raise RuntimeError(f"robots.txt disallows {url}")
                with urllib.request.urlopen(req, timeout=90) as response:
                    response_status = response.status
                    if offset and response.status != 206:
                        offset = 0
                        part.unlink(missing_ok=True)
                    mode = "ab" if offset and response.status == 206 else "wb"
                    with part.open(mode) as out:
                        while chunk := response.read(1024 * 1024):
                            out.write(chunk)
                            dashboard.record_download_bytes(len(chunk))
                with part.open("rb") as partial_file:
                    mp4_header = partial_file.read(12)
                if part.stat().st_size < 12 or mp4_header[4:8] != b"ftyp":
                    raise ValueError("download does not have an MP4 ftyp header")
                part.replace(target)
                error = None
                break
            except Exception as exc:
                error = exc
                if attempt + 1 < RETRIES:
                    time.sleep((attempt + 1) * 2)
                    offset = part.stat().st_size if part.exists() else 0
                    headers = {"Range": f"bytes={offset}-"} if offset else {}
                    req = urllib.request.Request(url, headers={"User-Agent": UA, **headers})
        if error:
            item["video"]["downloadError"] = str(error)
            dashboard.record_error(item.get("originalName") or slug, url, error, response_status)
            dashboard.finish_video(category, "failed")
            if dashboard.consecutive_failures >= 5:
                dashboard.pause_reason = "Paused automatically after five consecutive video failures. Rerun the download command to resume."
                dashboard.phase = "Paused after five consecutive failures"
                dashboard.refresh()
                return True
            continue
        hasher = hashlib.sha256()
        with target.open("rb") as completed_file:
            for chunk in iter(lambda: completed_file.read(1024 * 1024), b""): hasher.update(chunk)
        digest = hasher.hexdigest()
        probe = ffprobe(target)
        stored_size = target.stat().st_size
        item["video"].update({"downloaded": True, "path": str(target.relative_to(ROOT)), "fileSizeBytes": stored_size, "sha256": digest, **{k: v for k, v in probe.items() if k != "error"}})
        if probe.get("error"): item["video"]["metadataError"] = probe["error"]
        duplicate = digest in seen
        if duplicate:
            item["video"]["duplicateOf"] = seen[digest]["fitifySlug"]
            item["video"]["path"] = seen[digest].get("video", {}).get("path")
            target.unlink(missing_ok=True)
        else: seen[digest] = item
        seen[url] = item
        dashboard.finish_video(category, "skipped" if duplicate else "downloaded")
        time.sleep(rate)
    return False


def make_report(exercises: list[dict], mappings: list[dict], index: list[dict], download_mode: bool) -> str:
    eligible = [x for x in exercises if x["collectionStatus"] == "eligible"]
    review = [x for x in exercises if x["collectionStatus"] == "requires_review"]
    categories: dict[str, int] = {}
    for x in eligible: categories[x["category"]] = categories.get(x["category"], 0) + 1
    index_categories: dict[str, int] = {}
    for x in index: index_categories[x["fitifyCategory"]] = index_categories.get(x["fitifyCategory"], 0) + 1
    groups = {key: sum(m["classification"] == key for m in mappings) for key in ("existing exercise match", "new exercise", "possible duplicate", "requires review")}
    videos = [x for x in eligible if x.get("demonstrationVideoUrl")]
    size = sum(x.get("video", {}).get("fileSizeBytes") or 0 for x in eligible)
    remote_size = sum(x.get("video", {}).get("estimatedSizeBytes") or 0 for x in eligible)
    unknown_size_count = sum(x.get("video", {}).get("estimatedSizeBytes") is None for x in videos)
    if not download_mode:
        size_note = f"HEAD Content-Length total: {remote_size / (1024*1024):.1f} MiB ({remote_size} bytes); {unknown_size_count} URLs had no readable size. No video bodies downloaded."
    else:
        size_note = f"Downloaded/known size total: {size / (1024*1024):.1f} MiB ({size} bytes). Missing sizes are excluded."
    missing: dict[str, int] = {}
    for x in eligible:
        for field in x.get("missingInformation", []): missing[field] = missing.get(field, 0) + 1
    return "\n".join([
        "# Fitify catalogue collection report", "", f"Generated: {time.strftime('%Y-%m-%d %H:%M UTC', time.gmtime())}",
        "", "## Inventory", f"- Exercise entries in Fitify embedded index: {len(index)}", f"- Eligible after equipment exclusions: {len(eligible)}",
        f"- Requires review (ambiguous Gym & Other bench/plate equipment): {len(review)}", f"- Known excluded by equipment/activity category or detail check: {len(index)-len(eligible)-len(review)}",
        "- Complete index entries by Fitify equipment category:", *[f"  - {k}: {v}" for k,v in sorted(index_categories.items())],
        "- Category counts:", *[f"  - {k}: {v}" for k,v in sorted(categories.items())],
        "", "## VicGym mapping", *[f"- {k.title()}: {v}" for k,v in groups.items()],
        "- Existing VicGym records are read from checked-in catalogue seed sources only; no database connection is used.",
        "- Fitify publishes muscle_intensity values in its embedded index; highest value(s) map to primary and lower values map to secondary.",
        "", "## Videos", f"- Demonstration video URLs: {len(videos)}", f"- Files downloaded: {sum(bool(x.get('video',{}).get('downloaded')) for x in eligible)}", f"- Estimated/downloaded size: {size_note}",
        "- Inventory mode intentionally does not download video files. Re-run with --download-videos only after approving this inventory.",
        "", "## Missing information among eligible exercises", *[f"- {k}: {v}" for k,v in sorted(missing.items())],
        "", "## Outstanding review", "- Review muscles not represented by VicGym's existing muscle catalogue.",
        "- Gym & Other exercises mentioning a bench or plates remain review items because the indexed equipment tool is ambiguous.",
        "- Validate default reps/rest recommendations and VicGym equipment mappings before any import.",
        "- Size estimates use remote HEAD Content-Length only; URLs without a response are counted as unknown.", "",
    ])


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    media_mode = ap.add_mutually_exclusive_group()
    media_mode.add_argument("--download-thumbnails", action="store_true", help="Download and validate thumbnails for exactly the 338 approved reconciled records.")
    media_mode.add_argument("--download-videos", action="store_true", help="Download eligible MP4 videos (run only after inventory approval).")
    ap.add_argument("--rate-seconds", type=float, default=RATE_SECONDS, help="Delay between requests; minimum 0.5 seconds.")
    ap.add_argument("--limit-details", type=int, default=0, help="Development-only detail page limit; output will be partial.")
    ap.add_argument("--refresh-inventory", action="store_true", help="Ignore saved detail checkpoints and refetch the inventory.")
    ap.add_argument("--vicgym-catalogue-json", type=Path, help="Optional JSON array/object of current DB exercises to include in mapping (id, slug, name and measurement conventions).")
    args = ap.parse_args()
    if args.rate_seconds < 0.5:
        ap.error("--rate-seconds must be at least 0.5 to respect reasonable request rates")

    dashboard = CollectionDashboard()
    with dashboard:
        return run_collection(args, dashboard)


def run_collection(args: argparse.Namespace, dashboard: CollectionDashboard) -> int:
    ROOT.mkdir(parents=True, exist_ok=True)
    (ROOT / "data").mkdir(exist_ok=True)
    if args.download_thumbnails:
        from collect_thumbnails import collect_approved_thumbnails
        return collect_approved_thumbnails(ROOT, args.rate_seconds, dashboard, load_robots, UA, RETRIES)
    dashboard.set_phase("Checking Fitify access", total=1)
    robots = load_robots(BASE)
    dashboard.complete_work()
    robots_by_host = {BASE: robots}
    repo = Path(__file__).resolve().parents[2]
    vicgym = find_vicgym_catalogue(repo, args.vicgym_catalogue_json)
    data_path = ROOT / "data/exercises.json"
    mapping_path = ROOT / "data/catalogue-mapping.json"
    report_path = ROOT / "collection-report.md"
    checkpoint_path = ROOT / "data/.inventory-progress.json"

    # Video work reuses the reviewed inventory and never refetches detail HTML.
    if args.download_videos:
        if not data_path.exists():
            ap.error("run the inventory command first; video mode reuses data/exercises.json")
        data = json.loads(data_path.read_text(encoding="utf-8"))
        if data.get("partial"):
            ap.error("the saved inventory is partial; run a complete inventory before downloading videos")
        inventory = data.get("indexInventory", [])
        exercises = data.get("exercises", [])
        if args.vicgym_catalogue_json is None and data.get("vicgymCatalogueUsed"):
            vicgym = data["vicgymCatalogueUsed"]
        paused = download_videos(exercises, robots_by_host, args.rate_seconds, dashboard)
        mapping = map_catalogue(exercises, vicgym)
        data["collectedAt"] = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
        data_path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        mapping_path.write_text(json.dumps({"vicgymCatalogueSource": sorted({x["source"] for x in vicgym}), "classifications": mapping}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        report_path.write_text(make_report(exercises, mapping, inventory, True), encoding="utf-8")
        downloaded_size = sum(x.get("video", {}).get("fileSizeBytes") or 0 for x in exercises)
        dashboard.phase = "Video collection complete"
        dashboard.finish({
            "Mode": "Video download",
            "Status": dashboard.pause_reason or "Complete",
            "Downloaded": dashboard.video_downloaded,
            "Remaining": dashboard.video_remaining,
            "Skipped": dashboard.video_skipped,
            "Failed": dashboard.video_failed,
            "Data transferred this run": human_bytes(dashboard.total_bytes),
            "Data stored in collection": human_bytes(downloaded_size),
            "Average speed": f"{human_bytes(round(dashboard.total_bytes / max(0.001, time.monotonic() - dashboard.started_at)))}/s",
            "Elapsed": human_duration(time.monotonic() - dashboard.started_at),
            "Output": str(ROOT / "videos"),
        })
        return 1 if paused else 0

    inventory = fetch_inventory(robots, dashboard)
    eligible_candidates = [x for x in inventory if x["fitifyCategory"] in ALLOWED_CATEGORIES or (x["fitifyCategory"] == "gym_and_other" and re.search(r"\b(bench|weight plates?)\b", x["originalName"], re.I))]
    if args.limit_details: eligible_candidates = eligible_candidates[:args.limit_details]
    dashboard.set_phase("Collecting exercise details", total=1 + len(eligible_candidates), reset=False)
    detail_category_totals = {category: sum(x["fitifyCategory"] == category for x in eligible_candidates) for category in ALLOWED_CATEGORIES}
    dashboard.set_categories(detail_category_totals)
    cached: dict[str, dict] = {}
    if checkpoint_path.exists() and not args.refresh_inventory:
        try:
            cached = {x["fitifyId"]: x for x in json.loads(checkpoint_path.read_text(encoding="utf-8")) if x.get("fitifyId")}
        except (OSError, ValueError, TypeError, KeyError): cached = {}
    exercises: list[dict] = []
    for i, record in enumerate(eligible_candidates, 1):
        dashboard.set_current(record.get("originalName", record["fitifySlug"]))
        saved = cached.get(record["fitifyId"])
        if saved and saved.get("sourcePageUrl") == record["sourcePageUrl"]:
            exercises.append(saved)
            dashboard.complete_category(record["fitifyCategory"])
            dashboard.complete_work()
            continue
        try:
            details = parse_detail(record, get(record["sourcePageUrl"], robots=robots))
            exercises.append(details)
        except Exception as exc:
            exercises.append({**record, "collectionStatus": "requires_review", "collectionStatusReason": f"detail fetch/parse failed: {exc}", "missingInformation": ["description", "instructions", "technique guidance", "muscles", "equipment", "difficulty", "demonstration video"], "demonstrationVideoUrl": None, "vicgymDefaults": {}, "video": {"downloaded": False}})
        dashboard.complete_category(record["fitifyCategory"])
        dashboard.complete_work()
        if i % 25 == 0:
            checkpoint_path.write_text(json.dumps(exercises, ensure_ascii=False) + "\n", encoding="utf-8")
        time.sleep(args.rate_seconds)
    checkpoint_path.write_text(json.dumps(exercises, ensure_ascii=False) + "\n", encoding="utf-8")
    slug_counts: dict[str, int] = {}
    for item in exercises: slug_counts[item["fitifySlug"]] = slug_counts.get(item["fitifySlug"], 0) + 1
    for item in exercises:
        suffix = f"--{item['fitifyId']}" if slug_counts[item["fitifySlug"]] > 1 else ""
        item["videoFilename"] = f"{item['fitifySlug']}{suffix}.mp4"
    dashboard.set_inventory_video_counts(exercises)
    # HEAD requests estimate bytes without transferring video bodies. Cache
    # shared URLs and keep the same conservative request delay.
    size_cache: dict[str, int | None] = {}
    eligible_urls = list(dict.fromkeys(x.get("demonstrationVideoUrl") for x in exercises if x.get("collectionStatus") == "eligible" and x.get("demonstrationVideoUrl")))
    if not args.download_videos:
        dashboard.set_phase("Estimating video sizes", total=1 + len(eligible_candidates) + len(eligible_urls), reset=False)
        name_by_url = {x.get("demonstrationVideoUrl"): x.get("originalName", "Video") for x in exercises}
        for i, video_url in enumerate(eligible_urls, 1):
            dashboard.set_current(name_by_url.get(video_url, "Video size check"))
            size_cache[video_url] = estimate_remote_size(video_url, robots_by_host)
            dashboard.complete_work()
            time.sleep(args.rate_seconds)
        for x in exercises:
            u = x.get("demonstrationVideoUrl")
            if u and x.get("collectionStatus") == "eligible": x["video"]["estimatedSizeBytes"] = size_cache.get(u)
    mapping = map_catalogue(exercises, vicgym)
    for e in exercises: e.pop("_detailText", None)
    data = {"source": BASE + "/exercises/", "collectedAt": time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), "indexUniqueCount": len(inventory), "partial": bool(args.limit_details), "indexInventory": inventory, "vicgymCatalogueUsed": vicgym, "vicgymSupported": {"muscles": VIC_MUSCLE, "equipmentCategories": ["DUMBBELL", "BARBELL", "BODYWEIGHT"], "loadTrackingTypes": ["KILOGRAM", "MACHINE_LEVEL", "BODYWEIGHT", "REPS_ONLY"], "loadEntryModes": ["STACK_TOTAL", "TOTAL_LOAD", "PER_DUMBBELL", "BODYWEIGHT", "NONE"], "repModes": ["TOTAL", "PER_SIDE"]}, "exercises": exercises}
    data_path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    mapping_path.write_text(json.dumps({"vicgymCatalogueSource": sorted({x["source"] for x in vicgym}), "classifications": mapping}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    report_path.write_text(make_report(exercises, mapping, inventory, False), encoding="utf-8")
    checkpoint_path.unlink(missing_ok=True)
    dashboard.phase = "Inventory collection complete"
    categories = {name: sum(x.get("category") == name for x in exercises if x.get("collectionStatus") == "eligible") for name in ("Dumbbell", "Barbell", "Bodyweight")}
    dashboard.finish({
        "Mode": "Inventory only; videos not downloaded",
        "Fitify index entries": len(inventory),
        "Eligible exercises": sum(x.get("collectionStatus") == "eligible" for x in exercises),
        "Dumbbell / Barbell / Bodyweight": f"{categories['Dumbbell']} / {categories['Barbell']} / {categories['Bodyweight']}",
        "Available video URLs": sum(bool(x.get("demonstrationVideoUrl")) for x in exercises if x.get("collectionStatus") == "eligible"),
        "Potential video size": human_bytes(sum(size_cache.values())) if size_cache else "Unavailable",
        "Elapsed": human_duration(time.monotonic() - dashboard.started_at),
        "Report": str(report_path),
    })
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
