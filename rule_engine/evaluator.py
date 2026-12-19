from datetime import datetime, timedelta
from afterkey.validation import validate_rule

def eligible(vault, members, now):
    """Fail closed on incomplete rules."""
    if vault.get('status') != 'LOCKED' or not any(m.get('isRecipient') is True for m in members):
        return False
    votes = {m['userId'] for m in members if m.get('approved') is True and m.get('canApprove') is True}

    def check(rule):
        if 'operator' in rule:
            values = [check(child) for child in rule['conditions']]
            if not values:
                raise ValueError('empty group')
            return (all if rule['operator'] == 'AND' else any)(values)
        if rule['type'] == 'DATE':
            return now >= datetime.fromisoformat(rule['value'])
        if rule['type'] == 'APPROVAL':
            return len(votes) >= rule['required']
        last = datetime.fromisoformat(vault['lastCheckInAt'])
        return now >= last + timedelta(days=rule['days']+1)

    return check(validate_rule(vault['rules']))



def reminders(vault, now):
    """Two reminders per distinct inactivity deadline, reset by check-in."""
    if vault['status'] != 'LOCKED':
        return []
    last = datetime.fromisoformat(vault['lastCheckInAt'])
    def delays(rule):
        if 'operator' in rule:
            for child in rule['conditions']:
                yield from delays(child)
        elif rule['type']=='INACTIVITY':
            yield rule['days']
    due = []
    for days in set(delays(validate_rule(vault['rules']))):
        age = now - last - timedelta(days=days)
        if timedelta() <= age < timedelta(days=1):
            stage = 2 if age >= timedelta(hours=12) else 1
            marker = f"{vault['lastCheckInAt']}#{days}#{stage}"
            if marker not in vault.get('reminded',[]):
                due.append((marker,stage))
    return due
