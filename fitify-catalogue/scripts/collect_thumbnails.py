"""Approved local thumbnail collection. Invoked by collect_fitify.py --download-thumbnails."""
from __future__ import annotations

from copy import deepcopy
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import time
import urllib.error
import urllib.parse
import urllib.request
import warnings

APPROVED = {'Existing exercise update', 'New exercise ready for import'}
EXPECTED_COUNT = 338
MAX_BYTES = 10 * 1024 * 1024
MAX_PIXELS = 25_000_000
MAX_DIMENSION = 8192


def utc_now():
    return datetime.now(timezone.utc).isoformat()


def checksum(path):
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def atomic_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + '.tmp')
    temporary.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    temporary.replace(path)


def validate_image(path):
    # Dependency is lazy so existing inventory/video modes still work with Rich alone.
    try:
        from PIL import Image
    except ImportError as exc:
        raise RuntimeError('Thumbnail validation needs Pillow. Run python -m pip install -r fitify-catalogue/requirements.txt') from exc
    size = path.stat().st_size
    if not 0 < size <= MAX_BYTES:
        raise ValueError('Image is empty or exceeds the 10 MiB thumbnail limit')
    with warnings.catch_warnings():
        warnings.simplefilter('error', Image.DecompressionBombWarning)
        with Image.open(path) as image:
            width, height = image.size
            image_format = image.format
            if image_format not in ('JPEG', 'PNG', 'WEBP'):
                raise ValueError(f'Unsupported thumbnail image format: {image_format}')
            if width <= 0 or height <= 0 or width * height > MAX_PIXELS or max(width, height) > MAX_DIMENSION:
                raise ValueError(f'Excessive image dimensions: {width} × {height}')
            if getattr(image, 'n_frames', 1) != 1:
                raise ValueError('Exercise thumbnails must be static images')
            image.verify()
        # verify() checks structure; reopening and decoding catches truncated pixel data.
        with Image.open(path) as image:
            image.load()
    return dict(fileSizeBytes=size, width=width, height=height, format=image_format, sha256=checksum(path))


def approved_records(root):
    source = root / 'data/reconciled-exercises.json'
    original = root / 'data/exercises.json'
    data = json.loads(source.read_text())
    if data.get('sourceSha256') != checksum(original):
        raise ValueError('Reconciliation no longer matches the original inventory')
    records = [r for r in data['exercises'] if r['classification'] in APPROVED]
    if len(records) != EXPECTED_COUNT or len({r['fitifyId'] for r in records}) != EXPECTED_COUNT:
        raise ValueError(f'Expected exactly {EXPECTED_COUNT} unique approved records; found {len(records)}. Review inventory before downloading.')
    originals = {r['fitifyId']: r for r in json.loads(original.read_text())['exercises']}
    for record in records:
        identity = record['fitifyId']
        if not re.fullmatch(r'[a-z0-9_-]+', identity) or not re.fullmatch(r'[a-z0-9-]+', record['fitifySlug']):
            raise ValueError('Unsafe source identity/slug')
        old = originals[identity]
        for field in ('thumbnailUrl', 'demonstrationVideoUrl', 'sourcePageUrl', 'videoFilename'):
            if record.get(field) != old.get(field):
                raise ValueError(f'{identity}: changed source {field}')
        parsed = urllib.parse.urlsplit(record['thumbnailUrl'])
        if parsed.scheme != 'https' or parsed.hostname != 'static.gofitify.com' or parsed.username or parsed.password:
            raise ValueError(f'{identity}: thumbnail must use the original HTTPS Fitify media host')
        video = root / record['video']['path']
        if not video.is_file() or checksum(video) != record['video']['sha256'] or video.stat().st_size != record['video']['fileSizeBytes']:
            raise ValueError(f'{identity}: associated local video is missing or its checksum changed')
    return records, dict(reconciliationSha256=checksum(source), originalInventorySha256=checksum(original))


def association(record):
    """Identity and original media references are immutable within this download job."""
    return dict(fitifyId=record['fitifyId'], fitifySlug=record['fitifySlug'],
        fitifyCategory=record['fitifyCategory'], name=record['originalName'],
        classification=record['classification'], proposedSlug=record['proposedSlug'],
        existingExerciseId=(record.get('existingExercise') or {}).get('id'),
        expectedCurrentRevisionId=record.get('expectedCurrentRevisionId'),
        sourcePageUrl=record['sourcePageUrl'], thumbnailUrl=record['thumbnailUrl'],
        demonstrationVideoUrl=record['demonstrationVideoUrl'], videoFilename=record['videoFilename'],
        video=deepcopy(record['video']))


