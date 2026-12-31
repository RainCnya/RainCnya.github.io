"""Pure path tests only. No Junction, checkout, commit, or network."""
import unittest
from tools.daily_publish import article_path

class PublishInput(unittest.TestCase):
    def test_publish_aliases(self):
        rel='210_Atlas/10_数据结构/11_树形结构/笔记 A.md'
        for prefix in ('', '200_Publish/', 'source/_posts/', 'H:/MiQiu/200_Publish/', 'H:/Hexo_Blog/source/_posts/'):
            self.assertEqual(article_path('"'+(prefix+rel).replace('/','\\')+'"').as_posix(),'source/_posts/'+rel)

    def test_protected(self):
        for bad in ('', '..', 'D:/other/a.md', 'H:article.md', '/other/a.md',
                    '200_Publish/../private.md', '200_Publish/HomePage.md',
                    'source/_posts/260_Records/Temp/a.md','270_Solutions/ABC/ABC482.md',
                    '210_Atlas/20_图论/生成树题型整理.md', 'source/css/custom_v1.css',
                    '210_Atlas/*', 'source/_posts', '200_Publish'):
            with self.subTest(bad=bad),self.assertRaises(ValueError):
                article_path(bad)

if __name__=='__main__':
    unittest.main()
