from model import Studio,capacity,Wallet
from datetime import date
import unittest
class Store(unittest.TestCase):
 def test_access(self):
    s=Studio('owner');t=date(2026,12,27)
    with self.assertRaises(ValueError):s.plan('owner',5,t,'p')
    self.assertTrue(s.wallet.post('payment:1',200000))
    self.assertFalse(s.wallet.post('payment:1',200000))
    self.assertTrue(s.plan('owner',5,t,'p'))
    self.assertFalse(s.plan('owner',5,t,'p'))
    self.assertEqual(s.wallet.balance,170000)
    for n in range(9):s.invite_accepted('owner',str(n))
    with self.assertRaises(ValueError):s.invite_accepted('owner','10')
    with self.assertRaises(PermissionError):s.plan('0',10,t,'x')
    self.assertEqual(capacity(s,'1',t),(18,20))
    self.assertEqual(capacity(s,'other',t),(5,12))
    self.assertEqual(capacity(None,'other',t,13,8),(18,20))
    s.plan('owner',10,t,'p2');s.plan('owner',30,t,'p3')
    self.assertEqual(s.wallet.balance,0)
    self.assertEqual(capacity(s,'1',s.until),(5,12))
 def test_catalog(self):
    s=Studio('owner');t=date(2028,2,29)
    s.wallet.post('credit',30000);s.plan('owner',5,t,'p')
    self.assertEqual(s.until,date(2029,2,28))
    def add(pid,url='https://example.org/'):return s.submit('owner',pid,'Плеер','Музыка',url,'Личные файлы',t)
    for url in ('file:///test','http://example.org','https://a:b@example.org'):
        with self.assertRaises(ValueError):add('x',url)
    for i in range(5):add(str(i))
    with self.assertRaises(ValueError):add('6')
    self.assertFalse(s.catalog(t))
    add('1')
    with self.assertRaises(ValueError):s.review_from_moderator('1',1,'listed',t)
    s.review_from_moderator('1',2,'listed',t)
    self.assertEqual(len(s.catalog(t,'плеер','Музыка')),1)
    self.assertFalse(s.catalog(s.until))
    s.blocked=True;self.assertFalse(s.catalog(t))
    with self.assertRaises(PermissionError):add('2')
if __name__=='__main__':unittest.main()
