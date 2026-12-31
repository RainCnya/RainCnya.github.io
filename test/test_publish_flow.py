"""Publish to a local disposable bare repository, never the blog."""
from pathlib import Path
import tempfile
import unittest

from tools.daily_publish import execute, git


class PublishFlow(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        base = Path(tmp.name)
        self.root = base/'blog'
        self.remote = (base/'test.git').as_posix()
        self.posts = self.root/'source/_posts'
        self.note = self.posts/'250_Learning/力学.md'
        self.image = self.posts/'Attachments/示意 图.jpg'
        self.copy = self.root/'source/img/posts/testkey/示意 图.jpg'
        self.note.parent.mkdir(parents=True)
        self.image.parent.mkdir()
        git(base,'init','-q','--bare','-b','main',self.remote)
        git(self.root,'init','-q','-b','main')
        for key, value in [('user.email','test@example.invalid'),('user.name','Test'),
                           ('commit.gpgsign','false'),('core.hooksPath',(base/'no-hooks').as_posix())]:
            git(self.root,'config',key,value)
        git(self.root,'commit','--allow-empty','-qm','base')
        git(self.root,'remote','add','origin',self.remote)
        git(self.root,'push','-q','-u','origin','main')
        self.base = git(self.root,'rev-parse','HEAD')
        self.text = '---\ntitle: 力学\nabbrlink: testkey\nstatus: published\n---\n![[Attachments/示意 图.jpg|360]]\n'
        self.note.write_text(self.text,encoding='utf8')
        self.image.write_bytes(b'only selected')
        (self.image.parent/'unused.png').write_bytes(b'private')
        (self.posts/'other.md').write_text('private',encoding='utf8')
        self.files = ['250_Learning/力学.md','Attachments/示意 图.jpg']

    def run_flow(self, dry=False, ask=lambda _: 'PUBLISH'):
        execute(self.root,self.posts,self.files,dry_run=dry,remote=self.remote,ask=ask)

    def assert_untouched(self):
        self.assertFalse(self.copy.exists())
        self.assertEqual(git(self.root,'rev-parse','HEAD'),self.base)
        self.assertEqual(git(Path(self.remote),'rev-parse','main'),self.base)
        self.assertEqual(git(self.root,'diff','--cached','--name-only'),'')
        self.assertEqual(self.image.read_bytes(),b'only selected')

    def test_dry_and_cancel(self):
        self.run_flow(True,self.fail)
        self.assert_untouched()
        self.run_flow(ask=lambda _: 'no')
        self.assert_untouched()

    def test_refuse_drafts(self):
        for field in ('status: developing','draft: true','published: false'):
            self.note.write_text(self.text.replace('status: published',field),encoding='utf8')
            with self.subTest(field=field),self.assertRaisesRegex(ValueError,'Unpublished'):
                self.run_flow()
        self.assert_untouched()

    def test_changed_since_preview(self):
        def change(_):
            self.note.write_text(self.text+'edit',encoding='utf8')
            return 'PUBLISH'
        with self.assertRaisesRegex(ValueError,'changed after preview'):
            self.run_flow(ask=change)
        self.assert_untouched()

    def test_staged_files_preserved(self):
        git(self.root,'add','--','source/_posts/other.md')
        with self.assertRaisesRegex(ValueError,'Existing staged'):
            self.run_flow()
        self.assertEqual(git(self.root,'diff','--cached','--name-only'),'source/_posts/other.md')
        self.assertFalse(self.copy.exists())

    def test_selected_only(self):
        self.run_flow()
        published = git(Path(self.remote),'ls-tree','-r','--name-only','-z','main')
        self.assertEqual(set(published.rstrip('\0').split('\0')),
                         {p.relative_to(self.root).as_posix() for p in (self.note,self.copy)})
        self.assertEqual(self.copy.read_bytes(),self.image.read_bytes())
        self.assertEqual(git(self.root,'rev-parse','HEAD'),git(Path(self.remote),'rev-parse','main'))

    def test_changed_push_url(self):
        git(self.root,'remote','set-url','--push','origin',self.root.as_posix())
        with self.assertRaisesRegex(ValueError,'Unexpected remote'):
            self.run_flow()
        self.assert_untouched()

    def legacy(self, ask, dry=False):
        execute(self.root,self.posts,[self.files[0]],dry_run=dry,
                remote=self.remote,ask=ask,vault=self.vault)

    def make_legacy(self):
        self.vault = self.root.parent/'old'
        self.vault.mkdir()
        self.src = self.vault/'图.jpg'
        self.src.write_bytes(b'legacy')
        self.moved = self.posts/'Attachments/力学/图.jpg'
        self.central = self.copy.parent/'图.jpg'
        self.note.write_text(self.text.split('!')[0]+'![[图.jpg]] ![[图.jpg|320]]',encoding='utf8')

    def test_legacy_dry_and_cancel(self):
        self.make_legacy()
        self.legacy(self.fail, dry=True)
        for replies in (['no'], ['YES','no']):
            self.legacy(lambda _: replies.pop(0))
            self.assertTrue(self.src.exists())
            self.assertFalse(self.moved.exists())
            self.assertFalse(self.central.exists())
            self.assert_untouched()

    def test_legacy_move_once(self):
        self.make_legacy()
        replies = ['YES','PUBLISH']
        self.legacy(lambda _: replies.pop(0))
        self.assertFalse(self.src.exists())
        self.assertEqual(self.moved.read_bytes(), b'legacy')
        self.assertEqual(self.central.read_bytes(), b'legacy')
        self.assertEqual(set(git(Path(self.remote),'ls-tree','-r','--name-only','-z','main').rstrip(chr(0)).split(chr(0))),
                         {p.relative_to(self.root).as_posix() for p in (self.note,self.central)})

    def test_legacy_shared_kept(self):
        self.make_legacy()
        shared = self.image.parent/'图.jpg'
        self.src.rename(shared)
        replies = ['YES','PUBLISH']
        self.legacy(lambda _: replies.pop(0))
        self.assertEqual(self.central.read_bytes(), shared.read_bytes())
        self.assertFalse(self.moved.exists())

    def test_legacy_conflict(self):
        self.make_legacy()
        other = self.image.parent/'图.jpg'
        other.write_bytes(b'other')
        with self.assertRaisesRegex(ValueError, 'Ambiguous'):
            self.legacy(self.fail)
        other.rename(self.image.parent/'different.jpg')
        self.central.parent.mkdir(parents=True)
        self.central.write_bytes(b'other')
        with self.assertRaisesRegex(ValueError, 'differs'):
            self.legacy(self.fail)
        self.assertEqual(self.central.read_bytes(),b'other')
        self.assertTrue(self.src.exists())
        self.assertFalse(self.moved.exists())

    def test_legacy_changed_after_confirmation(self):
        self.make_legacy()
        def change(prompt):
            if 'YES' in prompt:
                return 'YES'
            self.src.write_bytes(b'changed')
            return 'PUBLISH'
        with self.assertRaisesRegex(ValueError,'changed after preview'):
            self.legacy(change)
        self.assertEqual(self.src.read_bytes(),b'changed')
        self.assertFalse(self.moved.exists())
        self.assertFalse(self.central.exists())

    def test_explicit_public_image(self):
        self.copy.parent.mkdir(parents=True)
        self.copy.write_bytes(b'image')
        self.files = [self.copy.relative_to(self.root).as_posix()]
        self.run_flow()
        self.assertEqual(git(Path(self.remote),'ls-tree','-r','--name-only','-z','main'), self.files[0]+chr(0))


if __name__ == '__main__':
    unittest.main()
