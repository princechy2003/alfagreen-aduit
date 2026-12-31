"""Alfa Green K40 polling worker. Run with setup.ps1 under the enrolling Windows account."""
import os, sqlite3, sys, json, datetime as dt, logging, logging.handlers, time
from pathlib import Path
from urllib import request, error

ROOT = Path(os.getenv("LOCALAPPDATA", ".")) / "AlfaGreenK40"
URL = "https://alfa.jagannathconstructionnepal.com/api/k40/sync"
IP = "192.168.15.220"
SERIAL = "GED7250201004"
NEPAL = dt.timezone(dt.timedelta(hours=5, minutes=45))


def read_device(password):
    from zk import ZK
    client = ZK(IP, port=4370, password=password, timeout=15, ommit_ping=True)
    conn = client.connect()
    try:
        if str(conn.get_serialnumber()).strip() != SERIAL:
            raise ValueError("Unexpected device serial")
        return conn.get_attendance()
    finally:
        conn.disconnect()


def queue(db, logs, start, now):
    skipped = 0
    with db:
        for event in logs:
            ts = event.timestamp
            pin = str(event.user_id)
            flag = getattr(event, "punch", -1)
            if not isinstance(ts, dt.datetime) or ts > now or not (
                    pin.isascii() and pin.isdigit() and len(pin) <= 12):
                skipped += 1
                continue
            if ts.date() < start:
                continue
            if type(flag) is not int or not 0 <= flag <= 255:
                flag = -1
            db.execute("INSERT OR IGNORE INTO events(pin,stamp,flag) VALUES(?,?,?)",
                       (pin, ts.isoformat(timespec="seconds"), flag))
    return skipped


class NoRedirect(request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def send(events):
    data = json.dumps(dict(serial=SERIAL, events=events)).encode()
    req = request.Request(URL, data=data, headers={
        "Content-Type": "application/json", "Authorization": "Bearer " + os.environ["AG_TOKEN"]})
    with request.build_opener(NoRedirect()).open(req, timeout=25) as response:
        return json.load(response)["accepted"]


def drain(db, online, post=send):
    sent = 0
    while True:
        rows = db.execute("SELECT rowid,pin,stamp,flag FROM events WHERE sent=0 ORDER BY stamp LIMIT 100").fetchall()
        if not rows and (sent or not online):
            return sent
        events = [dict(pin=p, local=t, flag=f) for _, p, t, f in rows]
        accepted = post(events)
        if type(accepted) is not int or accepted != len(rows):
            raise ValueError("Invalid acknowledgment")
        if not rows:
            return sent
        with db:
            db.executemany("UPDATE events SET sent=1 WHERE rowid=?", [(r[0],) for r in rows])
        sent += len(rows)


def database(path):
    db = sqlite3.connect(path)
    db.execute("CREATE TABLE IF NOT EXISTS events(pin TEXT,stamp TEXT,flag INTEGER,sent INTEGER DEFAULT 0,PRIMARY KEY(pin,stamp,flag))")
    return db


def main():
    ROOT.mkdir(exist_ok=True)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s", handlers=[
        logging.handlers.RotatingFileHandler(ROOT / "sync.log", maxBytes=500000, backupCount=3),
        logging.StreamHandler()])
    password = int(os.environ.pop("AG_KEY"))
    start = dt.date.fromisoformat(os.environ["AG_START"])
    if "--probe" in sys.argv:
        print("Serial matched. Records read:", len(read_device(password)))
        return
    db = database(ROOT / "queue.sqlite")
    while True:
        online = False
        try:
            logs = read_device(password)
            skipped = queue(db, logs, start, dt.datetime.now(NEPAL).replace(tzinfo=None))
            logging.info("Read %d, invalid or future %d", len(logs), skipped)
            online = True
        except Exception as exc:
            logging.warning("Device or queue failure %s", type(exc).__name__)
        try:
            logging.info("Uploaded %d", drain(db, online))
        except error.HTTPError as exc:
            logging.warning("ERP HTTP %s", exc.code)
        except Exception as exc:
            logging.warning("ERP failure %s", type(exc).__name__)
        if "--once" in sys.argv:
            return
        time.sleep(300)


if __name__ == "__main__":
    main()
