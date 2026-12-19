"""Offline repeatable comparison, no cloud calls or messages."""
import sys
from datetime import datetime, timezone
from pathlib import Path
from statistics import median
from time import perf_counter

root = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(root),str(root/'backend/src')]
from rule_engine.evaluator import eligible

now = datetime(2030,1,1,tzinfo=timezone.utc)
members = [dict(userId=str(i),approved=i<3,canApprove=True,isRecipient=True) for i in range(4)]
for size in [10,50,100]:
    records = [dict(status='LOCKED', vaultId=str(i), rules=dict(operator='AND', conditions=[
        dict(type='DATE', value=now.isoformat()),dict(type='APPROVAL',required=3 if i%2 else 4)]))
        for i in range(size)]
    times = []
    for _ in range(101):
        start = perf_counter()
        passed = sum(eligible(v,members,now) for v in records)
        times.append(1000*(perf_counter()-start))
        assert passed==size//2
    print(f'{size} vaults, {passed} eligible, median {median(times):.3f} ms, p95 {sorted(times)[95]:.3f} ms')
