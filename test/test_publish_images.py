import unittest
from tempfile import TemporaryDirectory
from pathlib import Path
from tools.publish_images import plan_images,create_images

class SharedImages(unittest.TestCase):
    def setUp(self):
        tmp=TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name)
        self.note='source/_posts/250_Learning/力学.md'
        self.image='source/_posts/Attachments/示意 图.png'
        self.out='source/img/posts/rc1/示意 图.png'
        for name in (self.note,self.image):
            (self.root/name).parent.mkdir(parents=True, exist_ok=True)
        (self.root/self.image).write_bytes(b'fixture')
        self.write('![[Attachments/示意 图.png|480]]')
    def write(self,body,key='rc1'):
        (self.root/self.note).write_text('---\nabbrlink: '+key+'\n---\n'+body,encoding='utf8')
    def test_selected_only(self):
        paths,copies=plan_images(self.root,[self.note,self.image])
        self.assertEqual(paths,[self.note,self.out])
        self.assertFalse((self.root/self.out).exists())
        create_images(self.root,copies)
        self.assertEqual((self.root/self.out).read_bytes(),b'fixture')
        self.assertEqual(plan_images(self.root,[self.note]),([self.note],{}))
        (self.root/self.image).write_bytes(b'new')
        with self.assertRaises(ValueError):plan_images(self.root,[self.note,self.image])
    def test_reject_ambiguous_and_implicit(self):
        for paths in [[self.note],[self.image],[self.note,self.image,'source/_posts/Attachments/unused.jpg']]:
            with self.assertRaises(ValueError):plan_images(self.root,paths)
        self.write('![[Attachments/示意 图.png]] ![[Attachments/other/示意 图.png]]')
        with self.assertRaises(ValueError):plan_images(self.root,[self.note,self.image])
    def test_examples_are_not_requests(self):
        self.write('~~~\n![[Attachments/示意 图.png]]\n~~~')
        with self.assertRaises(ValueError):plan_images(self.root,[self.note,self.image])
        self.write('![[Attachments/示意 图.png]]','../../invalid')
        with self.assertRaises(ValueError):plan_images(self.root,[self.note,self.image])
