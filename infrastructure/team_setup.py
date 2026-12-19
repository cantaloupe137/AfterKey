"""Run via SSH with stdout redirected to a private new file on the operator's WSL."""
import secrets
import sys
import boto3

if sys.stdout.isatty():
    raise SystemExit('Redirect into a private file first')
c = boto3.client('cognito-idp',region_name='us-east-1')
pool = 'us-east-1_K9m17DZZW'
for letter in 'abcd':
    user = 'afterkey-'+letter
    password = 'Ak9!'+secrets.token_urlsafe(16)
    try:
        c.admin_create_user(UserPoolId=pool,Username=user,MessageAction='SUPPRESS',
                            TemporaryPassword=password)
    except c.exceptions.UsernameExistsException:
        continue
    print(user,password,flush=True)