def load_state(root, records, provenance):
    manifest = root / 'data/thumbnail-downloads.json'
    checkpoint = root / 'data/.thumbnail-progress.json'
    # The checkpoint is written first; it can recover a crash between the two atomic writes.
    path = checkpoint if checkpoint.exists() else manifest
    state = json.loads(path.read_text()) if path.exists() else dict(schemaVersion=1, items=[], runs=[])
    if state.get('schemaVersion') != 1:
        raise ValueError('Unsupported thumbnail checkpoint schema')
    prior = {item['fitifyId']: item for item in state['items']}
    expected = {record['fitifyId'] for record in records}
    if prior and set(prior) != expected:
        raise ValueError('Approved identity set changed; preserve the previous manifest and review before starting a different job')
    items = []
    for record in records:
        link = association(record)
        previous = prior.get(record['fitifyId'])
        if previous and previous['association'] != link:
            raise ValueError(f"{record['fitifyId']}: source/video/thumbnail association changed; refusing to reuse the checkpoint")
        extension = Path(urllib.parse.urlsplit(record['thumbnailUrl']).path).suffix.lower()
        if extension not in ('.jpg', '.jpeg', '.png', '.webp'):
            raise ValueError('Unsupported thumbnail filename extension')
        filename = f"{record['fitifySlug']}--{record['fitifyId']}{extension}"
        items.append(previous or dict(fitifyId=record['fitifyId'], association=link,
            thumbnail=dict(path=f'thumbnails/{filename}', status='pending', sourceUrl=record['thumbnailUrl'])))
    if len({item['thumbnail']['path'] for item in items}) != len(items):
        raise ValueError('Thumbnail filename collision')
    state.update(items=items, **provenance)
    return state


def download_one(url, target, robots_by_host, load_robots, user_agent, dashboard):
    """A single streaming attempt; caller supplies the collector's retry/backoff policy."""
    parsed = urllib.parse.urlsplit(url)
    host = f'{parsed.scheme}://{parsed.netloc}'
    robots = robots_by_host.get(host)
    if robots is None:
        robots = load_robots(host)
        robots_by_host[host] = robots
    if not robots.can_fetch(user_agent, url):
        raise RuntimeError(f'robots.txt disallows {url}')
    part = target.with_suffix(target.suffix + '.part')
    validator_path = part.with_suffix(part.suffix + '.json')
    try:
        saved = json.loads(validator_path.read_text()) if validator_path.exists() else {}
    except (ValueError, OSError):
        saved = {}
    # Resume only with a server validator and the exact original URL.
    etag = saved.get('etag')
    strong_etag = etag if etag and not etag.startswith('W/') else None
    resume = saved.get('url') == url and (strong_etag or saved.get('lastModified'))
    offset = part.stat().st_size if part.exists() and resume else 0
    if offset >= MAX_BYTES:
        offset = 0
    headers = {'User-Agent': user_agent, 'Accept': 'image/jpeg,image/png,image/webp', 'Accept-Encoding': 'identity'}
    if offset:
        headers.update(Range=f'bytes={offset}-', **{'If-Range': strong_etag or saved['lastModified']})
    request = urllib.request.Request(url, headers=headers)
    try:
        response = urllib.request.urlopen(request, timeout=45)
    except urllib.error.HTTPError as exc:
        if exc.code == 416:
            part.unlink(missing_ok=True)
            validator_path.unlink(missing_ok=True)
        raise
    with response:
        status = response.status
        if response.geturl() != url:
            raise ValueError(f'Unexpected thumbnail redirect: {response.geturl()} (HTTP {status})')
        if status not in (200, 206):
            raise ValueError(f'Unexpected thumbnail HTTP status {status}: {url}')
        if response.headers.get_content_type() not in ('image/jpeg', 'image/png', 'image/webp', 'application/octet-stream'):
            raise ValueError(f"HTTP {status}: unexpected thumbnail Content-Type {response.headers.get('Content-Type')}")
        if status == 206:
            match = re.fullmatch(r'bytes (\d+)-(\d+)/(\d+)', response.headers.get('Content-Range', ''))
            if not offset or not match or int(match[1]) != offset or int(match[2]) + 1 != int(match[3]):
                part.unlink(missing_ok=True)
                validator_path.unlink(missing_ok=True)
                raise ValueError('Invalid partial image response; refusing to append mismatched bytes')
            if strong_etag and response.headers.get('ETag') != strong_etag or not strong_etag and response.headers.get('Last-Modified') != saved.get('lastModified'):
                part.unlink(missing_ok=True)
                validator_path.unlink(missing_ok=True)
                raise ValueError('Partial image validator changed; retry with a complete response')
            total = int(match[3])
        else:
            offset = 0  # server ignored Range or changed If-Range: replace partial bytes, never append
            length = response.headers.get('Content-Length')
            total = int(length) if length and length.isdigit() else None
        if total is not None and total > MAX_BYTES:
            raise ValueError('Remote thumbnail exceeds the 10 MiB limit')
        atomic_json(validator_path, dict(url=url, etag=response.headers.get('ETag'), lastModified=response.headers.get('Last-Modified')))
        target.parent.mkdir(parents=True, exist_ok=True)
        received = offset
        with part.open('ab' if offset else 'wb') as output:
            while chunk := response.read(64 * 1024):
                received += len(chunk)
                if received > MAX_BYTES:
                    raise ValueError('Thumbnail exceeded the 10 MiB streaming limit')
                output.write(chunk)
                dashboard.record_download_bytes(len(chunk))
        if total is not None and received != total:
            raise ValueError(f'Incomplete thumbnail: expected {total} bytes, received {received}')
    try:
        image = validate_image(part)
    except Exception:
        # A structurally corrupt complete response cannot be made valid by appending to it.
        part.unlink(missing_ok=True)
        validator_path.unlink(missing_ok=True)
        raise
    expected_format = {'.jpg':'JPEG', '.jpeg':'JPEG', '.png':'PNG', '.webp':'WEBP'}[target.suffix.lower()]
    if image['format'] != expected_format:
        part.unlink(missing_ok=True)
        validator_path.unlink(missing_ok=True)
        raise ValueError(f"Image format {image['format']} differs from source filename {target.suffix}")
    part.replace(target)  # retain any prior completed image until replacement passes validation
    validator_path.unlink(missing_ok=True)
    return dict(**image, httpStatus=status, finalUrl=url, validatedAt=utc_now())


