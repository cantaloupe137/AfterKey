"""Deploy the AfterKey API and D workers from a clean staging directory."""
import io
import json
import zipfile
from pathlib import Path
import boto3

root = Path(__file__).resolve().parents[1]
session = boto3.Session(region_name='us-east-1')
client = session.client
acct = client('sts').get_caller_identity()['Account']
if acct != '667447912870':
    raise RuntimeError('Verify classroom account before deployment')
role = 'arn:aws:iam::'+acct+':role/LabRole'
lam, sqs, sns, events, cog, api = map(client, ['lambda','sqs','sns','events','cognito-idp','apigatewayv2'])
origin = 'https://ztpxxvqhe8.execute-api.us-east-1.amazonaws.com'
label = 'AfterKey D v1'


def queue(name, attrs):
    url = sqs.create_queue(QueueName='AfterKey-'+name, Attributes=attrs)['QueueUrl']
    arn = sqs.get_queue_attributes(QueueUrl=url,AttributeNames=['QueueArn'])['Attributes']['QueueArn']
    return url, arn


def deploy(name, handler, env):
    name = 'AfterKey-'+name
    data = io.BytesIO()
    with zipfile.ZipFile(data,'w',zipfile.ZIP_DEFLATED) as z:
        for f in (root/'backend/src/afterkey').glob('*.py'):
            z.write(f,'afterkey/'+f.name)
        z.write(root/'infrastructure/pipeline.py','pipeline.py')
        z.write(root/'rule_engine/evaluator.py','evaluator.py')
    config = dict(FunctionName=name,Runtime='python3.12',Role=role,Description=label,
                  Handler=handler,Timeout=30,MemorySize=256,Environment={'Variables':env})
    try:
        old = lam.get_function_configuration(FunctionName=name)
    except lam.exceptions.ResourceNotFoundException:
        fn = lam.create_function(**config,Code={'ZipFile':data.getvalue()})
        lam.get_waiter('function_active_v2').wait(FunctionName=name)
    else:
        if old['Description'] != label:
            raise RuntimeError('Name collision '+name)
        lam.update_function_configuration(**config)
        wait = lam.get_waiter('function_updated_v2')
        wait.wait(FunctionName=name)
        fn = lam.update_function_code(FunctionName=name,ZipFile=data.getvalue())
        wait.wait(FunctionName=name)
    print(name,flush=True)
    return fn['FunctionArn']


def allow(fn, sid, principal, source):
    try:
        lam.add_permission(FunctionName=fn,StatementId=sid,Action='lambda:InvokeFunction',
                           Principal=principal,SourceArn=source)
    except lam.exceptions.ResourceConflictException:
        pass


def automation():
    _, dead = queue('DeliveryDLQ',{'MessageRetentionPeriod':'1209600'})
    url, arn = queue('DeliveryQueue',{'VisibilityTimeout':'180',
        'RedrivePolicy':json.dumps({'deadLetterTargetArn':dead,'maxReceiveCount':'4'})})
    topic = sns.create_topic(Name='AfterKey-Notifications')['TopicArn']
    work = deploy('DeliverVault','pipeline.worker',{'TOPIC_ARN':topic})
    check = deploy('CheckConditions','pipeline.scan',{'QUEUE_URL':url,'TOPIC_ARN':topic,'FILES_BUCKET':'afterkey-files-'+acct})
    mappings = lam.list_event_source_mappings(FunctionName=work,EventSourceArn=arn)['EventSourceMappings']
    if not mappings:
        lam.create_event_source_mapping(FunctionName=work,EventSourceArn=arn,BatchSize=5,
                                         FunctionResponseTypes=['ReportBatchItemFailures'])
    elif not any(m['State'] in ('Enabled', 'Enabling', 'Creating') for m in mappings):
        print('WARNING: DeliveryQueue trigger is inactive. Check pending deliveries before enabling it.',flush=True)
    name = 'AfterKey-CheckSchedule'
    rule = events.put_rule(Name=name,ScheduleExpression='rate(1 minute)',State='ENABLED')
    allow(check,'Schedule','events.amazonaws.com',rule['RuleArn'])
    result = events.put_targets(Rule=name,Targets=[{'Id':'CheckConditions','Arn':check}])
    if result['FailedEntryCount']:
        raise RuntimeError(result['FailedEntries'])
    print('Schedule ready',flush=True)


