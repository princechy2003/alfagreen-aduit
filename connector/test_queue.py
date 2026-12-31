import connector as c
from types import SimpleNamespace
import datetime as dt
import tempfile
from pathlib import Path
now=dt.datetime(2026,12,31,14)
rows=[SimpleNamespace(timestamp=now,user_id=str(i),punch=0) for i in range(215)]
with tempfile.TemporaryDirectory() as d:
    path=Path(d)/'test.db'
    db=c.database(path)
    assert c.queue(db,rows*2,now.date(),now)==0
    assert c.queue(db,[SimpleNamespace(timestamp=now,user_id='x')],now.date(),now)==1
    try:
        c.drain(db,True,lambda events:None)
    except ValueError:
        pass
    else:
        raise AssertionError()
    db.close()
    db=c.database(path)
    batches=[]
    def post(events):
        batches.append(len(events))
        return len(events)
    assert c.drain(db,False,post)==215 and batches==[100,100,15]
    c.queue(db,rows,now.date(),now)
    assert c.drain(db,True,post)==0 and batches[-1]==0
    db.close()
print('Offline retry, deduplication, bad acknowledgment, batching and heartbeat passed')