def collection_summary(root, state, dashboard, paused):
    valid = [item for item in state['items'] if item['thumbnail']['status'] == 'downloaded']
    image_paths = {item['thumbnail']['path']: item['thumbnail']['fileSizeBytes'] for item in valid}
    video_paths = {item['association']['video']['path']: item['association']['video']['fileSizeBytes'] for item in state['items']}
    all_video_bytes = sum(path.stat().st_size for path in (root / 'videos').glob('*.mp4'))
    partial_bytes = sum(path.stat().st_size for path in (root / 'thumbnails').glob('*.part'))
    return dict(allCollectedVideoStorageBytes=all_video_bytes, totalCollectionMediaStorageBytes=all_video_bytes + sum(image_paths.values()), partialStorageBytes=partial_bytes, approvedRecords=len(state['items']), downloadedAndValidated=len(valid),
        remaining=sum(item['thumbnail']['status'] == 'pending' for item in state['items']),
        failed=sum(item['thumbnail']['status'] == 'failed' for item in state['items']),
        thumbnailStorageBytes=sum(image_paths.values()), approvedVideoStorageBytes=sum(video_paths.values()),
        totalApprovedMediaStorageBytes=sum(image_paths.values()) + sum(video_paths.values()),
        downloadedThisRun=dashboard.video_downloaded, skippedThisRun=dashboard.video_skipped,
        failedThisRun=dashboard.video_failed, transferredThisRunBytes=dashboard.total_bytes,
        paused=paused, pauseReason=dashboard.pause_reason)


