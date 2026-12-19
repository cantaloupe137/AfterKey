from unittest.mock import Mock, patch
import os
import sys
from pathlib import Path
from uuid import uuid4
sys.path[:0]=[str(Path(__file__).resolve().parents[1]/'backend/src'),str(Path(__file__).resolve().parent),str(Path(__file__).resolve().parents[1])]
import pipeline
from afterkey.storage import notification


def test_private_subscription():
    uid = str(uuid4())
    sns = Mock()
    arn='arn:aws:sns:us-east-1:000000000000:AfterKey-User-'+uid
    sns.create_topic.return_value={'TopicArn':arn}
    sns.list_subscriptions_by_topic.return_value={'Subscriptions':[]}
    with patch('boto3.client',return_value=sns),patch.dict(os.environ,TOPIC_ARN=arn):
        assert notification(uid,{'email':'demo@example.com'})['state']=='pending'
        sns.subscribe.assert_called_once_with(TopicArn=arn,Protocol='email',Endpoint='demo@example.com')
        pipeline.notify(uid,'demo')
        sns.publish.assert_not_called()
        sns.list_subscriptions_by_topic.return_value={'Subscriptions':[{'SubscriptionArn':arn+':id'}]}
        pipeline.notify(uid,'demo')
        assert sns.publish.call_args.kwargs['TopicArn']==arn


def test_partial_retry():
    records = [{'messageId':str(i),'body':'{"vaultId":"v"}'} for i in range(3)]
    with patch.object(pipeline,'VaultRepository'), patch.object(pipeline,'deliver',side_effect=[None,ValueError(),None]):
        assert pipeline.worker({'Records':records},None)=={'batchItemFailures':[{'itemIdentifier':'1'}]}