def backend():
    pool = next((p['Id'] for p in cog.list_user_pools(MaxResults=60)['UserPools'] if p['Name']=='AfterKey-Users'),None)
    if not pool:
        pool = cog.create_user_pool(PoolName='AfterKey-Users',
            AdminCreateUserConfig={'AllowAdminCreateUserOnly':True})['UserPool']['Id']
    app = next((a['ClientId'] for a in cog.list_user_pool_clients(UserPoolId=pool,MaxResults=60)['UserPoolClients']
                if a['ClientName']=='AfterKey-Web'),None)
    if not app:
        app = cog.create_user_pool_client(UserPoolId=pool,ClientName='AfterKey-Web',GenerateSecret=False,
            ExplicitAuthFlows=['ALLOW_USER_SRP_AUTH','ALLOW_REFRESH_TOKEN_AUTH','ALLOW_USER_PASSWORD_AUTH'],
            PreventUserExistenceErrors='ENABLED')['UserPoolClient']['ClientId']
    print('Pool',pool,'Client',app,flush=True)
    bucket = 'afterkey-files-'+acct
    s3 = client('s3')
    try:
        rules = s3.get_bucket_cors(Bucket=bucket)['CORSRules']
    except Exception as e:
        if getattr(e,'response',{}).get('Error',{}).get('Code')!='NoSuchCORSConfiguration':
            raise
        rules = []
    rules = [r for r in rules if r.get('ID')!='AfterKeyUpload']
    rules.append(dict(ID='AfterKeyUpload',AllowedOrigins=[origin],AllowedMethods=['PUT','GET'],
                      AllowedHeaders=['if-none-match','content-type'],MaxAgeSeconds=300))
    s3.put_bucket_cors(Bucket=bucket,CORSConfiguration={'CORSRules':rules})
    fn = deploy('Backend','afterkey.handler.lambda_handler',{'DIRECTORY_POOL':pool,'FILES_BUCKET':bucket})
    site = next((a for a in api.get_apis()['Items'] if a['Name']=='AfterKey-Backend'),None)
    if not site:
        site = api.create_api(Name='AfterKey-Backend',Description=label,ProtocolType='HTTP',
            CorsConfiguration={'AllowOrigins':[origin],'AllowMethods':['GET','POST','OPTIONS'],
                               'AllowHeaders':['authorization','content-type']})
    if site.get('Description') != label:
        raise RuntimeError('API name collision')
    aid = site['ApiId']
    print(site['ApiEndpoint'],flush=True)
    auth = next((a for a in api.get_authorizers(ApiId=aid).get('Items',[]) if a['Name']=='AfterKeyJWT'),None)
    if not auth:
        auth = api.create_authorizer(ApiId=aid,AuthorizerType='JWT',Name='AfterKeyJWT',
            IdentitySource=['$request.header.Authorization'],
            JwtConfiguration={'Issuer':'https://cognito-idp.us-east-1.amazonaws.com/'+pool,'Audience':[app]})
    allow(fn,'Api'+aid,'apigateway.amazonaws.com',f'arn:aws:execute-api:us-east-1:{acct}:{aid}/*/*/vaults*')
    allow(fn,'Users'+aid,'apigateway.amazonaws.com',f'arn:aws:execute-api:us-east-1:{acct}:{aid}/*/GET/users')
    integration = next((i for i in api.get_integrations(ApiId=aid)['Items'] if i.get('IntegrationUri')==fn),None)
    if not integration:
        integration = api.create_integration(ApiId=aid,IntegrationType='AWS_PROXY',IntegrationUri=fn,PayloadFormatVersion='2.0')
    routes = {r['RouteKey'] for r in api.get_routes(ApiId=aid)['Items']}
    desired = {'GET /users','GET /vaults','POST /vaults','GET /vaults/{id}'}
    desired.update({'GET /vaults/profile/avatar', 'POST /vaults/profile/avatar'})
    desired.update({'GET /vaults/{id}/files/{fileId}','POST /vaults/{id}/upload',
                    'POST /vaults/{id}/files/confirm','GET /vaults/notifications','POST /vaults/notifications','POST /vaults/notifications/read'})
    desired.update('POST /vaults/{id}/'+a for a in ('receive','invite','seal','approve','cancel','check-in','edit','trash','restore','purge','reopen'))
    for route in desired - routes:
        api.create_route(ApiId=aid,RouteKey=route,AuthorizationType='JWT',AuthorizerId=auth['AuthorizerId'],
                         Target='integrations/'+integration['IntegrationId'])
    if not api.get_stages(ApiId=aid)['Items']:
        api.create_stage(ApiId=aid,StageName='$default',AutoDeploy=True)
    print('API ready')


if __name__ == '__main__':
    import sys
    if 'api' not in sys.argv:
        automation()
    if 'workers' not in sys.argv:
        backend()
