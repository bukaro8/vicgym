"""Local regressions for integrity, resume, identity binding, retries and checkpointing."""
from email.message import Message
from io import BytesIO
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import urllib.error
from PIL import Image
import collect_thumbnails as thumbnails
from collect_fitify import CollectionDashboard


def jpeg():
    buf = BytesIO()
    Image.new('RGB', (32, 24), 'green').save(buf, format='JPEG')
    return buf.getvalue()

class Response(BytesIO):
    def __init__(self, body, status=200, headers=None):
        super().__init__(body); self.status=status; self.headers=Message()
        for k,v in {'Content-Type':'image/jpeg', 'Content-Length':str(len(body)), **(headers or {})}.items():
            self.headers[k]=v
    def geturl(self): return 'https://static.gofitify.com/test.jpg'

class Robots:
    def can_fetch(self, *_): return True

class ThumbnailTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory(); self.root=Path(self.temp.name)
        self.target=self.root/'thumbnails/example--db001.jpg';self.target.parent.mkdir()
        self.dashboard=CollectionDashboard();self.url='https://static.gofitify.com/test.jpg'
    def tearDown(self): self.temp.cleanup()
    def attempt(self):
        return thumbnails.download_one(self.url,self.target,{},lambda _:Robots(),'test',self.dashboard)
    def test_integrity_rejects_html_and_truncated_images(self):
        for body in (b'<html>not an image</html>',jpeg()[:80]):
            self.target.write_bytes(body)
            with self.assertRaises(Exception): thumbnails.validate_image(self.target)
        self.target.write_bytes(jpeg())
        self.assertEqual(thumbnails.validate_image(self.target)['width'],32)
    def test_dimension_limit_rejects_valid_but_excessively_wide_image(self):
        Image.new('RGB',(8193,1)).save(self.target)
        with self.assertRaisesRegex(ValueError,'dimensions'): thumbnails.validate_image(self.target)
    def test_resume_uses_range_and_validator(self):
        body=jpeg();part=self.target.with_suffix('.jpg.part');part.write_bytes(body[:40])
        thumbnails.atomic_json(part.with_suffix('.part.json'),{'url':self.url,'etag':'"stable"'})
        with patch.object(thumbnails.urllib.request,'urlopen',return_value=Response(body[40:],206,{'Content-Range':f'bytes 40-{len(body)-1}/{len(body)}','ETag':'"stable"'})) as request:
            result=self.attempt()
        self.assertEqual(request.call_args.args[0].get_header('Range'),'bytes=40-')
        self.assertEqual(self.target.read_bytes(),body)
        self.assertEqual(result['httpStatus'],206)
    def test_server_ignores_range_replaces_partial_instead_of_appending(self):
        body=jpeg();part=self.target.with_suffix('.jpg.part');part.write_bytes(b'old partial')
        thumbnails.atomic_json(part.with_suffix('.part.json'),{'url':self.url,'etag':'"old"'})
        with patch.object(thumbnails.urllib.request,'urlopen',return_value=Response(body)):
            self.attempt()
        self.assertEqual(self.target.read_bytes(),body)
    def test_corrupted_replacement_preserves_existing_completed_file(self):
        self.target.write_bytes(jpeg()); original=self.target.read_bytes()
        with patch.object(thumbnails.urllib.request,'urlopen',return_value=Response(b'corrupted')):
            with self.assertRaises(Exception): self.attempt()
        self.assertEqual(self.target.read_bytes(),original)
    def test_changed_association_is_rejected(self):
        record=dict(fitifyId='db001',fitifySlug='test',fitifyCategory='dumbbell',originalName='Test',classification='New exercise ready for import',proposedSlug='dumbbell-test',sourcePageUrl='https://gofitify.com/exercises/test',thumbnailUrl=self.url,demonstrationVideoUrl='https://static.gofitify.com/video.mp4',videoFilename='test.mp4',video={'path':'videos/test.mp4','sha256':'original'})
        state=thumbnails.load_state(self.root,[record],{})
        thumbnails.atomic_json(self.root/'data/thumbnail-downloads.json',state)
        record['video']['sha256']='changed'
        with self.assertRaisesRegex(ValueError,'association changed'):
            thumbnails.load_state(self.root,[record],{})
    def test_completed_file_is_validated_and_skipped_on_restart(self):
        record=dict(fitifyId='db001',fitifySlug='test',fitifyCategory='dumbbell',originalName='Test',classification='New exercise ready for import',proposedSlug='dumbbell-test',sourcePageUrl='https://gofitify.com/exercises/test',thumbnailUrl=self.url,demonstrationVideoUrl='https://static.gofitify.com/video.mp4',videoFilename='test.mp4',video={'path':'videos/test.mp4','fileSizeBytes':1})
        state=thumbnails.load_state(self.root,[record],{})
        target=self.root/state['items'][0]['thumbnail']['path'];target.write_bytes(jpeg())
        state['items'][0]['thumbnail'].update(thumbnails.validate_image(target),status='downloaded')
        thumbnails.atomic_json(self.root/'data/thumbnail-downloads.json',state)
        with patch.object(thumbnails,'approved_records',return_value=([record],{})), patch.object(thumbnails,'download_one') as download, patch.object(self.dashboard,'finish'):
            result=thumbnails.collect_approved_thumbnails(self.root,.8,self.dashboard,lambda _:Robots(),'test',2)
        self.assertEqual(result,0)
        download.assert_not_called()
        self.assertEqual(self.dashboard.video_skipped,1)
        saved=json.loads((self.root/'data/thumbnail-downloads.json').read_text())
        self.assertEqual(saved['summary']['downloadedAndValidated'],1)
        self.assertEqual(saved['items'][0]['association']['video'],record['video'])

    def test_five_failures_pause_and_save_manifest(self):
        records=[dict(fitifyId=f'db{i}',fitifySlug=f'test-{i}',fitifyCategory='dumbbell',originalName=f'Test {i}',classification='New exercise ready for import',proposedSlug=f'dumbbell-test-{i}',sourcePageUrl='https://gofitify.com/exercises/test',thumbnailUrl=self.url,demonstrationVideoUrl='https://static.gofitify.com/video.mp4',videoFilename=f'test-{i}.mp4',video={'path':f'videos/test-{i}.mp4','fileSizeBytes':1}) for i in range(6)]
        failure=urllib.error.HTTPError(self.url,503,'Service Unavailable',{},None)
        with patch.object(thumbnails,'approved_records',return_value=(records,{})), patch.object(thumbnails,'download_one',side_effect=failure) as download, patch.object(thumbnails.time,'sleep'), patch.object(self.dashboard,'finish'):
            result=thumbnails.collect_approved_thumbnails(self.root,.8,self.dashboard,lambda _:Robots(),'test',2)
        state=json.loads((self.root/'data/thumbnail-downloads.json').read_text())
        self.assertEqual(result,1)
        self.assertEqual(download.call_count,10)
        self.assertEqual(state['summary']['failed'],5)
        self.assertEqual(state['summary']['remaining'],1)
        self.assertEqual(state['items'][0]['thumbnail']['error']['status'],503)

if __name__=='__main__': unittest.main()