def collect_approved_thumbnails(root, rate, dashboard, load_robots, user_agent, retries):
    from PIL import Image  # fail before network/file changes if dependency is missing
    del Image
    records, provenance = approved_records(root)
    state = load_state(root, records, provenance)
    checkpoint_path = root / 'data/.thumbnail-progress.json'
    manifest_path = root / 'data/thumbnail-downloads.json'
    folder = root / 'thumbnails'
    folder.mkdir(exist_ok=True)
    dashboard.set_media_candidates(records, 'Thumbnails')
    dashboard.phase = 'Downloading approved Fitify exercise thumbnails'
    dashboard.refresh()
    robots_by_host = {}
    started = utc_now()
    paused = False
    interrupted = False
    def persist():
        state['updatedAt'] = utc_now()
        atomic_json(checkpoint_path, state)
        atomic_json(manifest_path, state)
    persist()
    try:
        for item in state['items']:
            link = item['association']; thumb = item['thumbnail']; target = root / thumb['path']
            dashboard.set_current(link['name'])
            if target.exists() and thumb['status'] == 'downloaded':
                try:
                    checked = validate_image(target)
                    if checked['sha256'] != thumb['sha256']:
                        raise ValueError('Local thumbnail checksum differs from checkpoint')
                    dashboard.finish_video(link['fitifyCategory'], 'skipped')
                    continue
                except Exception:
                    # Keep the existing file until a replacement is fully validated.
                    thumb['status'] = 'pending'
            thumb['status'] = 'pending'
            persist()
            error = None
            for attempt in range(retries):
                try:
                    # Same conservative request interval and retry backoff as the video collector.
                    time.sleep(rate)
                    info = download_one(link['thumbnailUrl'], target, robots_by_host, load_robots, user_agent, dashboard)
                    thumb.update(info, status='downloaded', sourceUrl=link['thumbnailUrl'])
                    thumb.pop('error', None)
                    dashboard.finish_video(link['fitifyCategory'], 'downloaded')
                    error = None
                    break
                except Exception as exc:
                    error = exc
                    if attempt + 1 < retries:
                        time.sleep((attempt + 1) * 2)
            if error:
                thumb.update(status='failed', error=dict(
                    status=error.code if isinstance(error, urllib.error.HTTPError) else None,
                    url=error.geturl() if isinstance(error, urllib.error.HTTPError) else link['thumbnailUrl'], message=str(error), failedAt=utc_now()))
                dashboard.record_error(link['name'], link['thumbnailUrl'], error)
                dashboard.finish_video(link['fitifyCategory'], 'failed')
            persist()  # every image is its own durable checkpoint
            if dashboard.consecutive_failures >= 5:
                paused = True
                dashboard.pause_reason = 'Paused after five consecutive thumbnail failures. Rerun the same command to resume.'
                break
    except KeyboardInterrupt:
        paused = interrupted = True
        dashboard.pause_reason = 'Interrupted; completed images and partial downloads are checkpointed. Rerun to resume.'
    finally:
        summary = collection_summary(root, state, dashboard, paused)
        state['summary'] = summary
        state['runs'].append(dict(startedAt=started, finishedAt=utc_now(), **summary))
        persist()
        failures = [item for item in state['items'] if item['thumbnail']['status'] == 'failed']
        report = ['# Approved Fitify thumbnail collection', '', f'Updated: {state["updatedAt"]}', '',
            f'- Approved exercises: {summary["approvedRecords"]}',
            f'- Downloaded and image-validated: {summary["downloadedAndValidated"]}',
            f'- Failed: {summary["failed"]}', f'- Remaining: {summary["remaining"]}',
            f'- Thumbnail storage: {summary["thumbnailStorageBytes"]:,} bytes',
            f'- Approved video storage: {summary["approvedVideoStorageBytes"]:,} bytes',
            f'- Combined approved local media: {summary["totalApprovedMediaStorageBytes"]:,} bytes',
            f'- All collected videos plus approved thumbnails: {summary["totalCollectionMediaStorageBytes"]:,} bytes',
            f'- Partial image files retained for resume: {summary["partialStorageBytes"]:,} bytes',
            f'- This run: {summary["downloadedThisRun"]} downloaded; {summary["skippedThisRun"]} validated/skipped; {summary["failedThisRun"]} failed.',
            '', '## Integrity and associations', '',
            '- Original image bytes are preserved: no resizing, re-encoding, watermark removal or cloud uploads.',
            '- Each completed thumbnail passed Pillow structural verification and full pixel decoding, size/dimension limits and SHA-256 hashing.',
            '- thumbnail-downloads.json links each original Fitify ID to its page, thumbnail URL, local image metadata, original video URL/path/checksum and proposed/current VicGym identity.',
            '- Video integrity and source/reconciliation association were checked before the download job. Original inventory/reconciliation data and videos are never modified.',
            '- Resume validates completed images before skipping; partial downloads use server ETag/Last-Modified validators and validated HTTP ranges. Checkpoints are written atomically after every image.',
            '', '## Failures', '']
        report += [f"- `{item['fitifyId']}`: {item['thumbnail']['error']}" for item in failures] or ['None.']
        if paused: report += ['', str(dashboard.pause_reason)]
        (root / 'thumbnail-collection-report.md').write_text('\n'.join(report) + '\n')
        dashboard.phase = 'Thumbnail collection paused' if paused else 'Thumbnail collection complete'
        dashboard.refresh()
        dashboard.finish({'Mode':'Approved thumbnails', 'Approved':summary['approvedRecords'],
            'Downloaded / validated':summary['downloadedAndValidated'], 'Downloaded this run':summary['downloadedThisRun'],
            'Skipped this run':summary['skippedThisRun'], 'Failed':summary['failed'], 'Remaining':summary['remaining'],
            'Thumbnail storage':f"{summary['thumbnailStorageBytes']:,} bytes",
            'Total approved local media':f"{summary['totalApprovedMediaStorageBytes']:,} bytes", 'Status':dashboard.pause_reason or 'Complete'})
    return 130 if interrupted else 1 if paused or summary['failed'] else 0
