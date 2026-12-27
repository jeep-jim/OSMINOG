"""Offline reference model. IDs and events come from trusted server adapters only.
No payment provider, HTTP endpoint, personal path or package upload.
"""
from dataclasses import dataclass,field
from datetime import date
from calendar import monthrange
from urllib.parse import urlsplit

# Test value units only. Production exchange rate and rounding require approval.
PLANS={5:30000,10:90000,30:200000}
def advance(day,months):
    y,m=divmod(day.year*12+day.month-1+months,12)
    return date(y,m+1,min(day.day,monthrange(y,m+1)[1]))

@dataclass
class Wallet:
    events:dict=field(default_factory=dict)
    @property
    def balance(self):return sum(self.events.values())
    def post(self,key,amount):
        if type(amount)!=int or not key or not amount:raise ValueError('invalid event')
        if key in self.events:
            if self.events[key]!=amount:raise ValueError('conflicting replay')
            return False
        if self.balance+amount<0:raise ValueError('insufficient funds')
        self.events[key]=amount
        return True

@dataclass
class Studio:
    owner:str
    wallet:Wallet=field(default_factory=Wallet)
    members:set=field(default_factory=set)
    limit:int=0
    until:date=date.min
    blocked:bool=False
    products:dict=field(default_factory=dict)
    def guard(self,user,owner=False):
        if self.blocked or not (user==self.owner or (not owner and user in self.members)):
            raise PermissionError
    def invite_accepted(self,user,member):
        self.guard(user,True)
        if not member or member==self.owner or len(self.members)>=9:raise ValueError('team limit')
        self.members.add(member)
    def plan(self,user,limit,today,key):
        self.guard(user,True)
        if limit not in PLANS:raise ValueError('manual quote required')
        if 'plan:'+key in self.wallet.events:return False
        active=self.until>today
        if active and limit<self.limit:raise ValueError('downgrade at renewal only')
        # Lab hypothesis: full difference until existing end, no extra months.
        upgrade=active and limit>self.limit
        fee=PLANS[limit]-(PLANS[self.limit] if upgrade else 0)
        end=self.until if upgrade else advance(max(today,self.until),12)
        if active and not upgrade and self.until>(advance(today,12)):raise ValueError('already renewed')
        self.wallet.post('plan:'+key,-fee)
        self.until=end
        self.limit=limit
        return True
    def submit(self,user,pid,title,category,url,description,today):
        self.guard(user)
        if today>=self.until:raise PermissionError
        if pid not in self.products and len(self.products)>=self.limit:raise ValueError('quota')
        if not all(isinstance(v,str) and v.strip() and len(v)<=n for v,n in
                   [(pid,64),(title,80),(category,40),(url,2048),(description,1200)]):raise ValueError('metadata')
        u=urlsplit(url)
        if u.scheme!='https' or not u.hostname or u.username is not None or u.password is not None or u.fragment or u.query or '\\' in url:raise ValueError('public HTTPS address required')
        old=self.products.get(pid,{})
        if old.get('state')=='blocked':raise PermissionError
        rev=old.get('revision',0)+1
        self.products[pid]=dict(id=pid,title=title,category=category,url=url,description=description,revision=rev,state='review')
        return rev
    def review_from_moderator(self,pid,revision,result,today):
        product=self.products[pid]
        if result not in ('listed','rejected','blocked') or revision!=product['revision']:raise ValueError('invalid review')
        if result!='blocked' and (self.blocked or today>=self.until or product['state']!='review'):raise PermissionError
        if result=='listed' and sum(p['state']=='listed' for p in self.products.values())>=self.limit:raise ValueError('quota')
        product['state']=result
    def catalog(self,today,q='',category=None):
        if self.blocked or today>=self.until:return []
        return [dict(p) for p in self.products.values() if p['state']=='listed'
                and (category is None or category==p['category'])
                and q.casefold() in (p['title']+' '+p['description']).casefold()][:self.limit]

def capacity(studio,user,today,rooms=0,windows=0):
    if min(rooms,windows)<0 or rooms>13 or windows>8:raise ValueError('capacity')
    if studio and not studio.blocked and studio.until>today and user in studio.members|{studio.owner}:return 18,20
    return 5+rooms,12+windows
