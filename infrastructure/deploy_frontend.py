"""Run on EC2 with boto3 after building frontend/dist. Only serves static assets."""
import gzip
import io
from pathlib import Path
import zipfile
import boto3

NAME = 'AfterKey-Frontend'
REGION = 'us-east-1'
DIST = Path(__file__).resolve().parents[1] / 'frontend' / 'dist'
HANDLER = '''
import base64
import re
from pathlib import Path
FILES = %r

def handler(event, context):
    path = event['requestContext']['http']['path']
    if re.fullmatch(r'/(?:(?:inbox|profile|verify|vaults/[a-zA-Z0-9_-]+)/?)?', path):
        path = '/index.html'
    if path not in FILES:
        return {'statusCode':404, 'body':'Not found'}
    asset = path.startswith('/assets/')
    headers = {'Content-Type':FILES[path], 'X-Content-Type-Options':'nosniff',
               'Cache-Control':'public, max-age=31536000, immutable' if asset else 'no-cache'}
    file = Path(path[1:])
    if asset:
        headers['Vary'] = 'Accept-Encoding'
        encodings = event.get('headers', {}).get('accept-encoding', '').lower()
        if 'gzip' in (token.strip() for token in encodings.split(',')):
            headers['Content-Encoding'] = 'gzip'
            file = Path(path[1:]+'.gz')
    return {'statusCode':200, 'isBase64Encoded':True, 'headers':headers,
            'body':base64.b64encode(file.read_bytes()).decode()}
'''

def package():
    data = io.BytesIO()
    files = {'index.html':'text/html; charset=utf-8', 'favicon.svg':'image/svg+xml'}
    index = (DIST/'index.html').read_text(encoding='utf-8')
    for ext, kind in [('js','application/javascript'), ('css','text/css')]:
        for asset in (DIST/'assets').glob('*.'+ext):
            if '/assets/'+asset.name not in index:
                continue
            files['assets/'+asset.name] = kind
    with zipfile.ZipFile(data,'w',zipfile.ZIP_DEFLATED) as z:
        for name in files:
            z.write(DIST/name,name)
            if name.startswith('assets/'):
                z.writestr(name+'.gz',gzip.compress((DIST/name).read_bytes(),mtime=0))
        z.writestr('site_handler.py', HANDLER % {'/'+k:v for k,v in files.items()})
    return data.getvalue()

if __name__ == '__main__':
    session = boto3.Session(region_name=REGION)
    account = session.client('sts').get_caller_identity()['Account']
    lam = session.client('lambda')
    api = session.client('apigatewayv2')
    role = f'arn:aws:iam::{account}:role/LabRole'
    code = package()
    tag = 'AfterKey static React demo'
    try:
        fn = lam.get_function_configuration(FunctionName=NAME)
    except lam.exceptions.ResourceNotFoundException:
        fn = lam.create_function(FunctionName=NAME,Runtime='python3.12',Role=role,
            Description=tag,Handler='site_handler.handler',Code={'ZipFile':code})
        lam.get_waiter('function_active_v2').wait(FunctionName=NAME)
    else:
        if fn['Description'] != tag:
            raise RuntimeError('Unexpected existing function')
        lam.update_function_code(FunctionName=NAME,ZipFile=code)
        lam.get_waiter('function_updated_v2').wait(FunctionName=NAME)
    site = next((x for x in api.get_apis()['Items'] if x['Name']==NAME),None)
    if not site:
        site = api.create_api(Name=NAME,ProtocolType='HTTP',Description=tag)
    if site.get('Description') != tag:
        raise RuntimeError('Unexpected existing API')
    aid = site['ApiId']
    print(site['ApiEndpoint'],flush=True)
    try:
        lam.add_permission(FunctionName=NAME,StatementId='Web'+aid,
            Action='lambda:InvokeFunction',Principal='apigateway.amazonaws.com',
            SourceArn=f'arn:aws:execute-api:{REGION}:{account}:{aid}/*/GET/*')
    except lam.exceptions.ResourceConflictException:
        pass
    target = next((x for x in api.get_integrations(ApiId=aid)['Items']
                   if x.get('IntegrationUri')==fn['FunctionArn']),None)
    if not target:
        target = api.create_integration(ApiId=aid,IntegrationType='AWS_PROXY',
            IntegrationUri=fn['FunctionArn'],PayloadFormatVersion='2.0')
    existing = {x['RouteKey'] for x in api.get_routes(ApiId=aid)['Items']}
    for route in {'GET /','GET /{proxy+}'} - existing:
        api.create_route(ApiId=aid,RouteKey=route,Target='integrations/'+target['IntegrationId'])
    if not any(x['StageName']=='$default' for x in api.get_stages(ApiId=aid)['Items']):
        api.create_stage(ApiId=aid,StageName='$default',AutoDeploy=True)
