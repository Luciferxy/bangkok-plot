import json,sys,re,collections
kinds=collections.Counter(); hits=collections.Counter(); bad=0; n=0; first=last=None
pats={"private key":r"-----BEGIN [A-Z ]*PRIVATE KEY","github token":r"\bgh[pousr]_[A-Za-z0-9]{30,}","api key (sk-)":r"\bsk-[A-Za-z0-9_-]{20,}","aws key":r"\bAKIA[0-9A-Z]{16}\b","nvidia key":r"\bnvapi-[A-Za-z0-9_-]{20,}","email address":r"[\w.+-]+@(?:gmail|outlook|yahoo|icloud)\.\w+","home folder path":r"/Users/[a-z]+"}
for line in open(sys.argv[1],encoding="utf-8"):
    n+=1
    try: d=json.loads(line)
    except ValueError: bad+=1; continue
    kinds[d.get("type")]+=1
    t=d.get("timestamp")
    if t: first=first or t; last=t
    for k,p in pats.items(): hits[k]+=len(re.findall(p,line))
print("lines",n,"unreadable",bad,"from",first,"to",last); print(dict(kinds)); print({k:v for k,v in hits.items() if v})
